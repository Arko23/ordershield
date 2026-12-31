"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpDown,
  Boxes,
  CheckCircle2,
  Eye,
  Loader2,
  Lock,
  Package,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { InventoryMeter } from "@/components/inventory/InventoryMeter";
import { ProductFormModal } from "@/components/inventory/ProductFormModal";
import { StockAdjustModal } from "@/components/inventory/StockAdjustModal";
import { useRegisterRefreshHandler } from "@/components/layout/AppShell";
import { useAuth } from "@/context/AuthContext";
import {
  ApiError,
  deleteProduct,
  fetchProducts,
  isAbortError,
} from "@/lib/api";
import {
  NAV_PILL_SPRING,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
  TACTILE_SPRING,
} from "@/lib/motion";
import type {
  InventorySummaryDTO,
  ProductDTO,
  ProductSortOption,
  ProductStatusFilter,
  StockAdjustmentResponse,
} from "@/types/inventory";

const EMPTY_SUMMARY: InventorySummaryDTO = {
  totalSkus: 0,
  activeSkus: 0,
  totalAvailableUnits: 0,
  totalReservedUnits: 0,
  lowStockCount: 0,
  outOfStockCount: 0,
};

const STATUS_FILTERS: readonly {
  value: ProductStatusFilter;
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "low_stock", label: "Low Stock" },
  { value: "out_of_stock", label: "Out of Stock" },
  { value: "inactive", label: "Inactive" },
] as const;

const SORT_OPTIONS: readonly {
  value: ProductSortOption;
  label: string;
}[] = [
  { value: "updated_desc", label: "Recently Updated" },
  { value: "stock_asc", label: "Lowest Stock First" },
  { value: "price_desc", label: "Highest Price (BDT)" },
  { value: "sku_asc", label: "SKU Code (A–Z)" },
] as const;

interface ActionBanner {
  kind: "success" | "notice";
  code?: string;
  message: string;
}

