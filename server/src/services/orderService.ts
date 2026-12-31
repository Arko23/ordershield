import crypto from "node:crypto";
import mongoose, { Types, type FilterQuery } from "mongoose";
import {
  Order,
  ORDER_STATUSES,
  type IOrder,
  type IOrderItem,
  type OrderDocument,
  type OrderSource,
  type OrderStatus,
  type StockState,
} from "../models";
import {
  isDuplicateKeyOnField,
  isMongoDuplicateKeyError,
} from "../utils/common";
import { AppError } from "../utils/errors";
import { normalizeBdPhone } from "../utils/phone";
import {
  commitStockAtomically,
  lockStockAtomically,
  releaseStockAtomically,
} from "./inventoryService";

export const MAX_ORDER_ITEMS = 25;
export const MAX_ORDER_ITEM_QTY = 10_000;
const MAX_ORDER_CODE_RETRIES = 3;

/**
 * Strict finite state machine governing valid order lifecycle transitions.
 * Terminal states (`DELIVERED`, `CANCELLED`, `RETURNED`) have no outgoing edges.
 */
export const ALLOWED_ORDER_TRANSITIONS: Record<
  OrderStatus,
  readonly OrderStatus[]
> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "RETURNED"],
  DELIVERED: [],
  CANCELLED: [],
  RETURNED: [],
};

export interface OrderSummaryDTO {
  totalOrders: number;
  pendingCount: number;
  inProgressCount: number;
  deliveredCount: number;
  cancelledOrReturnedCount: number;
  lockedCodValueBdt: number;
  deliveredValueBdt: number;
}

export interface CreateOrderCustomerInput {
  name: string;
  phoneRaw: string;
  address: string;
  district: string;
}

export interface CreateOrderItemInput {
  productId: string;
  qty: number;
}

export interface CreateOrderAtomicallyParams {
  shopId: string;
  createdBy: string;
  idempotencyKey: string;
  customer: CreateOrderCustomerInput;
  items: readonly CreateOrderItemInput[];
  source?: OrderSource;
}

export interface CreateOrderResult {
  order: OrderDocument;
  idempotentReplay: boolean;
}

export type OrderStockMutation = "NONE" | "COMMITTED" | "RELEASED";

export interface TransitionOrderStatusParams {
  shopId: string;
  orderId: string;
  nextStatus: OrderStatus;
}

export interface TransitionOrderStatusResult {
  order: OrderDocument;
  previousStatus: OrderStatus;
  stockMutation: OrderStockMutation;
}

interface ConsolidatedOrderItem {
  productId: string;
  qty: number;
}

function roundBdt(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * Deterministic locale-independent ASCII comparator used for canonical lock
 * ordering across multi-item transactions.
 */
function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function computeIdempotencyRequestHash(payload: {
  customer: {
    name: string;
    phoneNormalized: string;
    address: string;
    district: string;
  };
  items: ConsolidatedOrderItem[];
  source: OrderSource;
}): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex");
}

function assertIdempotencyPayloadMatch(
  existingOrder: OrderDocument,
  incomingHash: string
): void {
  if (
    existingOrder.idempotencyRequestHash &&
    existingOrder.idempotencyRequestHash !== incomingHash
  ) {
    throw new AppError(
      409,
      "IDEMPOTENCY_KEY_MISMATCH",
      "This Idempotency-Key was already used with a different order payload"
    );
  }
}

function generateOrderCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `OS-${year}-${suffix}`;
}

function getValidSourceStatuses(nextStatus: OrderStatus): OrderStatus[] {
  return ORDER_STATUSES.filter((status) =>
    ALLOWED_ORDER_TRANSITIONS[status].includes(nextStatus)
  );
}

/**
 * Consolidates duplicate `productId` entries by summing quantities, validates
 * every consolidated quantity is a safe integer within `[1, 10_000]`, and sorts
 * items deterministically by `productId` ascending to prevent MongoDB lock-order
 * deadlocks across concurrent multi-item orders.
 */
