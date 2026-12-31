import type { Request, Response } from "express";
import { Types, type FilterQuery, type SortOrder } from "mongoose";
import { z } from "zod";
import {
  Product,
  Shop,
  type IProduct,
  type ProductDocument,
} from "../models";
import {
  adjustProductStock as adjustProductStockService,
  getShopInventorySummary,
  MAX_STOCK_MUTATION_QUANTITY,
  MAX_TOTAL_STOCK,
  STOCK_ADJUSTMENT_ACTIONS,
} from "../services/inventoryService";
import {
  emptyToUndefined,
  isDuplicateKeyOnField,
  isMongoDuplicateKeyError,
} from "../utils/common";
import { AppError } from "../utils/errors";

export interface ProductDTO {
  id: string;
  shopId: string;
  sku: string;
  name: string;
  variant: string;
  priceBdt: number;
  availableStock: number;
  reservedStock: number;
  totalStock: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ProductLike = Pick<
  IProduct,
  | "shopId"
  | "sku"
  | "name"
  | "variant"
  | "priceBdt"
  | "availableStock"
  | "reservedStock"
  | "lowStockThreshold"
  | "isActive"
  | "createdAt"
  | "updatedAt"
> & {
  _id: Types.ObjectId;
};

const MAX_PRODUCTS_LIST_LIMIT = 250;
const SKU_REGEX = /^[A-Z0-9][A-Z0-9._-]{1,39}$/;

const skuFieldSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(2, "SKU must be between 2 and 40 characters")
  .max(40, "SKU must be between 2 and 40 characters")
  .regex(
    SKU_REGEX,
    "SKU must start with a letter or number and contain only A-Z, 0-9, '.', '_', or '-'"
  );

export const listProductsQuerySchema = z.object({
  search: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(100, "Search query cannot exceed 100 characters")
      .optional()
  ),
  status: z.preprocess(
    emptyToUndefined,
    z
      .enum(["all", "active", "inactive", "low_stock", "out_of_stock"])
      .default("all")
  ),
  sort: z.preprocess(
    emptyToUndefined,
    z
      .enum(["updated_desc", "stock_asc", "price_desc", "sku_asc"])
      .default("updated_desc")
  ),
});

export const createProductBodySchema = z
  .object({
    sku: skuFieldSchema,
    name: z
      .string()
      .trim()
      .min(2, "Product name must be at least 2 characters")
      .max(120, "Product name cannot exceed 120 characters"),
    variant: z
      .string()
      .trim()
      .max(80, "Variant cannot exceed 80 characters")
      .optional()
      .default(""),
    priceBdt: z
      .number()
      .finite("Price must be a finite number")
      .min(0, "Price cannot be negative")
      .max(10_000_000, "Price cannot exceed 10,000,000 BDT"),
    availableStock: z
      .number()
      .int("Available stock must be a whole number")
      .min(0, "Available stock cannot be negative")
      .max(
        MAX_TOTAL_STOCK,
        `Available stock cannot exceed ${MAX_TOTAL_STOCK.toLocaleString("en-US")}`
      )
      .optional()
      .default(0),
    lowStockThreshold: z
      .number()
      .int("Low stock threshold must be a whole number")
      .min(0, "Low stock threshold cannot be negative")
      .max(100_000, "Low stock threshold cannot exceed 100,000")
      .optional(),
  })
  .strict();

export const updateProductBodySchema = z
  .object({
    sku: skuFieldSchema.optional(),
    name: z
      .string()
      .trim()
      .min(2, "Product name must be at least 2 characters")
      .max(120, "Product name cannot exceed 120 characters")
      .optional(),
    variant: z
      .string()
      .trim()
      .max(80, "Variant cannot exceed 80 characters")
      .optional(),
    priceBdt: z
      .number()
      .finite("Price must be a finite number")
      .min(0, "Price cannot be negative")
      .max(10_000_000, "Price cannot exceed 10,000,000 BDT")
      .optional(),
    lowStockThreshold: z
      .number()
      .int("Low stock threshold must be a whole number")
      .min(0, "Low stock threshold cannot be negative")
      .max(100_000, "Low stock threshold cannot exceed 100,000")
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    {
      message: "At least one updatable field must be provided",
    }
  );

export const adjustStockBodySchema = z
  .object({
    action: z.enum(STOCK_ADJUSTMENT_ACTIONS),
    quantity: z
      .number()
      .int("Quantity must be a whole number")
      .min(1, "Quantity must be at least 1")
      .max(
        MAX_STOCK_MUTATION_QUANTITY,
        `Quantity cannot exceed ${MAX_STOCK_MUTATION_QUANTITY.toLocaleString("en-US")}`
      ),
    reason: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .max(160, "Reason cannot exceed 160 characters")
        .optional()
    ),
  })
  .strict();

