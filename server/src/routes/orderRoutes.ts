import { Router } from "express";
import {
  createOrder,
  createOrderBodySchema,
  getOrderById,
  listOrders,
  transitionOrderStatus,
  transitionOrderStatusBodySchema,
} from "../controllers/orderController";
import { requireAuth, requireRole, requireTenant } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";

export const orderRouter = Router();

const orderReadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 300,
  keyPrefix: "order-read",
});

const orderMutationRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 120,
  keyPrefix: "order-mutation",
});

orderRouter.use(requireAuth, requireRole("OWNER", "STAFF"), requireTenant);

orderRouter.get("/", orderReadRateLimiter, listOrders);

orderRouter.get("/:id", getOrderById);

orderRouter.post(
  "/",
  orderMutationRateLimiter,
  validateBody(createOrderBodySchema),
  createOrder
);

orderRouter.patch(
  "/:id/status",
  orderMutationRateLimiter,
  validateBody(transitionOrderStatusBodySchema),
  transitionOrderStatus
);
