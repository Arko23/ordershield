import {
  model,
  models,
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";

export const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "RETURNED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STOCK_STATES = ["LOCKED", "COMMITTED", "RELEASED"] as const;
export type StockState = (typeof STOCK_STATES)[number];

export const FRAUD_TIERS = ["LOW", "MEDIUM", "HIGH"] as const;
export type FraudTier = (typeof FRAUD_TIERS)[number];

export const ORDER_SOURCES = ["MANUAL", "AI_PARSER"] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export interface IOrderCustomer {
  name: string;
  phoneRaw: string;
  phoneNormalized: string;
  address: string;
  district: string;
}

export interface IOrderItem {
  productId: Types.ObjectId;
  sku: string;
  name: string;
  qty: number;
  unitPriceBdt: number;
}

export interface IOrder {
  shopId: Types.ObjectId;
  orderCode: string;
  idempotencyKey: string;
  idempotencyRequestHash?: string;
  customer: IOrderCustomer;
  items: IOrderItem[];
  totalBdt: number;
  status: OrderStatus;
  stockState: StockState;
  fraudScore: number;
  fraudTier: FraudTier;
  fraudSignals: string[];
  source: OrderSource;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type OrderDocument = HydratedDocument<IOrder>;

const orderCustomerSchema = new Schema<IOrderCustomer>(
  {
    name: { type: String, required: true, trim: true },
    phoneRaw: { type: String, required: true, trim: true },
    phoneNormalized: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    district: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const orderItemSchema = new Schema<IOrderItem>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    sku: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    qty: { type: Number, required: true, min: 1 },
    unitPriceBdt: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const orderSchema = new Schema<IOrder>(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: "Shop",
      required: true,
    },
    orderCode: {
      type: String,
      required: true,
      trim: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
    },
    idempotencyRequestHash: {
      type: String,
      trim: true,
    },
    customer: {
      type: orderCustomerSchema,
      required: true,
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (value: IOrderItem[]) => value.length > 0,
        message: "Order must contain at least one item",
      },
    },
    totalBdt: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "PENDING",
      required: true,
    },
    stockState: {
      type: String,
      enum: STOCK_STATES,
      default: "LOCKED",
      required: true,
    },
    fraudScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
      required: true,
    },
    fraudTier: {
      type: String,
      enum: FRAUD_TIERS,
      default: "LOW",
      required: true,
    },
    fraudSignals: {
      type: [String],
      default: [],
    },
    source: {
      type: String,
      enum: ORDER_SOURCES,
      default: "MANUAL",
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ shopId: 1, idempotencyKey: 1 }, { unique: true });
orderSchema.index({ shopId: 1, orderCode: 1 }, { unique: true });
orderSchema.index({ "customer.phoneNormalized": 1, status: 1 });

export const Order: Model<IOrder> =
  (models.Order as Model<IOrder> | undefined) ??
  model<IOrder>("Order", orderSchema);
