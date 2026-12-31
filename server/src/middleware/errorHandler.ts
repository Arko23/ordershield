import type {
  ErrorRequestHandler,
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import {
  getDuplicateKeyFields,
  isMongoDuplicateKeyError,
} from "../utils/common";
import { AppError, buildErrorEnvelope } from "../utils/errors";

interface ExpressJsonSyntaxError extends SyntaxError {
  status?: number;
  body?: unknown;
}

function isMalformedJsonError(err: unknown): err is ExpressJsonSyntaxError {
  return (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as ExpressJsonSyntaxError).status === 400 &&
    "body" in err
  );
}

export const notFoundHandler: RequestHandler = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  next(
    new AppError(
      404,
      "NOT_FOUND",
      `Route ${req.method} ${req.originalUrl} not found`
    )
  );
};

export const errorHandler: ErrorRequestHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  if (err instanceof AppError) {
    res
      .status(err.statusCode)
      .json(buildErrorEnvelope(err.code, err.message, err.details));
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));

    res
      .status(400)
      .json(
        buildErrorEnvelope(
          "VALIDATION_ERROR",
          "Request validation failed",
          details
        )
      );
    return;
  }

  if (isMalformedJsonError(err)) {
    res
      .status(400)
      .json(
        buildErrorEnvelope("INVALID_JSON", "Malformed JSON in request body")
      );
    return;
  }

  if (isMongoDuplicateKeyError(err)) {
    const fields = getDuplicateKeyFields(err);
    const details = fields.length > 0 ? { fields } : undefined;
    res
      .status(409)
      .json(
        buildErrorEnvelope(
          "CONFLICT",
          "A resource with the provided unique field already exists",
          details
        )
      );
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((validationErr) => ({
      path: validationErr.path,
      message: validationErr.message,
    }));

    res
      .status(400)
      .json(
        buildErrorEnvelope(
          "VALIDATION_ERROR",
          "Database validation failed",
          details
        )
      );
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res
      .status(400)
      .json(
        buildErrorEnvelope(
          "VALIDATION_ERROR",
          `Invalid identifier format for field '${err.path}'`
        )
      );
    return;
  }

  const isProduction = process.env.NODE_ENV === "production";
  if (err instanceof Error) {
    console.error("[error]", isProduction ? err.message : err.stack ?? err.message);
  } else {
    console.error("[error] Unknown non-Error exception thrown");
  }

  const safeMessage =
    !isProduction && err instanceof Error && err.message
      ? err.message
      : "An unexpected internal server error occurred";

  res
    .status(500)
    .json(buildErrorEnvelope("INTERNAL_ERROR", safeMessage));
};
