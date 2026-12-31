"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { useModalAccessibility } from "@/hooks/useModalAccessibility";
import { ApiError, adjustProductStock } from "@/lib/api";
import {
  MODAL_CARD_VARIANTS,
  MODAL_OVERLAY_VARIANTS,
  NAV_PILL_SPRING,
} from "@/lib/motion";
import type {
  ProductDTO,
  StockAdjustmentAction,
  StockAdjustmentResponse,
} from "@/types/inventory";

interface ActionDescriptor {
  action: StockAdjustmentAction;
  label: string;
  formula: string;
  description: string;
}

const STOCK_ACTIONS: readonly ActionDescriptor[] = [
  {
    action: "RESTOCK",
    label: "RESTOCK",
    formula: "+AVAIL",
    description: "Atomically increment available units from new incoming stock.",
  },
  {
    action: "DEDUCT",
    label: "DEDUCT",
    formula: "-AVAIL",
    description: "Atomically deduct damaged or removed available stock ($gte guarded).",
  },
  {
    action: "LOCK",
    label: "LOCK",
    formula: "AVAIL → RES",
    description: "Reserve active available units into locked stock without overselling.",
  },
  {
    action: "RELEASE",
    label: "RELEASE",
    formula: "RES → AVAIL",
    description: "Return locked units back to sellable available inventory.",
  },
  {
    action: "COMMIT",
    label: "COMMIT",
    formula: "-RES",
    description: "Permanently finalize reserved units upon order delivery.",
  },
] as const;

const QUANTITY_PRESETS = [1, 5, 10] as const;

function formatUnits(value: number): string {
  if (value < 0) {
    return `-${String(Math.abs(value)).padStart(2, "0")}`;
  }
  return String(value).padStart(2, "0");
}

function computeProjection(
  product: ProductDTO,
  action: StockAdjustmentAction,
  quantity: number
): {
  nextAvailable: number;
  nextReserved: number;
  guardWarning: string | null;
} {
  const safeQty = Number.isInteger(quantity) && quantity > 0 ? quantity : 0;

  let nextAvailable = product.availableStock;
  let nextReserved = product.reservedStock;
  let guardWarning: string | null = null;

  switch (action) {
    case "RESTOCK":
      nextAvailable += safeQty;
      break;
    case "DEDUCT":
      nextAvailable -= safeQty;
      if (nextAvailable < 0) {
        guardWarning = `Exceeds available stock (${product.availableStock}). Server will reject with 409 INSUFFICIENT_STOCK.`;
      }
      break;
    case "LOCK":
      nextAvailable -= safeQty;
      nextReserved += safeQty;
      if (!product.isActive) {
        guardWarning =
          "SKU is currently inactive. Server will reject LOCK with 409 PRODUCT_INACTIVE.";
      } else if (nextAvailable < 0) {
        guardWarning = `Exceeds available stock (${product.availableStock}). Server will reject with 409 INSUFFICIENT_STOCK.`;
      }
      break;
    case "RELEASE":
      nextAvailable += safeQty;
      nextReserved -= safeQty;
      if (nextReserved < 0) {
        guardWarning = `Exceeds reserved stock (${product.reservedStock}). Server will reject with 409 INSUFFICIENT_RESERVED_STOCK.`;
      }
      break;
    case "COMMIT":
      nextReserved -= safeQty;
      if (nextReserved < 0) {
        guardWarning = `Exceeds reserved stock (${product.reservedStock}). Server will reject with 409 INSUFFICIENT_RESERVED_STOCK.`;
      }
      break;
  }

  return { nextAvailable, nextReserved, guardWarning };
}

export interface StockAdjustModalProps {
  product: ProductDTO | null;
  sessionKey?: number;
  onClose: () => void;
  onAdjusted: (response: StockAdjustmentResponse) => void;
}

interface StockAdjustDialogProps {
  product: ProductDTO;
  onClose: () => void;
  onAdjusted: (response: StockAdjustmentResponse) => void;
}