function consolidateAndSortItems(
  items: readonly CreateOrderItemInput[]
): ConsolidatedOrderItem[] {
  if (items.length === 0) {
    throw new AppError(
      400,
      "EMPTY_ORDER_ITEMS",
      "Order must contain at least one item"
    );
  }

  if (items.length > MAX_ORDER_ITEMS) {
    throw new AppError(
      400,
      "TOO_MANY_ORDER_ITEMS",
      `Order cannot contain more than ${MAX_ORDER_ITEMS} line items`
    );
  }

  const quantityByProductId = new Map<string, number>();

  for (const item of items) {
    if (!Types.ObjectId.isValid(item.productId)) {
      throw new AppError(
        400,
        "INVALID_PRODUCT_ID",
        `Invalid product ID format: ${item.productId}`
      );
    }

    if (
      !Number.isSafeInteger(item.qty) ||
      item.qty < 1 ||
      item.qty > MAX_ORDER_ITEM_QTY
    ) {
      throw new AppError(
        400,
        "INVALID_ORDER_QUANTITY",
        `Item quantity must be a whole number between 1 and ${MAX_ORDER_ITEM_QTY}`
      );
    }

    const canonicalProductId = new Types.ObjectId(item.productId).toHexString();
    const nextQty = (quantityByProductId.get(canonicalProductId) ?? 0) + item.qty;
    if (!Number.isSafeInteger(nextQty) || nextQty > MAX_ORDER_ITEM_QTY) {
      throw new AppError(
        400,
        "INVALID_ORDER_QUANTITY",
        `Consolidated quantity for product ${canonicalProductId} cannot exceed ${MAX_ORDER_ITEM_QTY}`
      );
    }

    quantityByProductId.set(canonicalProductId, nextQty);
  }

  return Array.from(quantityByProductId.entries())
    .map(([productId, qty]) => ({ productId, qty }))
    .sort((a, b) => compareAscii(a.productId, b.productId));
}

/**
 * Atomically creates a tenant-scoped order and locks stock for all requested SKUs
 * inside a single MongoDB multi-document transaction.
 *
 * Guarantees:
 * - Strict idempotency on `(shopId, idempotencyKey)` across fast-path, in-txn,
 *   and concurrent race collisions (no double stock locks).
 * - Authoritative server-side SKU, name, and pricing read from the locked Product doc.
 * - Deterministic lock ordering by `productId` ascending to avoid deadlocks.
 * - All-or-nothing rollback if any SKU lacks sufficient available stock.
 */
