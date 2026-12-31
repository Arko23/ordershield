import { Router } from "express";
import {
  adjustProductStock,
  adjustStockBodySchema,
  createProduct,
  createProductBodySchema,
  deleteProduct,
  getProductById,
  listProducts,
  updateProduct,
  updateProductBodySchema,
} from "../controllers/productController";
import { requireAuth, requireRole, requireTenant } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";

export const productRouter = Router();

const productMutationRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 120,
  keyPrefix: "product-mutation",
});

productRouter.use(requireAuth, requireTenant);

productRouter.get("/", requireRole("OWNER", "STAFF"), listProducts);

productRouter.get("/:id", requireRole("OWNER", "STAFF"), getProductById);

productRouter.post(
  "/",
  requireRole("OWNER"),
  productMutationRateLimiter,
  validateBody(createProductBodySchema),
  createProduct
);

productRouter.patch(
  "/:id",
  requireRole("OWNER"),
  productMutationRateLimiter,
  validateBody(updateProductBodySchema),
  updateProduct
);

productRouter.post(
  "/:id/stock",
  requireRole("OWNER"),
  productMutationRateLimiter,
  validateBody(adjustStockBodySchema),
  adjustProductStock
);

productRouter.delete(
  "/:id",
  requireRole("OWNER"),
  productMutationRateLimiter,
  deleteProduct
);
