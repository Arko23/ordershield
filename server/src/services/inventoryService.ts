import { Types, type ClientSession } from "mongoose";
import { Product, type ProductDocument } from "../models";
import { AppError } from "../utils/errors";

export const STOCK_ADJUSTMENT_ACTIONS = [
  "RESTOCK",
  "DEDUCT",
  "LOCK",
  "RELEASE",
  "COMMIT",
] as const;

export const MAX_STOCK_MUTATION_QUANTITY = 100_000;
export const MAX_TOTAL_STOCK = 1_000_000;

export type StockAdjustmentAction = (typeof STOCK_ADJUSTMENT_ACTIONS)[number];

export interface StockMutationParams {
  shopId: string;
  productId: string;
  quantity: number;
  session?: ClientSession;
}

export interface AdjustStockParams extends StockMutationParams {
  action: StockAdjustmentAction;
}

export interface StockSnapshot {
  availableStock: number;
  reservedStock: number;
}

export interface StockAdjustmentResult {
  product: ProductDocument;
  previousStock: StockSnapshot;
}

export interface InventorySummaryDTO {
  totalSkus: number;
  activeSkus: number;
  totalAvailableUnits: number;
  totalReservedUnits: number;
  lowStockCount: number;
  outOfStockCount: number;
}

function assertValidMutationParams({
  shopId,
  productId,
  quantity,
}: StockMutationParams): void {
  if (!Types.ObjectId.isValid(shopId)) {
    throw new AppError(400, "INVALID_SHOP_ID", "Invalid shop identifier");
  }

  if (!Types.ObjectId.isValid(productId)) {
    throw new AppError(400, "INVALID_PRODUCT_ID", "Invalid product ID format");
  }

  if (
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    quantity > MAX_STOCK_MUTATION_QUANTITY
  ) {
    throw new AppError(
      400,
      "INVALID_STOCK_QUANTITY",
      `Stock mutation quantity must be a positive integer between 1 and ${MAX_STOCK_MUTATION_QUANTITY}`
    );
  }
}

function buildUpdateOptions(session?: ClientSession): {
  new: true;
  session?: ClientSession;
} {
  return session ? { new: true, session } : { new: true };
}

/**
 * Atomically increments `availableStock` for a tenant-scoped SKU while enforcing
 * the maximum stock capacity (`MAX_TOTAL_STOCK`).
 */
export async function restockProductAtomically(
  params: StockMutationParams
): Promise<ProductDocument> {
  assertValidMutationParams(params);
  const { shopId, productId, quantity, session } = params;

  const updated = await Product.findOneAndUpdate(
    {
      _id: productId,
      shopId,
      availableStock: { $lte: MAX_TOTAL_STOCK - quantity },
    },
    { $inc: { availableStock: quantity } },
    buildUpdateOptions(session)
  );

  if (updated) {
    return updated;
  }

  const existing = await Product.findOne({ _id: productId, shopId })
    .select("availableStock")
    .session(session ?? null)
    .lean();

  if (!existing) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  throw new AppError(
    409,
    "STOCK_LIMIT_EXCEEDED",
    "Restock would exceed maximum allowed stock capacity",
    {
      availableStock: existing.availableStock,
      requestedQuantity: quantity,
      maxTotalStock: MAX_TOTAL_STOCK,
    }
  );
}

/**
 * Atomically deducts `availableStock` using a conditional `$gte` guard.
 * Distinguishes `404 PRODUCT_NOT_FOUND` vs `409 INSUFFICIENT_STOCK` on failure.
 */
export async function deductAvailableStockAtomically(
  params: StockMutationParams
): Promise<ProductDocument> {
  assertValidMutationParams(params);
  const { shopId, productId, quantity, session } = params;

  const updated = await Product.findOneAndUpdate(
    { _id: productId, shopId, availableStock: { $gte: quantity } },
    { $inc: { availableStock: -quantity } },
    buildUpdateOptions(session)
  );

  if (updated) {
    return updated;
  }

  const existing = await Product.findOne({ _id: productId, shopId })
    .select("availableStock")
    .session(session ?? null)
    .lean();

  if (!existing) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  throw new AppError(
    409,
    "INSUFFICIENT_STOCK",
    `Insufficient available stock. Requested ${quantity}, available ${existing.availableStock}.`,
    {
      availableStock: existing.availableStock,
      requestedQuantity: quantity,
    }
  );
}

/**
 * Atomically locks stock (`availableStock` -> `reservedStock`) for an active SKU.
 * Prevents overselling under concurrent requests via single-document conditional `$gte` + `$inc`.
 */
export async function lockStockAtomically(
  params: StockMutationParams
): Promise<ProductDocument> {
  assertValidMutationParams(params);
  const { shopId, productId, quantity, session } = params;

  const updated = await Product.findOneAndUpdate(
    {
      _id: productId,
      shopId,
      isActive: true,
      availableStock: { $gte: quantity },
    },
    {
      $inc: {
        availableStock: -quantity,
        reservedStock: quantity,
      },
    },
    buildUpdateOptions(session)
  );

  if (updated) {
    return updated;
  }

  const existing = await Product.findOne({ _id: productId, shopId })
    .select("isActive availableStock")
    .session(session ?? null)
    .lean();

  if (!existing) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  if (!existing.isActive) {
    throw new AppError(
      409,
      "PRODUCT_INACTIVE",
      "Cannot lock stock for an inactive product"
    );
  }

  throw new AppError(
    409,
    "INSUFFICIENT_STOCK",
    `Insufficient available stock to lock. Requested ${quantity}, available ${existing.availableStock}.`,
    {
      availableStock: existing.availableStock,
      requestedQuantity: quantity,
    }
  );
}

