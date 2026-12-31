"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Check,
  ClipboardPlus,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";

import { useModalAccessibility } from "@/hooks/useModalAccessibility";
import {
  ApiError,
  createOrder,
  fetchProducts,
  isAbortError,
} from "@/lib/api";
import { MODAL_CARD_VARIANTS, MODAL_OVERLAY_VARIANTS } from "@/lib/motion";
import type { ProductDTO } from "@/types/inventory";
import type { CreateOrderResponse } from "@/types/order";

const BD_DISTRICTS = [
  "Dhaka",
  "Chattogram",
  "Gazipur",
  "Narayanganj",
  "Sylhet",
  "Rajshahi",
  "Khulna",
  "Cumilla",
  "Mymensingh",
  "Rangpur",
  "Barishal",
  "Bogura",
  "Savar",
] as const;

const BD_PHONE_REGEX = /^01[3-9]\d{8}$/;
const MAX_ORDER_ITEMS = 25;

interface OrderLineDraft {
  rowId: string;
  productId: string;
  qty: string;
}

function generateIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      ""
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  const randomPart = Math.random().toString(16).slice(2, 10);
  return `os-${Date.now().toString(16)}-${randomPart}`;
}

function normalizeBdPhonePreview(raw: string): {
  canonical: string | null;
  isValid: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { canonical: null, isValid: false };
  }

  // 1. Transliterate Bengali digits [০-৯] -> ASCII 0-9
  const ascii = trimmed.replace(/[০-৯]/g, (digit) =>
    String(digit.charCodeAt(0) - 0x09e6)
  );
  // 2. Strip separators only (preserve '+' so invalid embedded '+' fails)
  let normalized = ascii.replace(/[\s\-().]+/g, "");
  // 3. Strip leading BD country code prefixes (+88, 0088, 88) only before 01
  normalized = normalized.replace(/^(?:\+88|0088|88)(?=01)/, "");

  // 4. Validate canonical 11-digit BD mobile format
  if (BD_PHONE_REGEX.test(normalized)) {
    return { canonical: normalized, isValid: true };
  }

  return { canonical: null, isValid: false };
}

