import { getFirebaseAuth } from "@/lib/firebase";
import type {
  ApiErrorBody,
  ApiSuccess,
  AuthSessionDTO,
  InviteStaffPayload,
  OnboardingPayload,
  RbacCheckPayload,
  StaffMemberDTO,
} from "@/types/auth";
import type {
  AdjustStockPayload,
  CreateProductPayload,
  DeleteProductResponse,
  ProductDTO,
  ProductListResponse,
  ProductSortOption,
  ProductStatusFilter,
  StockAdjustmentResponse,
  UpdateProductPayload,
} from "@/types/inventory";
import type {
  CreateOrderPayload,
  CreateOrderResponse,
  OrderListResponse,
  OrderSortOption,
  OrderStatus,
  OrderStatusFilter,
  TransitionOrderStatusResponse,
} from "@/types/order";

const DEFAULT_API_URL = "http://localhost:5000";

function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  const base = raw && raw.length > 0 ? raw : DEFAULT_API_URL;
  return base.replace(/\/+$/, "");
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
  }) {
    super(params.message);
    this.name = "ApiError";
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
  }
}

export interface ApiFetchOptions extends Omit<RequestInit, "headers"> {
  headers?: HeadersInit;
  /**
   * Optional explicit token override (useful immediately after sign-in).
   */
  token?: string;
  /**
   * Force Firebase SDK to mint a fresh ID token before calling the API.
   */
  forceRefreshToken?: boolean;
  /**
   * Skip attaching Authorization header for public endpoints.
   */
  skipAuth?: boolean;
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (!value || typeof value !== "object") {
    return false;
  }
  const maybe = value as Record<string, unknown>;
  if (!maybe.error || typeof maybe.error !== "object") {
    return false;
  }
  const err = maybe.error as Record<string, unknown>;
  return typeof err.code === "string" && typeof err.message === "string";
}

