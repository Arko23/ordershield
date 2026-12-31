import type { Request, Response } from "express";
import { Types, type FilterQuery, type SortOrder } from "mongoose";
import { z } from "zod";
import {
  Order,
  ORDER_SOURCES,
  ORDER_STATUSES,
  type FraudTier,
  type IOrder,
  type OrderSource,
  type OrderStatus,
  type StockState,
} from "../models";
import {
  ALLOWED_ORDER_TRANSITIONS,
  createOrderAtomically,
  getShopOrderSummary,
  MAX_ORDER_ITEM_QTY,
  MAX_ORDER_ITEMS,
  transitionOrderStatusAtomically,
} from "../services/orderService";
import { emptyToUndefined, escapeRegex } from "../utils/common";
import { AppError } from "../utils/errors";

export interface OrderCustomerDTO {
  name: string;
  phoneRaw: string;
  phoneNormalized: string;
  address: string;
  district: string;
}

export interface OrderItemDTO {
  productId: string;
  sku: string;
  name: string;
  qty: number;
  unitPriceBdt: number;
  lineTotalBdt: number;
}

export interface OrderDTO {
  id: string;
  shopId: string;
  orderCode: string;
  idempotencyKey: string;
  customer: OrderCustomerDTO;
  items: OrderItemDTO[];
  totalBdt: number;
  status: OrderStatus;
  allowedNextStatuses: OrderStatus[];
  stockState: StockState;
  fraudScore: number;
  fraudTier: FraudTier;
  fraudSignals: string[];
  source: OrderSource;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type OrderLike = Pick<
  IOrder,
  | "shopId"
  | "orderCode"
  | "idempotencyKey"
  | "customer"
  | "items"
  | "totalBdt"
  | "status"
  | "stockState"
  | "fraudScore"
  | "fraudTier"
  | "fraudSignals"
  | "source"
  | "createdBy"
  | "createdAt"
  | "updatedAt"
> & {
  _id: Types.ObjectId;
};

const MAX_ORDERS_LIST_LIMIT = 250;
const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const IDEMPOTENCY_KEY_REGEX = /^[\x21-\x7E]{8,128}$/;

export const listOrdersQuerySchema = z.object({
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
    z.enum(["all", ...ORDER_STATUSES]).default("all")
  ),
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(["newest", "oldest", "total_desc"]).default("newest")
  ),
});

export const createOrderBodySchema = z
  .object({
    customer: z
      .object({
        name: z
          .string()
          .trim()
          .min(2, "Customer name must be at least 2 characters")
          .max(100, "Customer name cannot exceed 100 characters"),
        phone: z
          .string()
          .trim()
          .min(8, "Phone number must be between 8 and 25 characters")
          .max(25, "Phone number must be between 8 and 25 characters"),
        address: z
          .string()
          .trim()
          .min(5, "Delivery address must be at least 5 characters")
          .max(300, "Delivery address cannot exceed 300 characters"),
        district: z
          .string()
          .trim()
          .min(2, "District must be at least 2 characters")
          .max(60, "District cannot exceed 60 characters"),
      })
      .strict(),
    items: z
      .array(
        z
          .object({
            productId: z
              .string()
              .trim()
              .regex(OBJECT_ID_REGEX, "Invalid product ID format")
              .transform((val) => val.toLowerCase()),
            qty: z
              .number()
              .int("Quantity must be a whole number")
              .min(1, "Quantity must be at least 1")
              .max(
                MAX_ORDER_ITEM_QTY,
                `Quantity cannot exceed ${MAX_ORDER_ITEM_QTY.toLocaleString("en-US")}`
              ),
          })
          .strict()
      )
      .min(1, "Order must contain at least one item")
      .max(
        MAX_ORDER_ITEMS,
        `Order cannot contain more than ${MAX_ORDER_ITEMS} line items`
      ),
    source: z.enum(ORDER_SOURCES).optional().default("MANUAL"),
  })
  .strict();

export const transitionOrderStatusBodySchema = z
  .object({
    status: z.enum(ORDER_STATUSES),
  })
  .strict();

type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
type CreateOrderBody = z.infer<typeof createOrderBodySchema>;
type TransitionOrderStatusBody = z.infer<
  typeof transitionOrderStatusBodySchema
>;