type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
type CreateProductBody = z.infer<typeof createProductBodySchema>;
type UpdateProductBody = z.infer<typeof updateProductBodySchema>;
type AdjustStockBody = z.infer<typeof adjustStockBodySchema>;

export function toProductDTO(doc: ProductLike): ProductDTO {
  return {
    id: doc._id.toString(),
    shopId: doc.shopId.toString(),
    sku: doc.sku,
    name: doc.name,
    variant: doc.variant,
    priceBdt: doc.priceBdt,
    availableStock: doc.availableStock,
    reservedStock: doc.reservedStock,
    totalStock: doc.availableStock + doc.reservedStock,
    lowStockThreshold: doc.lowStockThreshold,
    isLowStock: doc.isActive && doc.availableStock <= doc.lowStockThreshold,
    isActive: doc.isActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

/**
 * Escapes all RegExp metacharacters to prevent regex injection and ReDoS
 * when constructing MongoDB `$regex` search filters from user input.
 */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function requireShopId(req: Request): string {
  if (!req.auth || !req.auth.shopId) {
    throw new AppError(403, "SHOP_REQUIRED", "Active shop membership required");
  }
  return req.auth.shopId;
}

function requireValidProductId(req: Request): string {
  const rawId = req.params.id;
  if (typeof rawId !== "string" || !Types.ObjectId.isValid(rawId)) {
    throw new AppError(400, "INVALID_PRODUCT_ID", "Invalid product ID format");
  }
  return rawId;
}

function resolveSortSpec(
  sort: ListProductsQuery["sort"]
): Record<string, SortOrder> {
  switch (sort) {
    case "stock_asc":
      return { availableStock: 1, updatedAt: -1 };
    case "price_desc":
      return { priceBdt: -1, updatedAt: -1 };
    case "sku_asc":
      return { sku: 1 };
    case "updated_desc":
    default:
      return { updatedAt: -1, _id: -1 };
  }
}

/**
 * GET /api/v1/products
 * Lists tenant-scoped SKUs with safe search, status filtering, sorting,
 * and a single-pipeline inventory health summary.
 */
export async function listProducts(req: Request, res: Response): Promise<void> {
  const shopId = requireShopId(req);
  const query = listProductsQuerySchema.parse(req.query);

  const filter: FilterQuery<IProduct> = {
    shopId: new Types.ObjectId(shopId),
  };

  if (query.status === "active") {
    filter.isActive = true;
  } else if (query.status === "inactive") {
    filter.isActive = false;
  } else if (query.status === "low_stock") {
    filter.isActive = true;
    filter.$expr = { $lte: ["$availableStock", "$lowStockThreshold"] };
  } else if (query.status === "out_of_stock") {
    filter.isActive = true;
    filter.availableStock = 0;
  }

  if (query.search) {
    const safeRegex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { sku: safeRegex },
      { name: safeRegex },
      { variant: safeRegex },
    ];
  }

  const [products, summary] = await Promise.all([
    Product.find(filter)
      .sort(resolveSortSpec(query.sort))
      .limit(MAX_PRODUCTS_LIST_LIMIT)
      .lean(),
    getShopInventorySummary(shopId),
  ]);

  res.status(200).json({
    data: {
      products: products.map(toProductDTO),
      summary,
    },
  });
}

/**
 * GET /api/v1/products/:id
 * Retrieves a single tenant-scoped SKU by ID.
 */
export async function getProductById(
  req: Request,
  res: Response
): Promise<void> {
  const shopId = requireShopId(req);
  const productId = requireValidProductId(req);

  const product = await Product.findOne({ _id: productId, shopId });
  if (!product) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  res.status(200).json({
    data: {
      product: toProductDTO(product),
    },
  });
}

/**
 * POST /api/v1/products
 * Creates a new SKU scoped to the OWNER's shop. Inherits the shop's
 * `lowStockThreshold` when omitted in the request payload.
 */
export async function createProduct(
  req: Request,
  res: Response
): Promise<void> {
  const shopId = requireShopId(req);
  const body = req.body as CreateProductBody;

  let resolvedLowStockThreshold = body.lowStockThreshold;
  if (resolvedLowStockThreshold === undefined) {
    const shop = await Shop.findById(shopId)
      .select("lowStockThreshold")
      .lean();
    resolvedLowStockThreshold = shop?.lowStockThreshold ?? 5;
  }

  let product: ProductDocument;
  try {
    product = await Product.create({
      shopId,
      sku: body.sku,
      name: body.name,
      variant: body.variant,
      priceBdt: body.priceBdt,
      availableStock: body.availableStock,
      reservedStock: 0,
      lowStockThreshold: resolvedLowStockThreshold,
      isActive: true,
    });
  } catch (err) {
    if (isDuplicateKeyOnField(err, "sku") || isMongoDuplicateKeyError(err)) {
      throw new AppError(
        409,
        "SKU_ALREADY_EXISTS",
        `SKU '${body.sku}' already exists in this shop`
      );
    }
    throw err;
  }

  res.status(201).json({
    data: {
      product: toProductDTO(product),
    },
  });
}

/**
 * PATCH /api/v1/products/:id
 * Updates SKU metadata only (`sku`, `name`, `variant`, `priceBdt`,
 * `lowStockThreshold`, `isActive`). Stock quantities MUST go through
 * `POST /api/v1/products/:id/stock`.
 */
export async function updateProduct(
  req: Request,
  res: Response
): Promise<void> {
  const shopId = requireShopId(req);
  const productId = requireValidProductId(req);
  const body = req.body as UpdateProductBody;

  const updates: Partial<
    Pick<
      IProduct,
      "sku" | "name" | "variant" | "priceBdt" | "lowStockThreshold" | "isActive"
    >
  > = {};

  if (body.sku !== undefined) updates.sku = body.sku;
  if (body.name !== undefined) updates.name = body.name;
  if (body.variant !== undefined) updates.variant = body.variant;
  if (body.priceBdt !== undefined) updates.priceBdt = body.priceBdt;
  if (body.lowStockThreshold !== undefined) {
    updates.lowStockThreshold = body.lowStockThreshold;
  }
  if (body.isActive !== undefined) updates.isActive = body.isActive;

  let updated: ProductDocument | null;
  try {
    updated = await Product.findOneAndUpdate(
      { _id: productId, shopId },
      { $set: updates },
      { new: true, runValidators: true }
    );
  } catch (err) {
    if (isDuplicateKeyOnField(err, "sku") || isMongoDuplicateKeyError(err)) {
      throw new AppError(
        409,
        "SKU_ALREADY_EXISTS",
        `SKU '${body.sku ?? ""}' already exists in this shop`
      );
    }
    throw err;
  }

  if (!updated) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  res.status(200).json({
    data: {
      product: toProductDTO(updated),
    },
  });
}

/**
 * POST /api/v1/products/:id/stock
 * Performs an atomic stock transition (`RESTOCK`, `DEDUCT`, `LOCK`, `RELEASE`, `COMMIT`).
 */
export async function adjustProductStock(
  req: Request,
  res: Response
): Promise<void> {
  const shopId = requireShopId(req);
  const productId = requireValidProductId(req);
  const body = req.body as AdjustStockBody;

  const result = await adjustProductStockService({
    shopId,
    productId,
    action: body.action,
    quantity: body.quantity,
  });

  const reason = body.reason ?? null;

  console.log(
    "[inventory]",
    JSON.stringify({
      shopId,
      productId,
      sku: result.product.sku,
      action: body.action,
      quantity: body.quantity,
      availableStock: result.product.availableStock,
      reservedStock: result.product.reservedStock,
      actorUserId: req.auth?.userId ?? null,
      reason,
    })
  );

  res.status(200).json({
    data: {
      product: toProductDTO(result.product),
      previousStock: result.previousStock,
      action: body.action,
      quantity: body.quantity,
      reason,
    },
  });
}

/**
 * DELETE /api/v1/products/:id
 * Atomically deletes a SKU only when `reservedStock === 0` so active locked
 * orders are never orphaned.
 */
export async function deleteProduct(
  req: Request,
  res: Response
): Promise<void> {
  const shopId = requireShopId(req);
  const productId = requireValidProductId(req);

  const deleted = await Product.findOneAndDelete({
    _id: productId,
    shopId,
    reservedStock: 0,
  });

  if (deleted) {
    res.status(200).json({
      data: {
        deletedId: deleted._id.toString(),
      },
    });
    return;
  }

  const existing = await Product.findOne({ _id: productId, shopId })
    .select("reservedStock")
    .lean();

  if (!existing) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  throw new AppError(
    409,
    "RESERVED_STOCK_ACTIVE",
    "Cannot delete SKU while stock is locked in active orders",
    {
      reservedStock: existing.reservedStock,
    }
  );
}