export async function createOrderAtomically(
  params: CreateOrderAtomicallyParams
): Promise<CreateOrderResult> {
  const {
    shopId,
    createdBy,
    idempotencyKey,
    customer,
    items,
    source = "MANUAL",
  } = params;

  if (!Types.ObjectId.isValid(shopId)) {
    throw new AppError(400, "INVALID_SHOP_ID", "Invalid shop identifier");
  }

  if (!Types.ObjectId.isValid(createdBy)) {
    throw new AppError(400, "INVALID_USER_ID", "Invalid user identifier");
  }

  const trimmedKey = idempotencyKey.trim();
  if (!trimmedKey) {
    throw new AppError(
      400,
      "MISSING_IDEMPOTENCY_KEY",
      "Idempotency-Key is required"
    );
  }

  const phoneNormalized = normalizeBdPhone(customer.phoneRaw);
  const consolidatedItems = consolidateAndSortItems(items);
  const idempotencyRequestHash = computeIdempotencyRequestHash({
    customer: {
      name: customer.name.trim(),
      phoneNormalized,
      address: customer.address.trim(),
      district: customer.district.trim(),
    },
    items: consolidatedItems,
    source,
  });

  // Fast-path idempotency check avoids opening a transaction on obvious retries
  const existingFastPath = await Order.findOne({
    shopId,
    idempotencyKey: trimmedKey,
  });
  if (existingFastPath) {
    assertIdempotencyPayloadMatch(existingFastPath, idempotencyRequestHash);
    return { order: existingFastPath, idempotentReplay: true };
  }

  const shopObjectId = new Types.ObjectId(shopId);
  const createdByObjectId = new Types.ObjectId(createdBy);

  const session = await mongoose.startSession();
  try {
    for (let attempt = 1; attempt <= MAX_ORDER_CODE_RETRIES; attempt += 1) {
      let txResult: CreateOrderResult | null = null;

      try {
        await session.withTransaction(async () => {
          txResult = null;

          // Re-check idempotency inside the transaction (and across driver retries)
          const existingInTxn = await Order.findOne({
            shopId: shopObjectId,
            idempotencyKey: trimmedKey,
          }).session(session);

          if (existingInTxn) {
            assertIdempotencyPayloadMatch(
              existingInTxn,
              idempotencyRequestHash
            );
            txResult = { order: existingInTxn, idempotentReplay: true };
            return;
          }

          const orderItems: IOrderItem[] = [];
          for (const item of consolidatedItems) {
            const lockedProduct = await lockStockAtomically({
              shopId,
              productId: item.productId,
              quantity: item.qty,
              session,
            });

            orderItems.push({
              productId: lockedProduct._id,
              sku: lockedProduct.sku,
              name: lockedProduct.name,
              qty: item.qty,
              unitPriceBdt: lockedProduct.priceBdt,
            });
          }

          const totalBdt = roundBdt(
            orderItems.reduce(
              (sum, item) => sum + item.unitPriceBdt * item.qty,
              0
            )
          );

          const [createdOrder] = await Order.create(
            [
              {
                shopId: shopObjectId,
                orderCode: generateOrderCode(),
                idempotencyKey: trimmedKey,
                idempotencyRequestHash,
                customer: {
                  name: customer.name.trim(),
                  phoneRaw: customer.phoneRaw.trim(),
                  phoneNormalized,
                  address: customer.address.trim(),
                  district: customer.district.trim(),
                },
                items: orderItems,
                totalBdt,
                status: "PENDING",
                stockState: "LOCKED",
                fraudScore: 0,
                fraudTier: "LOW",
                fraudSignals: [],
                source,
                createdBy: createdByObjectId,
              },
            ],
            { session }
          );

          if (!createdOrder) {
            throw new AppError(
              500,
              "ORDER_CREATION_FAILED",
              "Order could not be persisted"
            );
          }

          txResult = { order: createdOrder, idempotentReplay: false };
        });

        if (!txResult) {
          throw new AppError(
            500,
            "ORDER_CREATION_FAILED",
            "Order transaction completed without a result"
          );
        }

        return txResult;
      } catch (err) {
        // Rare orderCode collision: MongoDB already rolled back this txn; retry cleanly
        if (isDuplicateKeyOnField(err, "orderCode")) {
          if (attempt < MAX_ORDER_CODE_RETRIES) {
            continue;
          }
          throw new AppError(
            500,
            "ORDER_CODE_GENERATION_FAILED",
            "Unable to allocate a unique order code. Please retry."
          );
        }

        // Concurrent duplicate-key race on (shopId, idempotencyKey) or stock contention
        // caused by a winning sibling request with the exact same idempotencyKey.
        // MongoDB has already rolled back this transaction's stock locks.
        if (
          isDuplicateKeyOnField(err, "idempotencyKey") ||
          isMongoDuplicateKeyError(err) ||
          (err instanceof AppError && err.code === "INSUFFICIENT_STOCK")
        ) {
          const existingAfterRace = await Order.findOne({
            shopId: shopObjectId,
            idempotencyKey: trimmedKey,
          });
          if (existingAfterRace) {
            assertIdempotencyPayloadMatch(
              existingAfterRace,
              idempotencyRequestHash
            );
            return { order: existingAfterRace, idempotentReplay: true };
          }
        }

        throw err;
      }
    }

    throw new AppError(
      500,
      "ORDER_CODE_GENERATION_FAILED",
      "Unable to allocate a unique order code. Please retry."
    );
  } finally {
    await session.endSession();
  }
}

/**
 * Atomically transitions an order along the allowed finite state machine and
 * commits or releases locked inventory inside a single MongoDB transaction.
 *
 * Uses a conditional `findOneAndUpdate` claim guarded by valid source statuses
 * (and `stockState: "LOCKED"` for terminal stock mutations) so concurrent
 * transitions can never double-commit or double-release stock.
 */
