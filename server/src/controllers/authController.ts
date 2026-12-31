import type { Request, Response } from "express";
import { z } from "zod";
import { getEnv } from "../config/env";
import {
  Shop,
  User,
  type ShopDocument,
  type ShopStatus,
  type UserDocument,
  type UserRole,
} from "../models";
import {
  emptyToUndefined,
  isDuplicateKeyOnField,
  isMongoDuplicateKeyError,
} from "../utils/common";
import { AppError } from "../utils/errors";

export interface UserDTO {
  id: string;
  firebaseUid: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: string | null;
  isOnboarded: boolean;
  isActivated: boolean;
  createdAt: string;
}

export interface StaffMemberDTO {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: string | null;
  isActivated: boolean;
  createdAt: string;
}

export interface ShopDTO {
  id: string;
  name: string;
  slug: string;
  status: ShopStatus;
  lowStockThreshold: number;
  highRiskThreshold: number;
  createdAt: string;
}

export const syncBodySchema = z.object({
  displayName: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).max(80).optional()
  ),
});

export const onboardingBodySchema = z.object({
  shopName: z
    .string()
    .trim()
    .min(2, "Shop name must be at least 2 characters")
    .max(80, "Shop name cannot exceed 80 characters"),
  slug: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .toLowerCase()
      .min(2, "Slug must be at least 2 characters")
      .max(60, "Slug cannot exceed 60 characters")
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug must be lowercase kebab-case (letters, numbers, single hyphens)"
      )
      .optional()
  ),
  lowStockThreshold: z.number().int().min(1).max(1000).optional(),
  highRiskThreshold: z.number().int().min(10).max(100).optional(),
});

export const inviteStaffBodySchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email address cannot exceed 254 characters")
    .email("A valid email address is required"),
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(80, "Display name cannot exceed 80 characters"),
});

type SyncBody = z.infer<typeof syncBodySchema>;
type OnboardingBody = z.infer<typeof onboardingBodySchema>;
type InviteStaffBody = z.infer<typeof inviteStaffBodySchema>;

export function toUserDTO(user: UserDocument): UserDTO {
  return {
    id: user._id.toString(),
    firebaseUid: user.firebaseUid ?? "",
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    shopId: user.shopId ? user.shopId.toString() : null,
    isOnboarded: user.role === "ADMIN" || user.shopId !== null,
    isActivated: Boolean(user.firebaseUid),
    createdAt: user.createdAt.toISOString(),
  };
}

export function toStaffMemberDTO(user: UserDocument): StaffMemberDTO {
  return {
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    shopId: user.shopId ? user.shopId.toString() : null,
    isActivated: Boolean(user.firebaseUid),
    createdAt: user.createdAt.toISOString(),
  };
}

export function toShopDTO(shop: ShopDocument): ShopDTO {
  return {
    id: shop._id.toString(),
    name: shop.name,
    slug: shop.slug,
    status: shop.status,
    lowStockThreshold: shop.lowStockThreshold,
    highRiskThreshold: shop.highRiskThreshold,
    createdAt: shop.createdAt.toISOString(),
  };
}

function generateSlugFromShopName(
  shopName: string,
  fallbackSuffix: string
): string {
  const slug = shopName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  if (slug.length >= 2) {
    return slug;
  }

  return `shop-${fallbackSuffix}`;
}

function resolveDisplayName(
  requestedName: string | undefined,
  firebaseDisplayName: string,
  email: string
): string {
  if (requestedName && requestedName.trim().length > 0) {
    return requestedName.trim();
  }
  if (firebaseDisplayName.trim().length > 0) {
    return firebaseDisplayName.trim();
  }
  const localPart = email.split("@")[0]?.trim();
  return localPart && localPart.length > 0 ? localPart : "OrderShield User";
}

async function resolveSyncDuplicateKey(
  firebaseUid: string,
  normalizedEmail: string,
  err: unknown
): Promise<UserDocument> {
  if (!isMongoDuplicateKeyError(err)) {
    throw err;
  }

  // Concurrent sync calls for the same Firebase UID (e.g., StrictMode double-mount)
  const existingByUid = await User.findOne({ firebaseUid });
  if (existingByUid) {
    return existingByUid;
  }

  const existingByEmail = await User.findOne({ email: normalizedEmail })
    .select("_id")
    .lean();
  if (existingByEmail) {
    throw new AppError(
      409,
      "EMAIL_CONFLICT",
      "An account with this email is already linked to another identity"
    );
  }

  throw err;
}

/**
 * POST /api/v1/auth/sync
 * Idempotently syncs a Firebase-authenticated user into MongoDB and returns
 * the canonical UserDTO + ShopDTO pair.
 */