function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString("en-US", {
    maximumFractionDigits: 2,
  })}`;
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function InventoryConsoleContent() {
  const { user, shop } = useAuth();
  const isOwner = user?.role === "OWNER";

  // Catalog data state
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [summary, setSummary] = useState<InventorySummaryDTO>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filter / Search / Sort controls
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<ProductStatusFilter>("all");
  const [sortOption, setSortOption] =
    useState<ProductSortOption>("updated_desc");

  // Modal & Mutation state
  const [modalSession, setModalSession] = useState<number>(0);
  const [formModalOpen, setFormModalOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<ProductDTO | null>(null);
  const [adjustingProduct, setAdjustingProduct] = useState<ProductDTO | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [flashedProductId, setFlashedProductId] = useState<string | null>(null);
  const [banner, setBanner] = useState<ActionBanner | null>(null);

  const requestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce search input by 250ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Clean up flash timer and in-flight abort controller on unmount
  useEffect(() => {
    return () => {
      if (flashTimerRef.current) {
        clearTimeout(flashTimerRef.current);
      }
      abortControllerRef.current?.abort();
    };
  }, []);

  const triggerRowFlash = useCallback((productId: string) => {
    setFlashedProductId(productId);
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = setTimeout(() => {
      setFlashedProductId((current) =>
        current === productId ? null : current
      );
    }, 2200);
  }, []);

  const loadInventory = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadError(null);

    try {
      const response = await fetchProducts(
        {
          search: debouncedSearch || undefined,
          status: statusFilter,
          sort: sortOption,
        },
        { signal: controller.signal }
      );

      if (requestIdRef.current !== requestId) {
        return;
      }

      setProducts(response.products);
      setSummary(response.summary);
    } catch (err) {
      if (isAbortError(err) || requestIdRef.current !== requestId) {
        return;
      }
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load inventory catalog."
      );
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, statusFilter, sortOption]);

  useRegisterRefreshHandler(loadInventory);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadInventory();
      }
    });

    return () => {
      cancelled = true;
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, [loadInventory]);

  function openCreateModal() {
    setEditingProduct(null);
    setModalSession((prev) => prev + 1);
    setFormModalOpen(true);
  }

  function openEditModal(product: ProductDTO) {
    setConfirmDeleteId(null);
    setEditingProduct(product);
    setModalSession((prev) => prev + 1);
    setFormModalOpen(true);
  }

  function openAdjustModal(product: ProductDTO) {
    setConfirmDeleteId(null);
    setModalSession((prev) => prev + 1);
    setAdjustingProduct(product);
  }

  function handleProductSaved(saved: ProductDTO, mode: "create" | "edit") {
    setFormModalOpen(false);
    setEditingProduct(null);
    triggerRowFlash(saved.id);
    setBanner({
      kind: "success",
      message:
        mode === "create"
          ? `Registered SKU ${saved.sku} (${saved.name}) with ${saved.availableStock} available units.`
          : `Updated metadata for SKU ${saved.sku} (${saved.isActive ? "ACTIVE" : "INACTIVE"}).`,
    });
    void loadInventory();
  }

  function handleStockAdjusted(result: StockAdjustmentResponse) {
    setAdjustingProduct(null);
    triggerRowFlash(result.product.id);
    setBanner({
      kind: "success",
      message: `${result.action} × ${result.quantity} on ${result.product.sku} — AVAIL ${result.previousStock.availableStock} → ${result.product.availableStock} · RES ${result.previousStock.reservedStock} → ${result.product.reservedStock}.`,
    });
    void loadInventory();
  }

  async function handleConfirmDelete(product: ProductDTO) {
    setDeletingId(product.id);
    setBanner(null);

    try {
      await deleteProduct(product.id);
      setConfirmDeleteId(null);
      setBanner({
        kind: "success",
        message: `Deleted SKU ${product.sku} (${product.name}) from catalog.`,
      });
      await loadInventory();
    } catch (err) {
      setConfirmDeleteId(null);
      if (err instanceof ApiError) {
        setBanner({
          kind: "notice",
          code: `HTTP ${err.status} // ${err.code}`,
          message: err.message,
        });
      } else {
        setBanner({
          kind: "notice",
          message:
            err instanceof Error ? err.message : "Failed to delete product.",
        });
      }
    } finally {
      setDeletingId(null);
    }
  }

  function handleResetFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("all");
    setSortOption("updated_desc");
  }

  const hasActiveFilters =
    debouncedSearch.length > 0 || statusFilter !== "all";

  if (!user) {
    return null;
  }

  return (
    <>
      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="space-y-6"
      >
        {/* Page Header */}
        <motion.div
          variants={STAGGER_ITEM}
          className="flex flex-wrap items-end justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="micro-label font-mono text-[#FFD600]">
              PHASE 02 // ATOMIC INVENTORY ENGINE
            </p>
            <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
              Inventory Telemetry &amp; SKU Control
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isOwner ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2.5 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                New SKU
              </motion.button>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#111111] px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.12em] text-[#A3A3A3]">
                <Eye className="h-3.5 w-3.5 text-[#FFD600]" />
                STAFF // READ-ONLY INVENTORY
              </span>
            )}
          </div>
        </motion.div>

        {/* Staggered 4-Card KPI Telemetry Grid */}
        <motion.section
          variants={STAGGER_CONTAINER}
          aria-label="Inventory KPI telemetry"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {/* KPI 1: Active SKUs */}
          <motion.div
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                ACTIVE SKUS
              </span>
              <Boxes className="h-4 w-4 text-[#A3A3A3]" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="tabular-telemetry text-3xl font-semibold text-[#FAFAFA]">
                {formatCount(summary.activeSkus)}
              </span>
              <span className="tabular-telemetry text-xs text-[#666666]">
                / {formatCount(summary.totalSkus)} TOTAL
              </span>
            </div>
          </motion.div>

          {/* KPI 2: Available Units */}
          <motion.div
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                AVAILABLE UNITS
              </span>
              <Package className="h-4 w-4 text-[#FAFAFA]" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="tabular-telemetry text-3xl font-semibold text-[#FAFAFA]">
                {formatCount(summary.totalAvailableUnits)}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                SELLABLE
              </span>
            </div>
          </motion.div>

          {/* KPI 3: Locked / Reserved */}
          <motion.div
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                LOCKED / RESERVED
              </span>
              <Lock className="h-4 w-4 text-[#FFD600]" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="tabular-telemetry text-3xl font-semibold text-[#FFD600]">
                {formatCount(summary.totalReservedUnits)}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                IN FLIGHT
              </span>
            </div>
          </motion.div>

          {/* KPI 4: Low Stock Alerts */}
          <motion.div
            variants={STAGGER_ITEM}
            className={`rounded-xl border p-5 space-y-3 transition-colors ${
              summary.lowStockCount > 0
                ? "border-[#FFD600] bg-[#111111]"
                : "border-[#262626] bg-[#111111]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                LOW STOCK ALERTS
              </span>
              {summary.lowStockCount > 0 ? (
                <span className="relative flex h-3 w-3 items-center justify-center">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FFD600] opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#FFD600]" />
                </span>
              ) : (
                <span className="h-2 w-2 rounded-full bg-[#404040]" />
              )}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={`tabular-telemetry text-3xl font-semibold ${
                  summary.lowStockCount > 0
                    ? "text-[#FFD600]"
                    : "text-[#FAFAFA]"
                }`}
              >
                {formatCount(summary.lowStockCount)}
              </span>
              <span className="tabular-telemetry text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                {formatCount(summary.outOfStockCount)} OUT OF STOCK
              </span>
            </div>
          </motion.div>
        </motion.section>

        {/* Action Feedback Banner */}
        <AnimatePresence>
          {banner && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={TACTILE_SPRING}
              role={banner.kind === "notice" ? "alert" : "status"}
              className={`rounded-xl border px-4 py-3 flex items-start justify-between gap-3 text-xs ${
                banner.kind === "notice"
                  ? "border-[#FFD600] bg-[#FFD600]/14 text-[#FAFAFA]"
                  : "border-[#262626] bg-[#111111] text-[#FAFAFA]"
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {banner.kind === "notice" ? (
                  <AlertTriangle className="h-4 w-4 text-[#FFD600] shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-[#FFD600] shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5 min-w-0">
                  {banner.code && (
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#FFD600]">
                      {banner.code}
                    </p>
                  )}
                  <p className="leading-relaxed break-words">{banner.message}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Dismiss notification"
                className="text-[#A3A3A3] hover:text-[#FAFAFA] shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Search, Filter Pills & Sort Controls */}
        <motion.section
          variants={STAGGER_ITEM}
          className="rounded-xl border border-[#262626] bg-[#111111] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col md:flex-row gap-3">
            {/* Search Input */}
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#666666]" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                maxLength={100}
                placeholder="Search by SKU, product name, or variant..."
                aria-label="Search inventory SKUs"
                className="w-full rounded-full border border-[#262626] bg-[#181818] pl-10 pr-9 py-2 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600]"
              />
              {searchInput.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666] hover:text-[#FAFAFA] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Sort Select */}
            <div className="relative shrink-0 sm:w-56">
              <ArrowUpDown className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#FFD600]" />
              <select
                value={sortOption}
                onChange={(e) =>
                  setSortOption(e.target.value as ProductSortOption)
                }
                aria-label="Sort inventory"
                className="w-full appearance-none rounded-full border border-[#262626] bg-[#181818] pl-9 pr-8 py-2 font-mono text-xs text-[#FAFAFA] outline-none transition-colors focus:border-[#FFD600] cursor-pointer"
              >
                {SORT_OPTIONS.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                    className="bg-[#111111] text-[#FAFAFA]"
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#262626] pt-3.5">
            <div
              role="tablist"
              aria-label="Filter by inventory status"
              className="flex flex-wrap items-center gap-1.5"
            >
              {STATUS_FILTERS.map((filter) => {
                const active = statusFilter === filter.value;
                return (
                  <button
                    key={filter.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(filter.value)}
                    className={`relative rounded-full px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                      active
                        ? "border border-transparent font-bold text-[#000000]"
                        : "border border-[#262626] bg-[#181818] font-medium text-[#A3A3A3] hover:border-[#404040] hover:text-[#FAFAFA]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="inventory-status-pill"
                        transition={NAV_PILL_SPRING}
                        className="absolute inset-0 rounded-full bg-[#FFD600]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{filter.label}</span>
                  </button>
                );
              })}
            </div>

            <span className="tabular-telemetry text-[11px] text-[#666666]">
              {loading
                ? "SYNCING..."
                : `${products.length} ${
                    products.length === 1 ? "SKU" : "SKUS"
                  } DISPLAYED`}
            </span>
          </div>
        </motion.section>

        {/* Catalog List / Empty / Loading / Error */}
        <motion.section variants={STAGGER_ITEM} className="space-y-3">
          {loadError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FFD600] bg-[#111111] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-[#FFD600] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="micro-label font-mono text-[#FFD600]">
                    INVENTORY FETCH INTERRUPTED
                  </p>
                  <p className="text-sm text-[#FAFAFA]">{loadError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void loadInventory();
                }}
                className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#FFD600] px-4 py-2 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 cursor-pointer"
              >
                Retry Load
              </button>
            </div>
          ) : loading && products.length === 0 ? (
            <div className="rounded-xl border border-[#262626] bg-[#111111] p-12 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#FFD600]" />
              <p className="micro-label font-mono text-[#A3A3A3]">
                LOADING TENANT SKU TELEMETRY...
              </p>
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#262626] bg-[#111111] p-10 sm:p-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#262626] bg-[#181818]">
                <Boxes className="h-6 w-6 text-[#FFD600]" />
              </div>
              <div className="max-w-md space-y-1.5">
                <p className="micro-label font-mono text-[#FFD600]">
                  {hasActiveFilters
                    ? "ZERO MATCHING SKUS"
                    : "CATALOG EMPTY // 00 SKUS"}
                </p>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  {hasActiveFilters
                    ? "No products match your active filters"
                    : "Initialize your shop's atomic SKU catalog"}
                </h2>
                <p className="text-sm text-[#A3A3A3] leading-relaxed">
                  {hasActiveFilters
                    ? "Try clearing your search query or switching back to the All status filter."
                    : isOwner
                      ? "Register your first SKU to track real-time available vs reserved units and prevent F-Commerce overselling."
                      : "Your shop owner has not registered any SKUs yet. Once added, live stock telemetry will appear here."}
                </p>
              </div>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-2 rounded-full border border-[#FFD600] bg-[#181818] px-4 py-2 text-xs font-semibold text-[#FFD600] transition-colors hover:bg-[#FFD600]/14 cursor-pointer"
                >
                  Reset Filters
                </button>
              ) : (
                isOwner && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2.5 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Register First SKU
                  </motion.button>
                )
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {products.map((product) => {
                const isFlashed = flashedProductId === product.id;
                const isConfirmingDelete = confirmDeleteId === product.id;
                const isDeleting = deletingId === product.id;

                return (
                  <motion.article
                    key={product.id}
                    layout
                    transition={TACTILE_SPRING}
                    animate={{
                      borderColor: isFlashed ? "#FFD600" : "#262626",
                      boxShadow: isFlashed
                        ? "0 0 0 1px rgba(255, 214, 0, 0.55)"
                        : "0 0 0 0px rgba(255, 214, 0, 0)",
                    }}
                    className={`rounded-xl border bg-[#111111] p-4 sm:p-5 transition-[background-color] hover:bg-[#181818] ${
                      !product.isActive ? "opacity-75" : ""
                    }`}
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-center">
                      {/* Identity Column */}
                      <div className="lg:col-span-4 space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded-md border border-[#262626] bg-[#181818] px-2 py-0.5 font-mono text-xs font-semibold text-[#FFD600]">
                            {product.sku}
                          </span>
                          <span className="tabular-telemetry text-sm font-semibold text-[#FAFAFA]">
                            {formatBdt(product.priceBdt)}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold tracking-[-0.01em] text-[#FAFAFA] truncate">
                          {product.name}
                        </h3>
                        <p className="font-mono text-xs text-[#A3A3A3] truncate">
                          {product.variant
                            ? product.variant
                            : "Standard Variant"}
                        </p>
                      </div>

                      {/* Dual Telemetry Meter Column */}
                      <div className="lg:col-span-5 min-w-0">
                        <InventoryMeter
                          availableStock={product.availableStock}
                          reservedStock={product.reservedStock}
                          lowStockThreshold={product.lowStockThreshold}
                          isLowStock={product.isLowStock}
                          isActive={product.isActive}
                        />
                      </div>

                      {/* Actions Column */}
                      <div className="lg:col-span-3 flex flex-wrap items-center lg:justify-end gap-2 border-t border-dashed border-[#262626] pt-3 lg:border-t-0 lg:pt-0">
                        {isOwner ? (
                          isConfirmingDelete ? (
                            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:justify-end">
                              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#FFD600]">
                                DELETE SKU?
                              </span>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => {
                                  void handleConfirmDelete(product);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-full bg-[#FFD600] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                              >
                                {isDeleting && (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                )}
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-full border border-[#262626] bg-[#181818] px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[#FAFAFA] transition-colors hover:border-[#404040] disabled:opacity-40 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                onClick={() => openAdjustModal(product)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#FFD600] bg-[#FFD600]/14 px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#FFD600] transition-colors hover:bg-[#FFD600] hover:text-[#000000] cursor-pointer"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                Adjust Stock
                              </motion.button>

                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                onClick={() => openEditModal(product)}
                                aria-label={`Edit ${product.sku}`}
                                title={`Edit ${product.sku}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#262626] bg-[#181818] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </motion.button>

                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                onClick={() => setConfirmDeleteId(product.id)}
                                aria-label={`Delete ${product.sku}`}
                                title={
                                  product.reservedStock > 0
                                    ? `Delete ${product.sku} (locked stock active)`
                                    : `Delete ${product.sku}`
                                }
                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#262626] bg-[#181818] text-[#A3A3A3] transition-colors hover:border-[#FFD600] hover:text-[#FFD600] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </motion.button>
                            </>
                          )
                        ) : (
                          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                            VIEW ONLY
                          </span>
                        )}
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </motion.section>
      </motion.div>

      {/* Modals (OWNER Only) */}
      {isOwner && (
        <>
          <ProductFormModal
            isOpen={formModalOpen}
            product={editingProduct}
            sessionKey={modalSession}
            defaultLowStockThreshold={shop?.lowStockThreshold ?? 5}
            onClose={() => {
              setFormModalOpen(false);
              setEditingProduct(null);
            }}
            onSaved={handleProductSaved}
          />

          <StockAdjustModal
            product={adjustingProduct}
            sessionKey={modalSession}
            onClose={() => setAdjustingProduct(null)}
            onAdjusted={handleStockAdjusted}
          />
        </>
      )}
    </>
  );
}

export default function InventoryPage() {
  return (
    <ProtectedRoute
      requireOnboarded={true}
      allowedRoles={["OWNER", "STAFF"]}
    >
      <InventoryConsoleContent />
    </ProtectedRoute>
  );
}