export async function transitionOrderStatusAtomically(
  params: TransitionOrderStatusParams
): Promise<TransitionOrderStatusResult> {
  const { shopId, orderId, nextStatus } = params;

  if (!Types.ObjectId.isValid(shopId)) {
    throw new AppError(400, "INVALID_SHOP_ID", "Invalid shop identifier");
  }

  if (!Types.ObjectId.isValid(orderId)) {
    throw new AppError(400, "INVALID_ORDER_ID", "Invalid order ID format");
  }

  const validFromStatuses = getValidSourceStatuses(nextStatus);
  if (validFromStatuses.length === 0) {
    throw new AppError(
      400,
      "INVALID_ORDER_TRANSITION",
      `Cannot transition an order to ${nextStatus}`
    );
  }

  let nextStockState: StockState | undefined;
  let stockMutation: OrderStockMutation = "NONE";

  if (nextStatus === "DELIVERED") {
    nextStockState = "COMMITTED";
    stockMutation = "COMMITTED";
  } else if (nextStatus === "CANCELLED" || nextStatus === "RETURNED") {
    nextStockState = "RELEASED";
    stockMutation = "RELEASED";
  }

  const shopObjectId = new Types.ObjectId(shopId);
  const orderObjectId = new Types.ObjectId(orderId);

  const session = await mongoose.startSession();
  try {
    let txResult: TransitionOrderStatusResult | null = null;

    await session.withTransaction(async () => {
      txResult = null;

      const claimFilter: FilterQuery<IOrder> = {
        _id: orderObjectId,
        shopId: shopObjectId,
        status: { $in: validFromStatuses },
        ...(nextStockState ? { stockState: "LOCKED" } : {}),
      };

      const updateFields: Partial<Pick<IOrder, "status" | "stockState">> = {
        status: nextStatus,
        ...(nextStockState ? { stockState: nextStockState } : {}),
      };

      // Return PRE-update document so we have authoritative `previousStatus` and `items`
      const preUpdate = await Order.findOneAndUpdate(
        claimFilter,
        { $set: updateFields },
        { new: false, session }
      );

      if (!preUpdate) {
        const existing = await Order.findOne({
          _id: orderObjectId,
          shopId: shopObjectId,
        })
          .select("status stockState")
          .session(session)
          .lean();

        if (!existing) {
          throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
        }

        throw new AppError(
          409,
          "INVALID_ORDER_TRANSITION",
          `Cannot transition order from ${existing.status} to ${nextStatus}`,
          {
            currentStatus: existing.status,
            requestedStatus: nextStatus,
            stockState: existing.stockState,
          }
        );
      }

      if (stockMutation !== "NONE") {
        const sortedItems = [...preUpdate.items].sort((a, b) =>
          compareAscii(a.productId.toHexString(), b.productId.toHexString())
        );

        for (const item of sortedItems) {
          if (stockMutation === "COMMITTED") {
            await commitStockAtomically({
              shopId,
              productId: item.productId.toString(),
              quantity: item.qty,
              session,
            });
          } else {
            await releaseStockAtomically({
              shopId,
              productId: item.productId.toString(),
              quantity: item.qty,
              session,
            });
          }
        }
      }

      const updatedOrder = await Order.findOne({
        _id: orderObjectId,
        shopId: shopObjectId,
      }).session(session);

      if (!updatedOrder) {
        throw new AppError(
          500,
          "ORDER_TRANSITION_FAILED",
          "Updated order could not be loaded"
        );
      }

      txResult = {
        order: updatedOrder,
        previousStatus: preUpdate.status,
        stockMutation,
      };
    });

    if (!txResult) {
      throw new AppError(
        500,
        "ORDER_TRANSITION_FAILED",
        "Order transition completed without a result"
      );
    }

    return txResult;
  } finally {
    await session.endSession();
  }
}

/**
 * Computes tenant-scoped order pipeline summary metrics in a single MongoDB aggregation.
 */
export async function getShopOrderSummary(
  shopId: string
): Promise<OrderSummaryDTO> {
  if (!Types.ObjectId.isValid(shopId)) {
    throw new AppError(400, "INVALID_SHOP_ID", "Invalid shop identifier");
  }

  const [summary] = await Order.aggregate<OrderSummaryDTO>([
    {
      $match: {
        shopId: new Types.ObjectId(shopId),
      },
    },
    {
      $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        pendingCount: {
          $sum: {
            $cond: [{ $eq: ["$status", "PENDING"] }, 1, 0],
          },
        },
        inProgressCount: {
          $sum: {
            $cond: [
              { $in: ["$status", ["CONFIRMED", "PACKED", "SHIPPED"]] },
              1,
              0,
            ],
          },
        },
        deliveredCount: {
          $sum: {
            $cond: [{ $eq: ["$status", "DELIVERED"] }, 1, 0],
          },
        },
        cancelledOrReturnedCount: {
          $sum: {
            $cond: [{ $in: ["$status", ["CANCELLED", "RETURNED"]] }, 1, 0],
          },
        },
        lockedCodValueBdt: {
          $sum: {
            $cond: [{ $eq: ["$stockState", "LOCKED"] }, "$totalBdt", 0],
          },
        },
        deliveredValueBdt: {
          $sum: {
            $cond: [{ $eq: ["$status", "DELIVERED"] }, "$totalBdt", 0],
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        totalOrders: 1,
        pendingCount: 1,
        inProgressCount: 1,
        deliveredCount: 1,
        cancelledOrReturnedCount: 1,
        lockedCodValueBdt: 1,
        deliveredValueBdt: 1,
      },
    },
  ]);

  if (!summary) {
    return {
      totalOrders: 0,
      pendingCount: 0,
      inProgressCount: 0,
      deliveredCount: 0,
      cancelledOrReturnedCount: 0,
      lockedCodValueBdt: 0,
      deliveredValueBdt: 0,
    };
  }

  return {
    ...summary,
    lockedCodValueBdt: roundBdt(summary.lockedCodValueBdt),
    deliveredValueBdt: roundBdt(summary.deliveredValueBdt),
  };
}
