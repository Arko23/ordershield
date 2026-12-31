import {
  model,
  models,
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";

export const FRAUD_SEVERITIES = ["MEDIUM", "HIGH", "CRITICAL"] as const;
export type FraudSeverity = (typeof FRAUD_SEVERITIES)[number];

export const BLACKLIST_STATUSES = ["ACTIVE", "REMOVED"] as const;
export type BlacklistStatus = (typeof BLACKLIST_STATUSES)[number];

export interface IFraudBlacklist {
  phoneNormalized: string;
  reason: string;
  severity: FraudSeverity;
  riskPoints: number;
  status: BlacklistStatus;
  addedByAdminId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type FraudBlacklistDocument = HydratedDocument<IFraudBlacklist>;

const fraudBlacklistSchema = new Schema<IFraudBlacklist>(
  {
    phoneNormalized: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
    },
    severity: {
      type: String,
      enum: FRAUD_SEVERITIES,
      required: true,
    },
    riskPoints: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    status: {
      type: String,
      enum: BLACKLIST_STATUSES,
      default: "ACTIVE",
      required: true,
    },
    addedByAdminId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

export const FraudBlacklist: Model<IFraudBlacklist> =
  (models.FraudBlacklist as Model<IFraudBlacklist> | undefined) ??
  model<IFraudBlacklist>("FraudBlacklist", fraudBlacklistSchema);
