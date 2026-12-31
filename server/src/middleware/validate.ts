import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodTypeAny } from "zod";

/**
 * Validates `req.body` against a Zod schema and replaces `req.body` with
 * the parsed (stripped/transformed) result before invoking the next handler.
 */
export function validateBody<TSchema extends ZodTypeAny>(
  schema: TSchema
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      next(result.error);
      return;
    }

    req.body = result.data;
    next();
  };
}
