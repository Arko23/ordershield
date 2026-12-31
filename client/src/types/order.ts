export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PACKED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "RETURNED";

export type StockState = "LOCKED" | "COMMITTED" | "RELEASED";

export type FraudTier = "LOW" | "MEDIUM" | "HIGH";

export type OrderSource = "MANUAL" | "AI_PARSER";

export type OrderStatusFilter = "all" | OrderStatus;

export type OrderSortOption = "newest" | "oldest" | "total_desc";

export type OrderStockMutation = "NONE" | "COMMITTED" | "RELEASED";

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

export interface OrderSummaryDTO {
  totalOrders: number;
  pendingCount: number;
  inProgressCount: number;
  deliveredCount: number;
  cancelledOrReturnedCount: number;
  lockedCodValueBdt: number;
  deliveredValueBdt: number;
}

export interface OrderListResponse {
  orders: OrderDTO[];
  summary: OrderSummaryDTO;
}

export interface CreateOrderPayload {
  customer: {
    name: string;
    phone: string;
    address: string;
    district: string;
  };
  items: Array<{ productId: string; qty: number }>;
  source?: OrderSource;
}

export interface CreateOrderResponse {
  order: OrderDTO;
  idempotentReplay: boolean;
}

export interface TransitionOrderStatusResponse {
  order: OrderDTO;
  previousStatus: OrderStatus;
  stockMutation: OrderStockMutation;
}