function StockAdjustDialog({
  product,
  onClose,
  onAdjusted,
}: StockAdjustDialogProps) {
  const [action, setAction] = useState<StockAdjustmentAction>("RESTOCK");
  const [quantityInput, setQuantityInput] = useState<string>("1");
  const [reason, setReason] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<{
    status: number;
    code: string;
    message: string;
  } | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);

  useModalAccessibility({
    containerRef: dialogRef,
    onClose,
    disableClose: submitting,
  });

  const parsedQty = Number(quantityInput);
  const isValidQty =
    quantityInput.trim() !== "" &&
    Number.isInteger(parsedQty) &&
    parsedQty >= 1 &&
    parsedQty <= 100_000;

  const activeDescriptor = useMemo(
    () => STOCK_ACTIONS.find((item) => item.action === action) ?? STOCK_ACTIONS[0],
    [action]
  );

  const projection = useMemo(
    () => computeProjection(product, action, isValidQty ? parsedQty : 0),
    [product, action, isValidQty, parsedQty]
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);

    if (!isValidQty) {
      setServerError({
        status: 400,
        code: "INVALID_QUANTITY",
        message: "Quantity must be a whole number between 1 and 100,000.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const trimmedReason = reason.trim();
      const response = await adjustProductStock(product.id, {
        action,
        quantity: parsedQty,
        ...(trimmedReason.length > 0 ? { reason: trimmedReason } : {}),
      });
      onAdjusted(response);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError({
          status: err.status,
          code: err.code,
          message: err.message,
        });
      } else {
        setServerError({
          status: 0,
          code: "ADJUSTMENT_FAILED",
          message:
            err instanceof Error ? err.message : "Unable to adjust stock.",
        });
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
        aria-labelledby="stock-adjust-modal-title"
        variants={MODAL_CARD_VARIANTS}
        initial="hidden"
        animate="visible"
        exit="exit"
        className="w-full max-w-xl rounded-xl border border-[#262626] bg-[#111111] shadow-2xl overflow-hidden my-auto focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-dashed border-[#262626] px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="h-4 w-4 text-[#FFD600] shrink-0" />
            <div className="min-w-0">
              <p className="micro-label font-mono text-[#FFD600]">
                ATOMIC STOCK CONTROL // $gte + $inc
              </p>
              <h2
                id="stock-adjust-modal-title"
                className="text-lg font-semibold tracking-[-0.02em] text-[#FAFAFA] truncate"
              >
                {product.sku} · {product.name}
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#262626] bg-[#181818] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Current Tabular Stock Readout */}
          <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-[#262626] bg-[#181818] p-3.5">
            <div className="space-y-0.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                CURRENT AVAIL
              </span>
              <p className="tabular-telemetry text-xl font-semibold text-[#FAFAFA]">
                {formatUnits(product.availableStock)}
              </p>
            </div>
            <div className="space-y-0.5 border-l border-dashed border-[#262626] pl-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                CURRENT RES
              </span>
              <p className="tabular-telemetry text-xl font-semibold text-[#FFD600]">
                {formatUnits(product.reservedStock)}
              </p>
            </div>
            <div className="space-y-0.5 border-l border-dashed border-[#262626] pl-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                LOW THRESHOLD
              </span>
              <p className="tabular-telemetry text-xl font-semibold text-[#A3A3A3]">
                {formatUnits(product.lowStockThreshold)}
              </p>
            </div>
          </div>

          {/* Sliding Mode Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                OPERATION MODE
              </span>
              <span className="font-mono text-[11px] text-[#FFD600]">
                {activeDescriptor.formula}
              </span>
            </div>

            <div className="overflow-x-auto pb-0.5">
              <div
                role="radiogroup"
                aria-label="Stock adjustment mode"
                className="flex min-w-max sm:min-w-0 sm:grid sm:grid-cols-5 gap-1 rounded-full border border-[#262626] bg-[#181818] p-1"
              >
                {STOCK_ACTIONS.map((item) => {
                  const selected = action === item.action;
                  return (
                    <button
                      key={item.action}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={submitting}
                      onClick={() => {
                        setAction(item.action);
                        setServerError(null);
                      }}
                      className={`relative shrink-0 rounded-full px-3 sm:px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] transition-colors cursor-pointer disabled:opacity-50 ${
                        selected
                          ? "font-bold text-[#000000]"
                          : "font-medium text-[#A3A3A3] hover:text-[#FAFAFA]"
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="stock-action-pill"
                          transition={NAV_PILL_SPRING}
                          className="absolute inset-0 rounded-full bg-[#FFD600]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10 whitespace-nowrap">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-xs text-[#A3A3A3]">
              {activeDescriptor.description}
            </p>
          </div>

          {/* Quantity Input + Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <label className="block space-y-1.5">
              <span className="micro-label font-mono text-[#A3A3A3]">
                Quantity (Units) *
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={100000}
                step="1"
                value={quantityInput}
                onChange={(e) => {
                  setQuantityInput(e.target.value);
                  setServerError(null);
                }}
                required
                disabled={submitting}
                className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 tabular-telemetry text-base font-semibold text-[#FAFAFA] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
              />
            </label>

            <div className="space-y-1.5">
              <span className="micro-label font-mono text-[#A3A3A3] block">
                Quick Presets
              </span>
              <div className="grid grid-cols-3 gap-2">
                {QUANTITY_PRESETS.map((preset) => {
                  const isActivePreset = isValidQty && parsedQty === preset;
                  return (
                    <motion.button
                      key={preset}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      disabled={submitting}
                      onClick={() => {
                        setQuantityInput(String(preset));
                        setServerError(null);
                      }}
                      className={`rounded-full border py-2 font-mono text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                        isActivePreset
                          ? "border-[#FFD600] bg-[#FFD600]/14 text-[#FFD600]"
                          : "border-[#262626] bg-[#181818] text-[#FAFAFA] hover:border-[#404040]"
                      }`}
                    >
                      +{preset}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Optional Audit Note */}
          <label className="block space-y-1.5">
            <span className="micro-label font-mono text-[#A3A3A3]">
              Operation Note (Optional)
            </span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Dhaka restock batch or manual audit"
              maxLength={160}
              disabled={submitting}
              className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 text-xs text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
            />
          </label>

          {/* Live Projected Post-Operation Preview */}
          <div
            className={`rounded-lg border p-4 space-y-2.5 ${
              projection.guardWarning
                ? "border-[#FFD600] bg-[#FFD600]/10"
                : "border-dashed border-[#262626] bg-[#181818]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                PROJECTED POST-OPERATION STATE
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#FFD600]">
                {action} {isValidQty ? `× ${parsedQty}` : "—"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-telemetry text-sm">
              <div className="flex items-center justify-between rounded-md border border-[#262626] bg-[#111111] px-3 py-2">
                <span className="text-xs text-[#666666]">AVAIL</span>
                <span className="inline-flex items-center gap-2 font-semibold">
                  <span className="text-[#A3A3A3]">
                    {formatUnits(product.availableStock)}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#FFD600]" />
                  <span
                    className={
                      projection.nextAvailable < 0
                        ? "text-[#FFD600]"
                        : "text-[#FAFAFA]"
                    }
                  >
                    {formatUnits(projection.nextAvailable)}
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between rounded-md border border-[#262626] bg-[#111111] px-3 py-2">
                <span className="text-xs text-[#666666]">RES</span>
                <span className="inline-flex items-center gap-2 font-semibold">
                  <span className="text-[#A3A3A3]">
                    {formatUnits(product.reservedStock)}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#FFD600]" />
                  <span className="text-[#FFD600]">
                    {formatUnits(projection.nextReserved)}
                  </span>
                </span>
              </div>
            </div>

            {projection.guardWarning && (
              <p className="flex items-start gap-2 text-xs text-[#FAFAFA] pt-1">
                <AlertTriangle className="h-3.5 w-3.5 text-[#FFD600] shrink-0 mt-0.5" />
                <span>{projection.guardWarning}</span>
              </p>
            )}
          </div>

          {/* Server Error Feedback */}
          {serverError && (
            <div
              role="alert"
              className="rounded-lg border border-[#FFD600] bg-[#FFD600]/14 px-3.5 py-3 flex items-start gap-2.5 text-xs text-[#FAFAFA]"
            >
              <AlertTriangle className="h-4 w-4 text-[#FFD600] shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#FFD600]">
                  {serverError.status ? `HTTP ${serverError.status} // ` : ""}
                  {serverError.code}
                </p>
                <p className="leading-relaxed">{serverError.message}</p>
              </div>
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
              disabled={submitting || !isValidQty}
              className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Execute {action}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

export function StockAdjustModal({
  product,
  sessionKey = 0,
  onClose,
  onAdjusted,
}: StockAdjustModalProps) {
  return (
    <AnimatePresence>
      {product && (
        <StockAdjustDialog
          key={`adjust-${product.id}-${product.updatedAt}-${sessionKey}`}
          product={product}
          onClose={onClose}
          onAdjusted={onAdjusted}
        />
      )}
    </AnimatePresence>
  );
}
