"use client";

import { useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Loader2, PackagePlus, Pencil, X } from "lucide-react";

import { useModalAccessibility } from "@/hooks/useModalAccessibility";
import { ApiError, createProduct, updateProduct } from "@/lib/api";
import { MODAL_CARD_VARIANTS, MODAL_OVERLAY_VARIANTS } from "@/lib/motion";
import type { ProductDTO } from "@/types/inventory";

const SKU_REGEX = /^[A-Z0-9][A-Z0-9._-]{1,39}$/;

export interface ProductFormModalProps {
  isOpen: boolean;
  product: ProductDTO | null;
  sessionKey?: number;
  defaultLowStockThreshold?: number;
  onClose: () => void;
  onSaved: (product: ProductDTO, mode: "create" | "edit") => void;
}

interface ProductFormDialogProps {
  product: ProductDTO | null;
  defaultLowStockThreshold: number;
  onClose: () => void;
  onSaved: (product: ProductDTO, mode: "create" | "edit") => void;
}

function ProductFormDialog({
  product,
  defaultLowStockThreshold,
  onClose,
  onSaved,
}: ProductFormDialogProps) {
  const isEdit = product !== null;

  const [sku, setSku] = useState<string>(product?.sku ?? "");
  const [name, setName] = useState<string>(product?.name ?? "");
  const [variant, setVariant] = useState<string>(product?.variant ?? "");
  const [priceBdt, setPriceBdt] = useState<string>(
    product ? String(product.priceBdt) : ""
  );
  const [lowStockThreshold, setLowStockThreshold] = useState<string>(
    String(product?.lowStockThreshold ?? defaultLowStockThreshold)
  );
  const [initialStock, setInitialStock] = useState<string>("0");
  const [isActive, setIsActive] = useState<boolean>(product?.isActive ?? true);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);

  useModalAccessibility({
    containerRef: dialogRef,
    onClose,
    disableClose: submitting,
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setErrorCode(null);

    const normalizedSku = sku.trim().toUpperCase();
    const trimmedName = name.trim();
    const trimmedVariant = variant.trim();
    const parsedPrice = Number(priceBdt);
    const parsedThreshold = Number(lowStockThreshold);

    if (!SKU_REGEX.test(normalizedSku)) {
      setErrorMessage(
        "SKU must be 2–40 characters, start with A-Z or 0-9, and only contain letters, numbers, '.', '_', or '-'."
      );
      return;
    }

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setErrorMessage("Product name must be between 2 and 120 characters.");
      return;
    }

    if (trimmedVariant.length > 80) {
      setErrorMessage("Variant cannot exceed 80 characters.");
      return;
    }

    if (
      priceBdt.trim() === "" ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0 ||
      parsedPrice > 10_000_000
    ) {
      setErrorMessage("Enter a valid BDT price between ৳0 and ৳10,000,000.");
      return;
    }

    if (
      lowStockThreshold.trim() === "" ||
      !Number.isInteger(parsedThreshold) ||
      parsedThreshold < 0 ||
      parsedThreshold > 100_000
    ) {
      setErrorMessage("Low stock threshold must be a whole number (0 or more).");
      return;
    }

    if (!isEdit) {
      const parsedInitialStock = Number(initialStock);
      if (
        initialStock.trim() === "" ||
        !Number.isInteger(parsedInitialStock) ||
        parsedInitialStock < 0 ||
        parsedInitialStock > 1_000_000
      ) {
        setErrorMessage("Initial stock must be a whole number (0 or more).");
        return;
      }

      setSubmitting(true);
      try {
        const created = await createProduct({
          sku: normalizedSku,
          name: trimmedName,
          variant: trimmedVariant,
          priceBdt: parsedPrice,
          availableStock: parsedInitialStock,
          lowStockThreshold: parsedThreshold,
        });
        onSaved(created, "create");
      } catch (err) {
        if (err instanceof ApiError) {
          setErrorCode(err.code);
          setErrorMessage(err.message);
        } else {
          setErrorMessage(
            err instanceof Error ? err.message : "Failed to create SKU."
          );
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const updated = await updateProduct(product.id, {
        sku: normalizedSku,
        name: trimmedName,
        variant: trimmedVariant,
        priceBdt: parsedPrice,
        lowStockThreshold: parsedThreshold,
        isActive,
      });
      onSaved(updated, "edit");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorCode(err.code);
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to update SKU."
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
        aria-labelledby="product-modal-title"
        variants={MODAL_CARD_VARIANTS}
        initial="hidden"
        animate="visible"
        exit="exit"
        className="w-full max-w-lg rounded-xl border border-[#262626] bg-[#111111] shadow-2xl overflow-hidden my-auto focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-dashed border-[#262626] px-6 py-4">
          <div className="flex items-center gap-2.5">
            {isEdit ? (
              <Pencil className="h-4 w-4 text-[#FFD600]" />
            ) : (
              <PackagePlus className="h-4 w-4 text-[#FFD600]" />
            )}
            <div>
              <p className="micro-label font-mono text-[#FFD600]">
                {isEdit ? "SKU METADATA // EDIT" : "CATALOG // NEW SKU"}
              </p>
              <h2
                id="product-modal-title"
                className="text-lg font-semibold tracking-[-0.02em] text-[#FAFAFA]"
              >
                {isEdit ? `Edit ${product.sku}` : "Register New SKU"}
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#262626] bg-[#181818] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="micro-label font-mono text-[#A3A3A3]">
                SKU Code *
              </span>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="e.g. PNJ-BLK-XL"
                maxLength={40}
                required
                disabled={submitting}
                className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 font-mono text-sm uppercase text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="micro-label font-mono text-[#A3A3A3]">
                Price (BDT ৳) *
              </span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-[#FFD600]">
                  ৳
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={10000000}
                  step="0.01"
                  value={priceBdt}
                  onChange={(e) => setPriceBdt(e.target.value)}
                  placeholder="1450"
                  required
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#262626] bg-[#181818] pl-7 pr-3 py-2 tabular-telemetry text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                />
              </div>
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="micro-label font-mono text-[#A3A3A3]">
              Product Name *
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Premium Cotton Panjabi"
              maxLength={120}
              required
              disabled={submitting}
              className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="micro-label font-mono text-[#A3A3A3]">
              Variant / Size / Color
            </span>
            <input
              type="text"
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
              placeholder="e.g. Jet Black / XL"
              maxLength={80}
              disabled={submitting}
              className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="micro-label font-mono text-[#A3A3A3]">
                Low Stock Threshold *
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                step="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                required
                disabled={submitting}
                className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 tabular-telemetry text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
              />
            </label>

            {!isEdit ? (
              <label className="block space-y-1.5">
                <span className="micro-label font-mono text-[#A3A3A3]">
                  Initial Available Stock
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1000000}
                  step="1"
                  value={initialStock}
                  onChange={(e) => setInitialStock(e.target.value)}
                  required
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3 py-2 tabular-telemetry text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                />
              </label>
            ) : (
              <div className="space-y-1.5">
                <span className="micro-label font-mono text-[#A3A3A3] block">
                  Catalog Status
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  disabled={submitting}
                  onClick={() => setIsActive((prev) => !prev)}
                  className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 font-mono text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                    isActive
                      ? "border-[#FFD600] bg-[#FFD600]/14 text-[#FFD600]"
                      : "border-[#262626] bg-[#181818] text-[#A3A3A3]"
                  }`}
                >
                  <span className="font-semibold uppercase tracking-[0.1em]">
                    {isActive ? "ACTIVE // SELLABLE" : "INACTIVE // PAUSED"}
                  </span>
                  <span
                    className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                      isActive ? "bg-[#FFD600]" : "bg-[#262626]"
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full transition-transform ${
                        isActive
                          ? "translate-x-3 bg-[#000000]"
                          : "translate-x-0 bg-[#A3A3A3]"
                      }`}
                    />
                  </span>
                </button>
              </div>
            )}
          </div>

          {isEdit && (
            <p className="rounded-lg border border-dashed border-[#262626] bg-[#181818] px-3.5 py-2.5 font-mono text-[11px] text-[#A3A3A3]">
              Stock quantities are locked out of metadata edits. Use{" "}
              <span className="text-[#FFD600]">Adjust Stock</span> for atomic
              inventory transitions.
            </p>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-[#FFD600] bg-[#FFD600]/14 px-3.5 py-3 flex items-start gap-2.5 text-xs text-[#FAFAFA]"
            >
              <AlertTriangle className="h-4 w-4 text-[#FFD600] shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                {errorCode && (
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#FFD600]">
                    {errorCode}
                  </p>
                )}
                <p className="leading-relaxed">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Actions */}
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
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isEdit ? "Save Changes" : "Create SKU"}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

export function ProductFormModal({
  isOpen,
  product,
  sessionKey = 0,
  defaultLowStockThreshold = 5,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <ProductFormDialog
          key={
            product
              ? `edit-${product.id}-${product.updatedAt}-${sessionKey}`
              : `create-sku-${sessionKey}`
          }
          product={product}
          defaultLowStockThreshold={defaultLowStockThreshold}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </AnimatePresence>
  );
}