function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString("en-US", {
    maximumFractionDigits: 2,
  })}`;
}

export interface CreateOrderModalProps {
  isOpen: boolean;
  sessionKey?: number;
  onClose: () => void;
  onCreated: (result: CreateOrderResponse) => void;
}

interface CreateOrderDialogProps {
  onClose: () => void;
  onCreated: (result: CreateOrderResponse) => void;
}

function CreateOrderDialog({ onClose, onCreated }: CreateOrderDialogProps) {
  // Stable per-attempt idempotency key (preserved across validation/network retries)
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateIdempotencyKey()
  );
  const [showFullKey, setShowFullKey] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);

  // Customer fields
  const [customerName, setCustomerName] = useState<string>("");
  const [customerPhone, setCustomerPhone] = useState<string>("");
  const [customerDistrict, setCustomerDistrict] = useState<string>("Dhaka");
  const [customerAddress, setCustomerAddress] = useState<string>("");

  // Active catalog + line item drafts
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loadingProducts, setLoadingProducts] = useState<boolean>(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [lineItems, setLineItems] = useState<OrderLineDraft[]>([
    { rowId: "line-1", productId: "", qty: "1" },
  ]);

  // Submission state
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isIdempotencyMismatch, setIsIdempotencyMismatch] =
    useState<boolean>(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const nextRowCounterRef = useRef<number>(2);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const productsAbortRef = useRef<AbortController | null>(null);

  useModalAccessibility({
    containerRef: dialogRef,
    onClose,
    disableClose: submitting,
  });

  const loadActiveProducts = useCallback(async () => {
    productsAbortRef.current?.abort();
    const controller = new AbortController();
    productsAbortRef.current = controller;

    setLoadingProducts(true);
    setProductsError(null);

    try {
      const response = await fetchProducts(
        { status: "active", sort: "sku_asc" },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) {
        return;
      }
      setProducts(response.products);
      if (response.products.length > 0) {
        setLineItems((prev) =>
          prev.map((row, idx) =>
            idx === 0 && !row.productId
              ? { ...row, productId: response.products[0].id }
              : row
          )
        );
      }
    } catch (err) {
      if (isAbortError(err)) {
        return;
      }
      setProductsError(
        err instanceof Error
          ? err.message
          : "Unable to load active SKU catalog."
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoadingProducts(false);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadActiveProducts();
      }
    });

    return () => {
      cancelled = true;
      productsAbortRef.current?.abort();
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, [loadActiveProducts]);

  const productById = useMemo(() => {
    const map = new Map<string, ProductDTO>();
    for (const item of products) {
      map.set(item.id, item);
    }
    return map;
  }, [products]);

  const selectedProductIds = useMemo(() => {
    const set = new Set<string>();
    for (const row of lineItems) {
      if (row.productId) {
        set.add(row.productId);
      }
    }
    return set;
  }, [lineItems]);

  const phonePreview = useMemo(
    () => normalizeBdPhonePreview(customerPhone),
    [customerPhone]
  );

  const computedTotals = useMemo(() => {
    let totalBdt = 0;
    let totalUnits = 0;

    for (const row of lineItems) {
      const product = productById.get(row.productId);
      const parsedQty = Number(row.qty);
      if (
        product &&
        Number.isInteger(parsedQty) &&
        parsedQty > 0 &&
        parsedQty <= 10000
      ) {
        totalBdt += product.priceBdt * parsedQty;
        totalUnits += parsedQty;
      }
    }

    return { totalBdt, totalUnits };
  }, [lineItems, productById]);

  const canAddMoreLines =
    products.length > 0 &&
    lineItems.length < Math.min(products.length, MAX_ORDER_ITEMS);

  function handleRegenerateIdempotencyKey() {
    setIdempotencyKey(generateIdempotencyKey());
    setIsIdempotencyMismatch(false);
    setErrorCode(null);
    setErrorMessage(null);
    setCopiedKey(false);
  }

  function handleAddLineItem() {
    const nextUnselected = products.find((p) => !selectedProductIds.has(p.id));
    const rowId = `line-${nextRowCounterRef.current++}`;
    setLineItems((prev) => [
      ...prev,
      {
        rowId,
        productId: nextUnselected?.id ?? "",
        qty: "1",
      },
    ]);
  }

  function handleUpdateLine(
    rowId: string,
    patch: Partial<Pick<OrderLineDraft, "productId" | "qty">>
  ) {
    setLineItems((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row))
    );
  }

  function handleRemoveLine(rowId: string) {
    setLineItems((prev) => {
      if (prev.length <= 1) {
        return prev;
      }
      return prev.filter((row) => row.rowId !== rowId);
    });
  }

  async function handleCopyIdempotencyKey() {
    try {
      await navigator.clipboard.writeText(idempotencyKey);
      setCopiedKey(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedKey(false);
      }, 1800);
    } catch {
      // Clipboard unavailable in restricted browser context; reveal full key instead.
      setShowFullKey(true);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorCode(null);
    setErrorMessage(null);
    setIsIdempotencyMismatch(false);

    const trimmedName = customerName.trim();
    const trimmedPhone = customerPhone.trim();
    const trimmedDistrict = customerDistrict.trim();
    const trimmedAddress = customerAddress.trim();

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setErrorMessage("Customer name must be between 2 and 100 characters.");
      return;
    }

    if (!trimmedPhone) {
      setErrorMessage("Enter a Bangladeshi mobile number (e.g. 01711-000000).");
      return;
    }

    if (trimmedDistrict.length < 2 || trimmedDistrict.length > 60) {
      setErrorMessage("District must be between 2 and 60 characters.");
      return;
    }

    if (trimmedAddress.length < 5 || trimmedAddress.length > 300) {
      setErrorMessage(
        "Full delivery address must be between 5 and 300 characters."
      );
      return;
    }

    const validatedItems: Array<{ productId: string; qty: number }> = [];
    const seenProducts = new Set<string>();

    for (const row of lineItems) {
      if (!row.productId) {
        setErrorMessage("Select an active SKU for every line item.");
        return;
      }
      if (seenProducts.has(row.productId)) {
        setErrorMessage(
          "Duplicate SKU detected across line items. Combine quantities into a single row."
        );
        return;
      }
      seenProducts.add(row.productId);

      const parsedQty = Number(row.qty);
      if (
        row.qty.trim() === "" ||
        !Number.isInteger(parsedQty) ||
        parsedQty < 1 ||
        parsedQty > 10000
      ) {
        setErrorMessage(
          "Each line item quantity must be a whole number between 1 and 10,000."
        );
        return;
      }

      validatedItems.push({
        productId: row.productId,
        qty: parsedQty,
      });
    }

    if (validatedItems.length === 0 || validatedItems.length > MAX_ORDER_ITEMS) {
      setErrorMessage(
        `Orders must include between 1 and ${MAX_ORDER_ITEMS} SKU line items.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await createOrder(
        {
          customer: {
            name: trimmedName,
            phone: trimmedPhone,
            district: trimmedDistrict,
            address: trimmedAddress,
          },
          items: validatedItems,
          source: "MANUAL",
        },
        idempotencyKey
      );
      onCreated(result);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorCode(
          err.status > 0 ? `HTTP ${err.status} // ${err.code}` : err.code
        );
        setErrorMessage(err.message);
        setIsIdempotencyMismatch(err.code === "IDEMPOTENCY_KEY_MISMATCH");
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to create order."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <motion.div
      variants={MODAL_OVERLAY_VARIANTS}
      initial="hidden"
      animate="visible"
      exit="exit"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/80 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-order-modal-title"
        variants={MODAL_CARD_VARIANTS}
        initial="hidden"
        animate="visible"
        exit="exit"
        className="w-full max-w-2xl rounded-xl border border-[#262626] bg-[#111111] shadow-2xl overflow-hidden my-auto focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-dashed border-[#262626] px-6 py-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <ClipboardPlus className="h-4 w-4 text-[#FFD600] shrink-0 mt-1" />
            <div className="min-w-0">
              <p className="micro-label font-mono text-[#FFD600]">
                ORDERS // ATOMIC STOCK LOCK
              </p>
              <h2
                id="create-order-modal-title"
                className="text-lg font-semibold tracking-[-0.02em] text-[#FAFAFA]"
              >
                Create Idempotent COD Order
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close create order modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#262626] bg-[#181818] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Idempotency Key Telemetry Bar */}
        <div className="border-b border-[#262626] bg-[#181818] px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound className="h-3.5 w-3.5 text-[#FFD600] shrink-0" />
            <span className="tabular-telemetry text-[11px] text-[#FAFAFA] break-all">
              <span className="text-[#A3A3A3]">IDEMPOTENCY: </span>
              <span className="text-[#FFD600]">
                {showFullKey
                  ? idempotencyKey
                  : `${idempotencyKey.slice(0, 8)}…${idempotencyKey.slice(-4)}`}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.1em] text-[#666666] mr-1">
              LOCKED ACROSS RETRIES
            </span>
            <button
              type="button"
              onClick={() => setShowFullKey((prev) => !prev)}
              aria-label={
                showFullKey
                  ? "Hide full idempotency key"
                  : "View full idempotency key"
              }
              title={showFullKey ? "Collapse UUID" : "Inspect full UUID"}
              className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#111111] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA] cursor-pointer"
            >
              {showFullKey ? (
                <>
                  <EyeOff className="h-3 w-3" />
                  Hide
                </>
              ) : (
                <>
                  <Eye className="h-3 w-3" />
                  View
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                void handleCopyIdempotencyKey();
              }}
              aria-label="Copy idempotency key"
              title="Copy idempotency key"
              className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#111111] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[#A3A3A3] transition-colors hover:border-[#FFD600] hover:text-[#FFD600] cursor-pointer"
            >
              {copiedKey ? (
                <>
                  <Check className="h-3 w-3 text-[#FFD600]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Customer Details Section */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <p className="micro-label font-mono text-[#A3A3A3]">
                01 // CUSTOMER &amp; DELIVERY TELEMETRY
              </p>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                BD COD FORMAT
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block space-y-1.5">
                <span className="micro-label font-mono text-[#A3A3A3]">
                  Customer Name *
                </span>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Rafiqul Islam"
                  maxLength={100}
                  required
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                />
              </label>

              <div className="space-y-1.5">
                <label className="block space-y-1.5">
                  <span className="micro-label font-mono text-[#A3A3A3]">
                    Bangladeshi Mobile *
                  </span>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="01711-000000 or +8801711000000"
                    maxLength={25}
                    required
                    disabled={submitting}
                    className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 tabular-telemetry text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                  />
                </label>

                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em]">
                  {phonePreview.isValid && phonePreview.canonical ? (
                    <span className="tabular-telemetry text-[#FFD600]">
                      CANONICAL // {phonePreview.canonical}
                    </span>
                  ) : (
                    <span className="text-[#666666]">
                      {customerPhone.trim().length > 0
                        ? "AWAITING VALID 11-DIGIT BD MOBILE"
                        : "EXPECTED: 01[3-9]XXXXXXXX"}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="block space-y-1.5 sm:col-span-1">
                <span className="micro-label font-mono text-[#A3A3A3]">
                  District *
                </span>
                <input
                  type="text"
                  list="ordershield-bd-districts"
                  value={customerDistrict}
                  onChange={(e) => setCustomerDistrict(e.target.value)}
                  placeholder="e.g. Dhaka"
                  maxLength={60}
                  required
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                />
                <datalist id="ordershield-bd-districts">
                  {BD_DISTRICTS.map((district) => (
                    <option key={district} value={district} />
                  ))}
                </datalist>
              </label>

              <label className="block space-y-1.5 sm:col-span-2">
                <span className="micro-label font-mono text-[#A3A3A3]">
                  Full Delivery Address *
                </span>
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="House 14, Road 7, Dhanmondi, Dhaka 1209"
                  maxLength={300}
                  required
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                />
              </label>
            </div>
          </div>

          {/* Line Items Section */}
          <div className="space-y-3.5 border-t border-dashed border-[#262626] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="micro-label font-mono text-[#A3A3A3]">
                02 // SKU LINE ITEMS (ATOMIC LOCK)
              </p>

              <button
                type="button"
                disabled={submitting || loadingProducts || !canAddMoreLines}
                onClick={handleAddLineItem}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#262626] bg-[#181818] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#FAFAFA] transition-colors hover:border-[#FFD600] hover:text-[#FFD600] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Add Line Item
              </button>
            </div>

            {loadingProducts ? (
              <div className="rounded-lg border border-[#262626] bg-[#181818] p-4 flex items-center gap-2.5 font-mono text-xs text-[#A3A3A3]">
                <Loader2 className="h-4 w-4 animate-spin text-[#FFD600]" />
                LOADING ACTIVE TENANT SKUS...
              </div>
            ) : productsError ? (
              <div
                role="alert"
                className="rounded-lg border border-[#FFD600] bg-[#FFD600]/14 p-3.5 flex items-center justify-between gap-3 text-xs text-[#FAFAFA]"
              >
                <span className="min-w-0">{productsError}</span>
                <button
                  type="button"
                  onClick={() => {
                    void loadActiveProducts();
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFD600] px-3 py-1 font-mono text-[10px] font-bold uppercase text-[#000000] cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              </div>
            ) : products.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#262626] bg-[#181818] p-4 text-xs font-mono text-[#A3A3A3]">
                No active SKUs available in this shop. Add and stock an active
                product in Inventory before creating an order.
              </div>
            ) : (
              <div className="space-y-2.5">
                {lineItems.map((row, index) => {
                  const selectedProduct = productById.get(row.productId);
                  const parsedQty = Number(row.qty);
                  const validQty =
                    Number.isInteger(parsedQty) && parsedQty >= 1;
                  const lineSubtotal =
                    selectedProduct && validQty
                      ? selectedProduct.priceBdt * parsedQty
                      : 0;
                  const exceedsAvail =
                    Boolean(selectedProduct) &&
                    validQty &&
                    parsedQty > (selectedProduct?.availableStock ?? 0);

                  return (
                    <div
                      key={row.rowId}
                      className="rounded-lg border border-[#262626] bg-[#181818] p-3 space-y-2"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <label className="block space-y-1 sm:col-span-8 min-w-0">
                          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                            SKU #{index + 1}
                          </span>
                          <select
                            value={row.productId}
                            onChange={(e) =>
                              handleUpdateLine(row.rowId, {
                                productId: e.target.value,
                              })
                            }
                            required
                            disabled={submitting}
                            aria-label={`Select SKU for line item ${index + 1}`}
                            className="w-full rounded-lg border border-[#262626] bg-[#111111] px-2.5 py-2 font-mono text-xs text-[#FAFAFA] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50 cursor-pointer"
                          >
                            <option
                              value=""
                              className="bg-[#111111] text-[#666666]"
                            >
                              Select active SKU...
                            </option>
                            {products.map((product) => {
                              const pickedElsewhere =
                                selectedProductIds.has(product.id) &&
                                row.productId !== product.id;
                              return (
                                <option
                                  key={product.id}
                                  value={product.id}
                                  disabled={pickedElsewhere}
                                  className="bg-[#111111] text-[#FAFAFA]"
                                >
                                  {`${product.sku} · ${product.name} · ${formatBdt(product.priceBdt)} · AVAIL ${String(product.availableStock).padStart(2, "0")}`}
                                </option>
                              );
                            })}
                          </select>
                        </label>

                        <label className="block space-y-1 sm:col-span-3">
                          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                            Qty (1–10000)
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={10000}
                            step={1}
                            value={row.qty}
                            onChange={(e) =>
                              handleUpdateLine(row.rowId, {
                                qty: e.target.value,
                              })
                            }
                            required
                            disabled={submitting}
                            aria-label={`Quantity for line item ${index + 1}`}
                            className="w-full rounded-lg border border-[#262626] bg-[#111111] px-2.5 py-2 tabular-telemetry text-xs text-[#FAFAFA] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                          />
                        </label>

                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            disabled={submitting || lineItems.length <= 1}
                            onClick={() => handleRemoveLine(row.rowId)}
                            aria-label={`Remove line item ${index + 1}`}
                            title="Remove line item"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#262626] bg-[#111111] text-[#A3A3A3] transition-colors hover:border-[#FFD600] hover:text-[#FFD600] disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {selectedProduct && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#262626] pt-2 font-mono text-[11px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[#A3A3A3]">
                              AVAIL{" "}
                              <span className="tabular-telemetry text-[#FAFAFA]">
                                {selectedProduct.availableStock}
                              </span>{" "}
                              / RES{" "}
                              <span className="tabular-telemetry text-[#FFD600]">
                                {selectedProduct.reservedStock}
                              </span>
                            </span>
                            {exceedsAvail && (
                              <span className="rounded-full border border-[#FFD600] bg-[#FFD600]/14 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#FFD600]">
                                EXCEEDS AVAIL ({selectedProduct.availableStock})
                              </span>
                            )}
                          </div>
                          <span className="tabular-telemetry font-semibold text-[#FAFAFA]">
                            LINE: {formatBdt(lineSubtotal)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Live Computed COD Total */}
            <div className="rounded-lg border border-[#262626] bg-[#181818] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="micro-label font-mono text-[#A3A3A3]">
                  TOTAL COD (BDT ৳)
                </p>
                <p className="font-mono text-[11px] text-[#666666]">
                  {computedTotals.totalUnits}{" "}
                  {computedTotals.totalUnits === 1 ? "UNIT" : "UNITS"} TO LOCK
                  ATOMICALLY
                </p>
              </div>
              <p className="tabular-telemetry text-2xl font-semibold text-[#FFD600]">
                {formatBdt(computedTotals.totalBdt)}
              </p>
            </div>
          </div>

          {/* Error Alert */}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-[#FFD600] bg-[#FFD600]/14 px-3.5 py-3 flex items-start justify-between gap-3 text-xs text-[#FAFAFA]"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 text-[#FFD600] shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  {errorCode && (
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#FFD600]">
                      {errorCode}
                    </p>
                  )}
                  <p className="leading-relaxed break-words">{errorMessage}</p>
                </div>
              </div>

              {isIdempotencyMismatch && (
                <button
                  type="button"
                  onClick={handleRegenerateIdempotencyKey}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FFD600] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#000000] transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Generate New Key
                </button>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-dashed border-[#262626] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-full border border-[#262626] bg-[#181818] px-4 py-2 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#404040] disabled:opacity-40 cursor-pointer"
            >
              Cancel
            </button>
            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              disabled={submitting || loadingProducts || products.length === 0}
              className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Lock Stock &amp; Create Order
            </motion.button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

export function CreateOrderModal({
  isOpen,
  sessionKey = 0,
  onClose,
  onCreated,
}: CreateOrderModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <CreateOrderDialog
          key={`create-order-${sessionKey}`}
          onClose={onClose}
          onCreated={onCreated}
        />
      )}
    </AnimatePresence>
  );
}
