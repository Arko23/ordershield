import {
  model,
  models,
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";

export const USER_ROLES = ["ADMIN", "OWNER", "STAFF"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface IUser {
  /**
   * Omitted (undefined) for pre-invited STAFF accounts prior to first Firebase sign-in.
   * MongoDB's sparse unique index ignores documents where `firebaseUid` is absent,
   * while enforcing uniqueness for all bound Firebase accounts.
   */
  firebaseUid?: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: Types.ObjectId | null;
  fcmTokens: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
  {
    firebaseUid: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      required: true,
    },
    shopId: {
      type: Schema.Types.ObjectId,
      ref: "Shop",
      default: null,
      index: true,
    },
    fcmTokens: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

export const User: Model<IUser> =
  (models.User as Model<IUser> | undefined) ?? model<IUser>("User", userSchema);
