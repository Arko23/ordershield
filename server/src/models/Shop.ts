import {
  model,
  models,
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";

export const SHOP_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type ShopStatus = (typeof SHOP_STATUSES)[number];

export interface IShop {
  name: string;
  slug: string;
  status: ShopStatus;
  lowStockThreshold: number;
  highRiskThreshold: number;
  ownerUserId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type ShopDocument = HydratedDocument<IShop>;

const shopSchema = new Schema<IShop>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    status: {
      type: String,
      enum: SHOP_STATUSES,
      default: "ACTIVE",
      required: true,
    },
    lowStockThreshold: {
      type: Number,
      min: 1,
      default: 5,
      required: true,
    },
    highRiskThreshold: {
      type: Number,
      min: 10,
      max: 100,
      default: 70,
      required: true,
    },
    ownerUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Shop: Model<IShop> =
  (models.Shop as Model<IShop> | undefined) ?? model<IShop>("Shop", shopSchema);