/**
 * Atomically releases reserved stock back to available stock (`reservedStock` -> `availableStock`).
 * Used on order cancellation, parcel return, or manual stock release.
 */
export async function releaseStockAtomically(
  params: StockMutationParams
): Promise<ProductDocument> {
  assertValidMutationParams(params);
  const { shopId, productId, quantity, session } = params;

  const updated = await Product.findOneAndUpdate(
    {
      _id: productId,
      shopId,
      reservedStock: { $gte: quantity },
    },
    {
      $inc: {
        reservedStock: -quantity,
        availableStock: quantity,
      },
    },
    buildUpdateOptions(session)
  );

  if (updated) {
    return updated;
  }

  const existing = await Product.findOne({ _id: productId, shopId })
    .select("reservedStock")
    .session(session ?? null)
    .lean();

  if (!existing) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  throw new AppError(
    409,
    "INSUFFICIENT_RESERVED_STOCK",
    `Insufficient reserved stock to release. Requested ${quantity}, reserved ${existing.reservedStock}.`,
    {
      reservedStock: existing.reservedStock,
      requestedQuantity: quantity,
    }
  );
}

/**
 * Atomically commits reserved stock upon order delivery (permanently decrements `reservedStock`).
 */
export async function commitStockAtomically(
  params: StockMutationParams
): Promise<ProductDocument> {
  assertValidMutationParams(params);
  const { shopId, productId, quantity, session } = params;

  const updated = await Product.findOneAndUpdate(
    {
      _id: productId,
      shopId,
      reservedStock: { $gte: quantity },
    },
    {
      $inc: {
        reservedStock: -quantity,
      },
    },
    buildUpdateOptions(session)
  );

  if (updated) {
    return updated;
  }

  const existing = await Product.findOne({ _id: productId, shopId })
    .select("reservedStock")
    .session(session ?? null)
    .lean();

  if (!existing) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  throw new AppError(
    409,
    "INSUFFICIENT_RESERVED_STOCK",
    `Insufficient reserved stock to commit. Requested ${quantity}, reserved ${existing.reservedStock}.`,
    {
      reservedStock: existing.reservedStock,
      requestedQuantity: quantity,
    }
  );
}

/**
 * Unified atomic stock adjustment dispatcher.
 * Derives `previousStock` mathematically from the atomic post-update document
 * to guarantee accuracy without extra race-prone pre-reads.
 */
export async function adjustProductStock(
  params: AdjustStockParams
): Promise<StockAdjustmentResult> {
  const { action, quantity } = params;

  switch (action) {
    case "RESTOCK": {
      const product = await restockProductAtomically(params);
      return {
        product,
        previousStock: {
          availableStock: product.availableStock - quantity,
          reservedStock: product.reservedStock,
        },
      };
    }
    case "DEDUCT": {
      const product = await deductAvailableStockAtomically(params);
      return {
        product,
        previousStock: {
          availableStock: product.availableStock + quantity,
          reservedStock: product.reservedStock,
        },
      };
    }
    case "LOCK": {
      const product = await lockStockAtomically(params);
      return {
        product,
        previousStock: {
          availableStock: product.availableStock + quantity,
          reservedStock: product.reservedStock - quantity,
        },
      };
    }
    case "RELEASE": {
      const product = await releaseStockAtomically(params);
      return {
        product,
        previousStock: {
          availableStock: product.availableStock - quantity,
          reservedStock: product.reservedStock + quantity,
        },
      };
    }
    case "COMMIT": {
      const product = await commitStockAtomically(params);
      return {
        product,
        previousStock: {
          availableStock: product.availableStock,
          reservedStock: product.reservedStock + quantity,
        },
      };
    }
    default: {
      const exhaustiveCheck: never = action;
      throw new AppError(
        400,
        "INVALID_STOCK_ACTION",
        `Unsupported stock adjustment action: ${String(exhaustiveCheck)}`
      );
    }
  }
}

/**
 * Computes tenant-scoped inventory health metrics in a single MongoDB aggregation pipeline.
 */
export async function getShopInventorySummary(
  shopId: string
): Promise<InventorySummaryDTO> {
  if (!Types.ObjectId.isValid(shopId)) {
    throw new AppError(400, "INVALID_SHOP_ID", "Invalid shop identifier");
  }

  const [summary] = await Product.aggregate<InventorySummaryDTO>([
    {
      $match: {
        shopId: new Types.ObjectId(shopId),
      },
    },
    {
      $group: {
        _id: null,
        totalSkus: { $sum: 1 },
        activeSkus: {
          $sum: {
            $cond: [{ $eq: ["$isActive", true] }, 1, 0],
          },
        },
        totalAvailableUnits: { $sum: "$availableStock" },
        totalReservedUnits: { $sum: "$reservedStock" },
        lowStockCount: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$isActive", true] },
                  { $lte: ["$availableStock", "$lowStockThreshold"] },
                ],
              },
              1,
              0,
            ],
          },
        },
        outOfStockCount: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$isActive", true] },
                  { $eq: ["$availableStock", 0] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        totalSkus: 1,
        activeSkus: 1,
        totalAvailableUnits: 1,
        totalReservedUnits: 1,
        lowStockCount: 1,
        outOfStockCount: 1,
      },
    },
  ]);

  return (
    summary ?? {
      totalSkus: 0,
      activeSkus: 0,
      totalAvailableUnits: 0,
      totalReservedUnits: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
    }
  );
}