export async function syncSession(req: Request, res: Response): Promise<void> {
  const firebaseUser = req.firebaseUser;
  if (!firebaseUser) {
    throw new AppError(401, "UNAUTHORIZED", "Missing verified Firebase identity");
  }

  const body = req.body as SyncBody;
  const normalizedEmail = firebaseUser.email.trim().toLowerCase();
  const resolvedName = resolveDisplayName(
    body.displayName,
    firebaseUser.displayName,
    normalizedEmail
  );

  let user = await User.findOne({ firebaseUid: firebaseUser.uid });

  if (user) {
    let dirty = false;

    if (firebaseUser.emailVerified && user.email !== normalizedEmail) {
      user.email = normalizedEmail;
      dirty = true;
    }

    if (body.displayName && body.displayName !== user.displayName) {
      user.displayName = body.displayName;
      dirty = true;
    } else if (!user.displayName || user.displayName.trim() === "") {
      user.displayName = resolvedName;
      dirty = true;
    }

    if (dirty) {
      await user.save();
    }
  } else {
    const env = getEnv();
    const isBootstrappedSuperAdmin =
      env.SUPER_ADMIN_EMAILS.includes(normalizedEmail);

    if (isBootstrappedSuperAdmin) {
      if (!firebaseUser.emailVerified) {
        throw new AppError(
          403,
          "EMAIL_VERIFICATION_REQUIRED",
          "Verify your email address before activating an administrator account"
        );
      }

      try {
        user = await User.create({
          firebaseUid: firebaseUser.uid,
          email: normalizedEmail,
          displayName: resolvedName,
          role: "ADMIN",
          shopId: null,
        });
      } catch (err) {
        user = await resolveSyncDuplicateKey(
          firebaseUser.uid,
          normalizedEmail,
          err
        );
      }
    } else {
      // Staff Invite Binding Flow:
      // Pre-invited STAFF records are created by a Shop OWNER with `firebaseUid`
      // omitted (permitted by the sparse unique index). Binding requires verified
      // email ownership and uses an atomic `findOneAndUpdate` to prevent races.
      const preInvitedExists = await User.exists({
        email: normalizedEmail,
        role: "STAFF",
        firebaseUid: { $exists: false },
      });

      if (preInvitedExists) {
        if (!firebaseUser.emailVerified) {
          throw new AppError(
            403,
            "EMAIL_VERIFICATION_REQUIRED",
            "Verify your email address before joining this shop as staff"
          );
        }

        const boundStaff = await User.findOneAndUpdate(
          {
            email: normalizedEmail,
            role: "STAFF",
            firebaseUid: { $exists: false },
          },
          {
            $set: {
              firebaseUid: firebaseUser.uid,
              ...(body.displayName ? { displayName: body.displayName } : {}),
            },
          },
          { new: true }
        );

        if (boundStaff) {
          user = boundStaff;
        } else {
          const existingByUid = await User.findOne({
            firebaseUid: firebaseUser.uid,
          });
          if (existingByUid) {
            user = existingByUid;
          } else {
            throw new AppError(
              409,
              "EMAIL_CONFLICT",
              "An account with this email is already linked to another identity"
            );
          }
        }
      } else {
        try {
          user = await User.create({
            firebaseUid: firebaseUser.uid,
            email: normalizedEmail,
            displayName: resolvedName,
            role: "OWNER",
            shopId: null,
          });
        } catch (err) {
          user = await resolveSyncDuplicateKey(
            firebaseUser.uid,
            normalizedEmail,
            err
          );
        }
      }
    }
  }

  if (!user) {
    throw new AppError(
      500,
      "SYNC_FAILED",
      "Unable to resolve user profile after synchronization"
    );
  }

  const shop = user.shopId ? await Shop.findById(user.shopId) : null;

  res.status(200).json({
    data: {
      user: toUserDTO(user),
      shop: shop ? toShopDTO(shop) : null,
    },
  });
}

/**
 * GET /api/v1/auth/me
 * Returns the authenticated user's profile and associated shop (if any).
 */
export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }

  const user = await User.findById(req.auth.userId);
  if (!user) {
    throw new AppError(
      401,
      "USER_NOT_SYNCED",
      "User profile has not been synced"
    );
  }

  const shop = user.shopId ? await Shop.findById(user.shopId) : null;

  res.status(200).json({
    data: {
      user: toUserDTO(user),
      shop: shop ? toShopDTO(shop) : null,
    },
  });
}

/**
 * POST /api/v1/auth/onboarding
 * Creates a new Shop tenant for an un-onboarded OWNER and atomically links
 * the shop to their account.
 */