function isApiSuccessBody<T>(value: unknown): value is ApiSuccess<T> {
  return Boolean(value && typeof value === "object" && "data" in value);
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

/**
 * Strongly-typed fetch wrapper that automatically injects the current Firebase
 * ID token as a Bearer header, unwraps `{ data }`, and throws `ApiError` on failure.
 */
export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const {
    headers: customHeaders,
    token: explicitToken,
    forceRefreshToken = false,
    skipAuth = false,
    body,
    ...restOptions
  } = options;

  const headers = new Headers(customHeaders);

  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  if (
    body !== undefined &&
    !(body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  if (!skipAuth) {
    let idToken = explicitToken;
    if (!idToken) {
      const auth = getFirebaseAuth();
      const currentUser = auth?.currentUser;
      if (currentUser) {
        idToken = await currentUser.getIdToken(forceRefreshToken);
      }
    }

    if (idToken) {
      headers.set("Authorization", `Bearer ${idToken}`);
    }
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  let response: Response;
  try {
    response = await fetch(url, {
      ...restOptions,
      headers,
      body,
    });
  } catch (networkError) {
    if (isAbortError(networkError)) {
      throw networkError;
    }

    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message:
        networkError instanceof Error
          ? `Unable to reach OrderShield API (${networkError.message})`
          : "Unable to reach OrderShield API. Verify the backend server is running.",
    });
  }

  const contentType = response.headers.get("content-type") ?? "";
  let parsedBody: unknown = null;

  if (contentType.includes("application/json")) {
    try {
      parsedBody = await response.json();
    } catch {
      parsedBody = null;
    }
  } else {
    const text = await response.text().catch(() => "");
    parsedBody = text || null;
  }

  if (!response.ok) {
    if (isApiErrorBody(parsedBody)) {
      throw new ApiError({
        status: response.status,
        code: parsedBody.error.code,
        message: parsedBody.error.message,
        details: parsedBody.error.details,
      });
    }

    throw new ApiError({
      status: response.status,
      code: `HTTP_${response.status}`,
      message:
        typeof parsedBody === "string" && parsedBody.trim().length > 0
          ? parsedBody
          : response.statusText || "Request failed",
    });
  }

  if (isApiSuccessBody<T>(parsedBody)) {
    return parsedBody.data;
  }

  return parsedBody as T;
}

/**
 * Syncs the verified Firebase user against MongoDB and returns the authoritative
 * user role and tenant shop metadata.
 */
export async function syncSession(
  displayName?: string,
  options?: { forceRefreshToken?: boolean }
): Promise<AuthSessionDTO> {
  const payload =
    displayName && displayName.trim().length > 0
      ? { displayName: displayName.trim() }
      : {};

  return apiFetch<AuthSessionDTO>("/api/v1/auth/sync", {
    method: "POST",
    body: JSON.stringify(payload),
    forceRefreshToken: options?.forceRefreshToken,
  });
}

/**
 * Creates a shop tenant for a newly registered OWNER and binds their session.
 */
export async function completeOnboarding(
  payload: OnboardingPayload
): Promise<AuthSessionDTO> {
  return apiFetch<AuthSessionDTO>("/api/v1/auth/onboarding", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Lists all members belonging to the authenticated OWNER's shop.
 */
export async function fetchStaffMembers(): Promise<StaffMemberDTO[]> {
  const response = await apiFetch<{ members: StaffMemberDTO[] }>(
    "/api/v1/auth/staff",
    { method: "GET" }
  );
  return response.members;
}

/**
 * Pre-registers or invites a STAFF member by email for the authenticated OWNER's shop.
 */
export async function inviteStaffMember(
  payload: InviteStaffPayload
): Promise<StaffMemberDTO> {
  const response = await apiFetch<{ member: StaffMemberDTO }>(
    "/api/v1/auth/staff",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return response.member;
}

/**
 * Exercises the server-side tenant RBAC verification endpoint.
 */
export async function checkTenantRbac(): Promise<RbacCheckPayload> {
  return apiFetch<RbacCheckPayload>("/api/v1/auth/rbac-check/tenant", {
    method: "GET",
  });
}

/**
 * Exercises the server-side Super Admin RBAC verification endpoint.
 */
export async function checkAdminRbac(): Promise<RbacCheckPayload> {
  return apiFetch<RbacCheckPayload>("/api/v1/auth/rbac-check/admin", {
    method: "GET",
  });
}

/**
 * Lists tenant-scoped SKUs alongside real-time inventory health telemetry.
 */
export async function fetchProducts(
  params?: {
    search?: string;
    status?: ProductStatusFilter;
    sort?: ProductSortOption;
  },
  options?: { signal?: AbortSignal }
): Promise<ProductListResponse> {
  const searchParams = new URLSearchParams();
  const trimmedSearch = params?.search?.trim();

  if (trimmedSearch) {
    searchParams.set("search", trimmedSearch);
  }
  if (params?.status && params.status !== "all") {
    searchParams.set("status", params.status);
  }
  if (params?.sort) {
    searchParams.set("sort", params.sort);
  }

  const query = searchParams.toString();
  const path = query ? `/api/v1/products?${query}` : "/api/v1/products";

  return apiFetch<ProductListResponse>(path, {
    method: "GET",
    signal: options?.signal,
  });
}

/**
 * Creates a new SKU scoped to the authenticated OWNER's shop.
 */
export async function createProduct(
  payload: CreateProductPayload
): Promise<ProductDTO> {
  const response = await apiFetch<{ product: ProductDTO }>(
    "/api/v1/products",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return response.product;
}

/**
 * Updates SKU metadata (name, SKU, variant, price, low-stock threshold, active status).
 * Stock mutations MUST go through `adjustProductStock`.
 */
export async function updateProduct(
  id: string,
  payload: UpdateProductPayload
): Promise<ProductDTO> {
  const response = await apiFetch<{ product: ProductDTO }>(
    `/api/v1/products/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  return response.product;
}

/**
 * Executes an atomic conditional stock transition (`RESTOCK`, `DEDUCT`, `LOCK`, `RELEASE`, `COMMIT`).
 */
export async function adjustProductStock(
  id: string,
  payload: AdjustStockPayload
): Promise<StockAdjustmentResponse> {
  return apiFetch<StockAdjustmentResponse>(
    `/api/v1/products/${encodeURIComponent(id)}/stock`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * Deletes a SKU belonging to the OWNER's shop (requires `reservedStock === 0`).
 */
export async function deleteProduct(id: string): Promise<DeleteProductResponse> {
  return apiFetch<DeleteProductResponse>(
    `/api/v1/products/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    }
  );
}

/**
 * Lists tenant-scoped orders alongside live COD & pipeline summary telemetry.
 */
export async function fetchOrders(
  params?: {
    search?: string;
    status?: OrderStatusFilter;
    sort?: OrderSortOption;
  },
  options?: { signal?: AbortSignal }
): Promise<OrderListResponse> {
  const searchParams = new URLSearchParams();
  const trimmedSearch = params?.search?.trim();

  if (trimmedSearch) {
    searchParams.set("search", trimmedSearch);
  }
  if (params?.status && params.status !== "all") {
    searchParams.set("status", params.status);
  }
  if (params?.sort) {
    searchParams.set("sort", params.sort);
  }

  const query = searchParams.toString();
  const path = query ? `/api/v1/orders?${query}` : "/api/v1/orders";

  return apiFetch<OrderListResponse>(path, {
    method: "GET",
    signal: options?.signal,
  });
}

/**
 * Creates a new idempotent order and atomically locks inventory on the server.
 * Always transmits `Idempotency-Key` so retries never duplicate orders or double-lock stock.
 */
export async function createOrder(
  payload: CreateOrderPayload,
  idempotencyKey: string
): Promise<CreateOrderResponse> {
  return apiFetch<CreateOrderResponse>("/api/v1/orders", {
    method: "POST",
    headers: {
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Transitions an order along the server-validated fulfillment state machine
 * (`CONFIRMED`, `PACKED`, `SHIPPED`, `DELIVERED`, `CANCELLED`, `RETURNED`).
 */
export async function transitionOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<TransitionOrderStatusResponse> {
  return apiFetch<TransitionOrderStatusResponse>(
    `/api/v1/orders/${encodeURIComponent(orderId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
}
