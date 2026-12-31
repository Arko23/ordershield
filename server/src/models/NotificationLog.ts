import {
  model,
  models,
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";

export const NOTIFICATION_TYPES = [
  "HIGH_RISK_ORDER",
  "LOW_STOCK",
  "PARCEL_RETURNED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotificationLog {
  shopId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  deliveredCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationLogDocument = HydratedDocument<INotificationLog>;

const notificationLogSchema = new Schema<INotificationLog>(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: "Shop",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    deliveredCount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

export const NotificationLog: Model<INotificationLog> =
  (models.NotificationLog as Model<INotificationLog> | undefined) ??
  model<INotificationLog>("NotificationLog", notificationLogSchema);
