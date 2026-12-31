import type { NextFunction, Request, RequestHandler, Response } from "express";
import { getFirebaseAdminAuth } from "../config/firebase";
import { Shop, User, type UserRole } from "../models";
import type { FirebaseRequestUser } from "../types/express";
import { AppError } from "../utils/errors";

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Missing Authorization header"
    );
  }

  const [scheme, token, ...extra] = authHeader.trim().split(/\s+/);
  if (
    !scheme ||
    scheme.toLowerCase() !== "bearer" ||
    !token ||
    extra.length > 0
  ) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Malformed Authorization header. Expected: Bearer <token>"
    );
  }

  return token;
}

async function verifyBearerToken(req: Request): Promise<FirebaseRequestUser> {
  const idToken = extractBearerToken(req);

  try {
    // checkRevoked=true ensures disabled/revoked Firebase accounts are blocked immediately
    const decoded = await getFirebaseAdminAuth().verifyIdToken(idToken, true);
    const normalizedEmail = decoded.email?.trim().toLowerCase();

    if (!decoded.uid || !normalizedEmail) {
      throw new AppError(
        401,
        "UNAUTHORIZED",
        "Authenticated Firebase account must include a valid UID and email"
      );
    }

    const displayNameFromToken =
      typeof decoded.name === "string" ? decoded.name.trim() : "";

    return {
      uid: decoded.uid,
      email: normalizedEmail,
      displayName: displayNameFromToken,
      emailVerified: Boolean(decoded.email_verified),
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }

    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Invalid or expired authentication token"
    );
  }
}

/**
 * Verifies the Firebase ID token from `Authorization: Bearer <token>` and
 * attaches `req.firebaseUser`. Used on `/auth/sync` before a MongoDB user
 * record necessarily exists.
 */
export const verifyFirebaseToken: RequestHandler = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    req.firebaseUser = await verifyBearerToken(req);
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Verifies Firebase token AND resolves the server-side MongoDB `User` record.
 * Never trusts client-provided `role` or `shopId` for authorization.
 */
export const requireAuth: RequestHandler = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const firebaseUser = req.firebaseUser ?? (await verifyBearerToken(req));
    req.firebaseUser = firebaseUser;

    const user = await User.findOne({ firebaseUid: firebaseUser.uid })
      .select("_id firebaseUid email displayName role shopId")
      .lean();

    if (!user) {
      throw new AppError(
        401,
        "USER_NOT_SYNCED",
        "User profile has not been synced. Call POST /api/v1/auth/sync first."
      );
    }

    req.auth = {
      userId: user._id.toString(),
      firebaseUid: firebaseUser.uid,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      shopId: user.shopId ? user.shopId.toString() : null,
    };

    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Enforces that the authenticated user holds one of the permitted RBAC roles.
 */
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
      return;
    }

    if (!roles.includes(req.auth.role)) {
      next(
        new AppError(
          403,
          "FORBIDDEN",
          "You do not have permission to access this resource"
        )
      );
      return;
    }

    next();
  };
}

/**
 * Enforces tenant isolation: verifies the authenticated user belongs to a Shop
 * AND that the Shop is currently `ACTIVE`.
 */
export const requireTenant: RequestHandler = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.auth) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    if (!req.auth.shopId) {
      throw new AppError(
        403,
        "SHOP_REQUIRED",
        "Complete shop onboarding before accessing tenant resources"
      );
    }

    const shop = await Shop.findById(req.auth.shopId).select("status").lean();
    if (!shop) {
      throw new AppError(
        403,
        "SHOP_REQUIRED",
        "Associated shop could not be found"
      );
    }

    if (shop.status !== "ACTIVE") {
      throw new AppError(
        403,
        "SHOP_SUSPENDED",
        "This shop has been suspended. Please contact OrderShield support."
      );
    }

    next();
  } catch (err) {
    next(err);
  }
};