export function toOrderDTO(doc: OrderLike): OrderDTO {
  return {
    id: doc._id.toString(),
    shopId: doc.shopId.toString(),
    orderCode: doc.orderCode,
    idempotencyKey: doc.idempotencyKey,
    customer: {
      name: doc.customer.name,
      phoneRaw: doc.customer.phoneRaw,
      phoneNormalized: doc.customer.phoneNormalized,
      address: doc.customer.address,
      district: doc.customer.district,
    },
    items: doc.items.map((item) => ({
      productId: item.productId.toString(),
      sku: item.sku,
      name: item.name,
      qty: item.qty,
      unitPriceBdt: item.unitPriceBdt,
      lineTotalBdt: Math.round(item.unitPriceBdt * item.qty * 100) / 100,
    })),
    totalBdt: doc.totalBdt,
    status: doc.status,
    allowedNextStatuses: [...ALLOWED_ORDER_TRANSITIONS[doc.status]],
    stockState: doc.stockState,
    fraudScore: doc.fraudScore,
    fraudTier: doc.fraudTier,
    fraudSignals: [...doc.fraudSignals],
    source: doc.source,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function requireTenantAuth(req: Request): { shopId: string; userId: string } {
  if (!req.auth || !req.auth.shopId) {
    throw new AppError(403, "SHOP_REQUIRED", "Active shop membership required");
  }
  return {
    shopId: req.auth.shopId,
    userId: req.auth.userId,
  };
}

function requireValidOrderId(req: Request): string {
  const rawId = req.params.id;
  if (typeof rawId !== "string" || !Types.ObjectId.isValid(rawId)) {
    throw new AppError(400, "INVALID_ORDER_ID", "Invalid order ID format");
  }
  return rawId;
}

function extractIdempotencyKey(req: Request): string {
  const rawHeader = req.headers["idempotency-key"];
  const trimmed = typeof rawHeader === "string" ? rawHeader.trim() : "";

  if (!trimmed || !IDEMPOTENCY_KEY_REGEX.test(trimmed)) {
    throw new AppError(
      400,
      "MISSING_IDEMPOTENCY_KEY",
      "A valid Idempotency-Key header (8-128 printable ASCII characters with no whitespace) is required"
    );
  }

  return trimmed;
}

function resolveSortSpec(
  sort: ListOrdersQuery["sort"]
): Record<string, SortOrder> {
  switch (sort) {
    case "oldest":
      return { createdAt: 1, _id: 1 };
    case "total_desc":
      return { totalBdt: -1, createdAt: -1 };
    case "newest":
    default:
      return { createdAt: -1, _id: -1 };
  }
}

/**
 * POST /api/v1/orders
 * Creates an order with atomic multi-SKU stock locking and strict idempotency
 * keyed by `(shopId, Idempotency-Key)`.
 */
export async function createOrder(req: Request, res: Response): Promise<void> {
  const { shopId, userId } = requireTenantAuth(req);
  const idempotencyKey = extractIdempotencyKey(req);
  const body = req.body as CreateOrderBody;

  const { order, idempotentReplay } = await createOrderAtomically({
    shopId,
    createdBy: userId,
    idempotencyKey,
    customer: {
      name: body.customer.name,
      phoneRaw: body.customer.phone,
      address: body.customer.address,
      district: body.customer.district,
    },
    items: body.items,
    source: body.source,
  });

  res.setHeader("Idempotent-Replay", idempotentReplay ? "true" : "false");

  console.log(
    "[orders]",
    JSON.stringify({
      action: "CREATE",
      shopId,
      orderId: order._id.toString(),
      orderCode: order.orderCode,
      idempotentReplay,
      itemCount: order.items.length,
      totalBdt: order.totalBdt,
      status: order.status,
      stockState: order.stockState,
      source: order.source,
      actorUserId: userId,
    })
  );

  res.status(idempotentReplay ? 200 : 201).json({
    data: {
      order: toOrderDTO(order),
      idempotentReplay,
    },
  });
}

/**
 * GET /api/v1/orders
 * Lists tenant-scoped orders with escaped search, status filter, sorting,
 * and a single-pipeline order summary.
 */
export async function listOrders(req: Request, res: Response): Promise<void> {
  const { shopId } = requireTenantAuth(req);
  const query = listOrdersQuerySchema.parse(req.query);

  const filter: FilterQuery<IOrder> = {
    shopId: new Types.ObjectId(shopId),
  };

  if (query.status !== "all") {
    filter.status = query.status;
  }

  if (query.search) {
    const safeRegex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { orderCode: safeRegex },
      { "customer.name": safeRegex },
      { "customer.phoneRaw": safeRegex },
      { "customer.phoneNormalized": safeRegex },
      { "customer.district": safeRegex },
      { "items.sku": safeRegex },
      { "items.name": safeRegex },
    ];
  }

  const [orders, summary] = await Promise.all([
    Order.find(filter)
      .sort(resolveSortSpec(query.sort))
      .limit(MAX_ORDERS_LIST_LIMIT)
      .lean(),
    getShopOrderSummary(shopId),
  ]);

  res.status(200).json({
    data: {
      orders: orders.map(toOrderDTO),
      summary,
    },
  });
}

/**
 * GET /api/v1/orders/:id
 * Retrieves a single tenant-scoped order by ID.
 */
export async function getOrderById(req: Request, res: Response): Promise<void> {
  const { shopId } = requireTenantAuth(req);
  const orderId = requireValidOrderId(req);

  const order = await Order.findOne({ _id: orderId, shopId }).lean();
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  res.status(200).json({
    data: {
      order: toOrderDTO(order),
    },
  });
}

/**
 * PATCH /api/v1/orders/:id/status
 * Atomically transitions an order along the allowed state machine and commits
 * or releases reserved inventory on terminal states.
 */
export async function transitionOrderStatus(
  req: Request,
  res: Response
): Promise<void> {
  const { shopId, userId } = requireTenantAuth(req);
  const orderId = requireValidOrderId(req);
  const body = req.body as TransitionOrderStatusBody;

  const { order, previousStatus, stockMutation } =
    await transitionOrderStatusAtomically({
      shopId,
      orderId,
      nextStatus: body.status,
    });

  console.log(
    "[orders]",
    JSON.stringify({
      action: "STATUS_TRANSITION",
      shopId,
      orderId: order._id.toString(),
      orderCode: order.orderCode,
      previousStatus,
      nextStatus: order.status,
      stockState: order.stockState,
      stockMutation,
      actorUserId: userId,
    })
  );

  res.status(200).json({
    data: {
      order: toOrderDTO(order),
      previousStatus,
      stockMutation,
    },
  });
}