export async function completeOnboarding(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }

  const body = req.body as OnboardingBody;
  const user = await User.findById(req.auth.userId);

  if (!user) {
    throw new AppError(
      401,
      "USER_NOT_SYNCED",
      "User profile has not been synced"
    );
  }

  if (user.role !== "OWNER") {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Only shop owner accounts can complete shop onboarding"
    );
  }

  if (user.shopId !== null) {
    throw new AppError(
      409,
      "ALREADY_ONBOARDED",
      "This account is already linked to a shop"
    );
  }

  const slug =
    body.slug ??
    generateSlugFromShopName(body.shopName, user._id.toString().slice(-6));

  const existingShop = await Shop.findOne({ slug }).select("_id").lean();
  if (existingShop) {
    throw new AppError(
      409,
      "SLUG_TAKEN",
      `The shop slug '${slug}' is already taken. Please choose another.`
    );
  }

  let shop: ShopDocument;
  try {
    shop = await Shop.create({
      name: body.shopName,
      slug,
      status: "ACTIVE",
      lowStockThreshold: body.lowStockThreshold ?? 5,
      highRiskThreshold: body.highRiskThreshold ?? 70,
      ownerUserId: user._id,
    });
  } catch (err) {
    if (isDuplicateKeyOnField(err, "ownerUserId")) {
      throw new AppError(
        409,
        "ALREADY_ONBOARDED",
        "This account is already linked to a shop"
      );
    }
    if (isDuplicateKeyOnField(err, "slug")) {
      throw new AppError(
        409,
        "SLUG_TAKEN",
        `The shop slug '${slug}' is already taken. Please choose another.`
      );
    }
    throw err;
  }

  let updatedUser: UserDocument | null;
  try {
    updatedUser = await User.findOneAndUpdate(
      { _id: req.auth.userId, role: "OWNER", shopId: null },
      { $set: { shopId: shop._id } },
      { new: true }
    );
  } catch (err) {
    await Shop.deleteOne({ _id: shop._id }).catch(() => undefined);
    throw err;
  }

  if (!updatedUser) {
    await Shop.deleteOne({ _id: shop._id }).catch(() => undefined);
    throw new AppError(
      409,
      "ALREADY_ONBOARDED",
      "This account is already linked to a shop"
    );
  }

  res.status(201).json({
    data: {
      user: toUserDTO(updatedUser),
      shop: toShopDTO(shop),
    },
  });
}

/**
 * GET /api/v1/auth/staff
 * Lists all members belonging strictly to the OWNER's shop without exposing
 * other users' internal Firebase UIDs.
 */
export async function listShopStaff(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.auth || !req.auth.shopId) {
    throw new AppError(403, "SHOP_REQUIRED", "Active shop membership required");
  }

  const members = await User.find({ shopId: req.auth.shopId }).sort({
    createdAt: 1,
  });

  res.status(200).json({
    data: {
      members: members.map(toStaffMemberDTO),
    },
  });
}

/**
 * POST /api/v1/auth/staff
 * Pre-registers a STAFF member under the OWNER's shop. Uses uniform conflict
 * responses for external accounts to prevent cross-tenant email enumeration.
 */
export async function inviteShopStaff(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.auth || !req.auth.shopId) {
    throw new AppError(403, "SHOP_REQUIRED", "Active shop membership required");
  }

  const body = req.body as InviteStaffBody;
  const normalizedEmail = body.email.trim().toLowerCase();

  if (getEnv().SUPER_ADMIN_EMAILS.includes(normalizedEmail)) {
    throw new AppError(
      409,
      "INVITE_UNAVAILABLE",
      "Unable to invite this email address"
    );
  }

  const existing = await User.findOne({ email: normalizedEmail })
    .select("role shopId")
    .lean();

  if (existing) {
    if (existing.shopId && existing.shopId.toString() === req.auth.shopId) {
      throw new AppError(
        409,
        "ALREADY_SHOP_MEMBER",
        "This email is already a member of your shop"
      );
    }

    throw new AppError(
      409,
      "INVITE_UNAVAILABLE",
      "Unable to invite this email address"
    );
  }

  let member: UserDocument;
  try {
    member = await User.create({
      email: normalizedEmail,
      displayName: body.displayName,
      role: "STAFF",
      shopId: req.auth.shopId,
    });
  } catch (err) {
    if (isMongoDuplicateKeyError(err)) {
      throw new AppError(
        409,
        "INVITE_UNAVAILABLE",
        "Unable to invite this email address"
      );
    }
    throw err;
  }

  res.status(201).json({
    data: {
      member: toStaffMemberDTO(member),
    },
  });
}

/**
 * GET /api/v1/auth/rbac-check/tenant
 * Verification probe confirming active tenant membership for OWNER or STAFF.
 */
export function rbacCheckTenant(req: Request, res: Response): void {
  if (!req.auth || !req.auth.shopId) {
    throw new AppError(403, "SHOP_REQUIRED", "Active shop membership required");
  }

  res.status(200).json({
    data: {
      ok: true,
      scope: "TENANT",
      role: req.auth.role,
      shopId: req.auth.shopId,
    },
  });
}

/**
 * GET /api/v1/auth/rbac-check/admin
 * Verification probe confirming Super Admin RBAC enforcement.
 */
export function rbacCheckAdmin(req: Request, res: Response): void {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }

  res.status(200).json({
    data: {
      ok: true,
      scope: "ADMIN",
      role: req.auth.role,
    },
  });
}
