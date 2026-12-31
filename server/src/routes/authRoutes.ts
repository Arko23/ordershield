import { Router } from "express";
import {
  completeOnboarding,
  getMe,
  inviteShopStaff,
  inviteStaffBodySchema,
  listShopStaff,
  onboardingBodySchema,
  rbacCheckAdmin,
  rbacCheckTenant,
  syncBodySchema,
  syncSession,
} from "../controllers/authController";
import {
  requireAuth,
  requireRole,
  requireTenant,
  verifyFirebaseToken,
} from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";

export const authRouter = Router();

const staffInviteRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  keyPrefix: "staff-invite",
});

authRouter.post(
  "/sync",
  verifyFirebaseToken,
  validateBody(syncBodySchema),
  syncSession
);

authRouter.get("/me", requireAuth, getMe);

authRouter.post(
  "/onboarding",
  requireAuth,
  requireRole("OWNER"),
  validateBody(onboardingBodySchema),
  completeOnboarding
);

authRouter.get(
  "/staff",
  requireAuth,
  requireTenant,
  requireRole("OWNER"),
  listShopStaff
);

authRouter.post(
  "/staff",
  requireAuth,
  requireTenant,
  requireRole("OWNER"),
  staffInviteRateLimiter,
  validateBody(inviteStaffBodySchema),
  inviteShopStaff
);

authRouter.get(
  "/rbac-check/tenant",
  requireAuth,
  requireTenant,
  requireRole("OWNER", "STAFF"),
  rbacCheckTenant
);

authRouter.get(
  "/rbac-check/admin",
  requireAuth,
  requireRole("ADMIN"),
  rbacCheckAdmin
);
