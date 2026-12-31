export type UserRole = "ADMIN" | "OWNER" | "STAFF";

export type ShopStatus = "ACTIVE" | "SUSPENDED";

export interface ShopDTO {
  id: string;
  name: string;
  slug: string;
  status: ShopStatus;
  lowStockThreshold: number;
  highRiskThreshold: number;
  createdAt: string;
}

export interface UserDTO {
  id: string;
  firebaseUid: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: string | null;
  isOnboarded: boolean;
  isActivated: boolean;
  createdAt: string;
}

export interface StaffMemberDTO {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: string | null;
  isActivated: boolean;
  createdAt: string;
}

export interface AuthSessionDTO {
  user: UserDTO;
  shop: ShopDTO | null;
}

export interface ApiSuccess<T> {
  data: T;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface OnboardingPayload {
  shopName: string;
  slug?: string;
  lowStockThreshold?: number;
  highRiskThreshold?: number;
}

export interface InviteStaffPayload {
  email: string;
  displayName: string;
}

export interface RbacCheckPayload {
  ok: boolean;
  scope: "TENANT" | "ADMIN";
  role: UserRole;
  shopId?: string;
}
