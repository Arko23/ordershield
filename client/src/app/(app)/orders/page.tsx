"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Banknote,
  CheckCircle2,
  ClipboardList,
  Clock,
  Loader2,
  MapPin,
  PackageCheck,
  Phone,
  Plus,
  RotateCcw,
  Search,
  User,
  X,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useRegisterRefreshHandler } from "@/components/layout/AppShell";
import { CreateOrderModal } from "@/components/orders/CreateOrderModal";
import {
  OrderStatusBadge,
  StockStateBadge,
} from "@/components/orders/OrderStatusBadge";
import { useAuth } from "@/context/AuthContext";
import {
  ApiError,
  fetchOrders,
  isAbortError,
  transitionOrderStatus,
} from "@/lib/api";
import {
  NAV_PILL_SPRING,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
  TACTILE_SPRING,
} from "@/lib/motion";
import type {
  CreateOrderResponse,
  OrderDTO,
  OrderSortOption,
  OrderStatus,
  OrderStatusFilter,
  OrderSummaryDTO,
} from "@/types/order";

const EMPTY_SUMMARY: OrderSummaryDTO = {
  totalOrders: 0,
  pendingCount: 0,
  inProgressCount: 0,
  deliveredCount: 0,
  cancelledOrReturnedCount: 0,
  lockedCodValueBdt: 0,
  deliveredValueBdt: 0,
};

const STATUS_FILTERS: readonly {
  value: OrderStatusFilter;
  label: string;
}[] = [
  { value: "all", label: "ALL" },
  { value: "PENDING", label: "PENDING" },
  { value: "CONFIRMED", label: "CONFIRMED" },
  { value: "PACKED", label: "PACKED" },
  { value: "SHIPPED", label: "SHIPPED" },
  { value: "DELIVERED", label: "DELIVERED" },
  { value: "CANCELLED", label: "CANCELLED" },
  { value: "RETURNED", label: "RETURNED" },
] as const;

const SORT_OPTIONS: readonly {
  value: OrderSortOption;
  label: string;
}[] = [
  { value: "newest", label: "Newest First" },
  { value: "oldest", label: "Oldest First" },
  { value: "total_desc", label: "Highest COD (BDT)" },
] as const;

interface ActionBanner {
  kind: "success" | "notice";
  code?: string;
  message: string;
}

interface TransitionButtonMeta {
  label: string;
  isRelease: boolean;
}

function getTransitionMeta(nextStatus: OrderStatus): TransitionButtonMeta {
  switch (nextStatus) {
    case "CONFIRMED":
      return { label: "Confirm", isRelease: false };
    case "PACKED":
      return { label: "Pack", isRelease: false };
    case "SHIPPED":
      return { label: "Ship", isRelease: false };
    case "DELIVERED":
      return { label: "Deliver & Commit", isRelease: false };
    case "CANCELLED":
      return { label: "Cancel & Release", isRelease: true };
    case "RETURNED":
      return { label: "Return & Release", isRelease: true };
    case "PENDING":
    default:
      return { label: nextStatus, isRelease: false };
  }
}

function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString("en-US", {
    maximumFractionDigits: 2,
  })}`;
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function formatOrderTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function OrdersCommandCenterContent() {
  const { user } = useAuth();

  // Order feed + KPI summary state
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [summary, setSummary] = useState<OrderSummaryDTO>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Search, status filter & sort state
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>("all");
  const [sortOption, setSortOption] = useState<OrderSortOption>("newest");

  // Modal, per-order transitions & visual telemetry state
  const [modalSession, setModalSession] = useState<number>(0);
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [transitioningByOrder, setTransitioningByOrder] = useState<
    Record<string, OrderStatus>
  >({});
  const [flashedOrderId, setFlashedOrderId] = useState<string | null>(null);
  const [banner, setBanner] = useState<ActionBanner | null>(null);

  const requestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightTransitionsRef = useRef<Set<string>>(new Set());

  // Debounce search input by 250ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Clean up flash timer and in-flight requests on unmount
  useEffect(() => {
    return () => {
      if (flashTimerRef.current) {
        clearTimeout(flashTimerRef.current);
      }
      abortControllerRef.current?.abort();
    };
  }, []);

  const triggerOrderFlash = useCallback((orderId: string) => {
    setFlashedOrderId(orderId);
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = setTimeout(() => {
      setFlashedOrderId((current) => (current === orderId ? null : current));
    }, 2200);
  }, []);

  const loadOrders = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadError(null);

    try {
      const response = await fetchOrders(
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

      setOrders(response.orders);
      setSummary(response.summary);
    } catch (err) {
      if (isAbortError(err) || requestIdRef.current !== requestId) {
        return;
      }
      setLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load tenant order feed."
      );
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, statusFilter, sortOption]);

  useRegisterRefreshHandler(loadOrders);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadOrders();
      }
    });

    return () => {
      cancelled = true;
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, [loadOrders]);

  function openCreateOrderModal() {
    setModalSession((prev) => prev + 1);
    setCreateModalOpen(true);
  }

  function handleOrderCreated(result: CreateOrderResponse) {
    setCreateModalOpen(false);
    triggerOrderFlash(result.order.id);
    setBanner({
      kind: "success",
      code: result.idempotentReplay ? "IDEMPOTENT REPLAY // 200 OK" : undefined,
      message: result.idempotentReplay
        ? `Idempotent replay returned existing order ${result.order.orderCode} (${formatBdt(result.order.totalBdt)}) without double-locking stock.`
        : `Created order ${result.order.orderCode} for ${result.order.customer.name} (${formatBdt(result.order.totalBdt)}) · Stock LOCKED atomically.`,
    });
    void loadOrders();
  }

  async function handleTransitionStatus(
    order: OrderDTO,
    nextStatus: OrderStatus
  ) {
    if (inFlightTransitionsRef.current.has(order.id)) {
      return;
    }

    inFlightTransitionsRef.current.add(order.id);
    setTransitioningByOrder((prev) => ({ ...prev, [order.id]: nextStatus }));
    setBanner(null);

    try {
      const result = await transitionOrderStatus(order.id, nextStatus);

      setOrders((prev) =>
        prev.map((item) =>
          item.id === result.order.id ? result.order : item
        )
      );
      triggerOrderFlash(result.order.id);

      let stockSuffix = "Stock remains LOCKED";
      if (result.stockMutation === "COMMITTED") {
        stockSuffix = "Stock COMMITTED";
      } else if (result.stockMutation === "RELEASED") {
        stockSuffix = "Stock RELEASED back to available pool";
      }

      setBanner({
        kind: "success",
        message: `Order ${result.order.orderCode} transitioned ${result.previousStatus} → ${result.order.status} · ${stockSuffix}.`,
      });

      void loadOrders();
    } catch (err) {
      if (err instanceof ApiError) {
        setBanner({
          kind: "notice",
          code:
            err.status > 0 ? `HTTP ${err.status} // ${err.code}` : err.code,
          message: err.message,
        });
        if (err.status === 409 || err.status === 404) {
          void loadOrders();
        }
      } else {
        setBanner({
          kind: "notice",
          message:
            err instanceof Error
              ? err.message
              : `Unable to transition ${order.orderCode} to ${nextStatus}.`,
        });
      }
    } finally {
      inFlightTransitionsRef.current.delete(order.id);
      setTransitioningByOrder((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
    }
  }

  function handleResetFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("all");
    setSortOption("newest");
  }

  const hasActiveFilters =
    debouncedSearch.length > 0 || statusFilter !== "all";
  const activePipelineCount = summary.pendingCount + summary.inProgressCount;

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
              PHASE 03 // IDEMPOTENT ORDERS &amp; ATOMIC STOCK LOCKING
            </p>
            <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
              Order Operations Command Center
            </h1>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={openCreateOrderModal}
            className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2.5 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Order
          </motion.button>
        </motion.div>

        {/* Staggered 4-Card KPI Telemetry Grid */}
        <motion.section
          variants={STAGGER_CONTAINER}
          aria-label="Orders KPI telemetry"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {/* KPI 1: Total Orders */}
          <motion.div
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                TOTAL ORDERS
              </span>
              <ClipboardList className="h-4 w-4 text-[#A3A3A3]" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="tabular-telemetry text-3xl font-semibold text-[#FAFAFA]">
                {formatCount(summary.totalOrders)}
              </span>
              <span className="tabular-telemetry text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                {formatCount(summary.pendingCount)} PENDING
              </span>
            </div>
          </motion.div>

          {/* KPI 2: In-Flight COD */}
          <motion.div
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                IN-FLIGHT COD
              </span>
              <Banknote className="h-4 w-4 text-[#FFD600]" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="tabular-telemetry text-2xl sm:text-3xl font-semibold text-[#FFD600] truncate">
                {formatBdt(summary.lockedCodValueBdt)}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666] shrink-0">
                LOCKED
              </span>
            </div>
          </motion.div>

          {/* KPI 3: Active Pipeline */}
          <motion.div
            variants={STAGGER_ITEM}
            className={`rounded-xl border p-5 space-y-3 transition-colors ${
              activePipelineCount > 0
                ? "border-[#FFD600]/50 bg-[#111111]"
                : "border-[#262626] bg-[#111111]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                ACTIVE PIPELINE
              </span>
              <Activity className="h-4 w-4 text-[#FAFAFA]" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="tabular-telemetry text-3xl font-semibold text-[#FAFAFA]">
                {formatCount(activePipelineCount)}
              </span>
              <span className="tabular-telemetry text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                {formatCount(summary.inProgressCount)} IN PROGRESS
              </span>
            </div>
          </motion.div>

          {/* KPI 4: Delivered */}
          <motion.div
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#A3A3A3]">
                DELIVERED
              </span>
              <PackageCheck className="h-4 w-4 text-[#FFD600]" />
            </div>
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="tabular-telemetry text-3xl font-semibold text-[#FAFAFA]">
                  {formatCount(summary.deliveredCount)}
                </span>
                <span className="tabular-telemetry text-xs font-semibold text-[#FFD600]">
                  {formatBdt(summary.deliveredValueBdt)}
                </span>
              </div>
              <p className="tabular-telemetry text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                {formatCount(summary.cancelledOrReturnedCount)} CANCELLED /
                RETURNED
              </p>
            </div>
          </motion.div>
        </motion.section>

        {/* Live Feedback Banner */}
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

        {/* Search, Sort & Horizontally Scrollable Status Filter Pills */}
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
                placeholder="Search by order code, customer name, BD mobile, district, or SKU..."
                aria-label="Search orders"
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
            <div className="relative shrink-0 md:w-56">
              <ArrowUpDown className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#FFD600]" />
              <select
                value={sortOption}
                onChange={(e) =>
                  setSortOption(e.target.value as OrderSortOption)
                }
                aria-label="Sort orders"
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

          {/* Horizontally Scrollable Status Filter Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-dashed border-[#262626] pt-3.5">
            <div className="overflow-x-auto pb-1 sm:pb-0 -mx-1 px-1">
              <div
                role="tablist"
                aria-label="Filter by order status"
                className="inline-flex flex-nowrap items-center gap-1.5 min-w-max"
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
                      className={`relative shrink-0 rounded-full px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                        active
                          ? "border border-transparent font-bold text-[#000000]"
                          : "border border-[#262626] bg-[#181818] font-medium text-[#A3A3A3] hover:border-[#404040] hover:text-[#FAFAFA]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="orders-status-pill"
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
            </div>

            <span className="tabular-telemetry text-[11px] text-[#666666] shrink-0">
              {loading
                ? "SYNCING..."
                : `${orders.length} ${
                    orders.length === 1 ? "ORDER" : "ORDERS"
                  } DISPLAYED`}
            </span>
          </div>
        </motion.section>

        {/* Order Feed / Loading / Error / Empty */}
        <motion.section variants={STAGGER_ITEM} className="space-y-4">
          {loadError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FFD600] bg-[#111111] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-[#FFD600] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="micro-label font-mono text-[#FFD600]">
                    ORDER FEED FETCH INTERRUPTED
                  </p>
                  <p className="text-sm text-[#FAFAFA]">{loadError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void loadOrders();
                }}
                className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#FFD600] px-4 py-2 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 cursor-pointer"
              >
                Retry Load
              </button>
            </div>
          ) : loading && orders.length === 0 ? (
            <div className="rounded-xl border border-[#262626] bg-[#111111] p-12 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#FFD600]" />
              <p className="micro-label font-mono text-[#A3A3A3]">
                LOADING TENANT ORDER TELEMETRY...
              </p>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#262626] bg-[#111111] p-10 sm:p-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#262626] bg-[#181818]">
                <ClipboardList className="h-6 w-6 text-[#FFD600]" />
              </div>
              <div className="max-w-md space-y-1.5">
                <p className="micro-label font-mono text-[#FFD600]">
                  {hasActiveFilters
                    ? "ZERO MATCHING ORDERS"
                    : "ORDER QUEUE EMPTY // 00 ORDERS"}
                </p>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  {hasActiveFilters
                    ? "No orders match your active filters"
                    : "Ready for your first idempotent COD order"}
                </h2>
                <p className="text-sm text-[#A3A3A3] leading-relaxed">
                  {hasActiveFilters
                    ? "Clear your search query or switch back to the ALL status pill to inspect the full order pipeline."
                    : "Create an order to atomically lock sellable SKU inventory and track every state transition from PENDING to DELIVERED."}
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
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={openCreateOrderModal}
                  className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2.5 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Create First Order
                </motion.button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const isFlashed = flashedOrderId === order.id;
                const activeTransitionTarget = transitioningByOrder[order.id];
                const isTransitioning = Boolean(activeTransitionTarget);

                const primaryActions = order.allowedNextStatuses.filter(
                  (next) => !getTransitionMeta(next).isRelease
                );
                const releaseActions = order.allowedNextStatuses.filter(
                  (next) => getTransitionMeta(next).isRelease
                );

                return (
                  <motion.article
                    key={order.id}
                    layout
                    transition={TACTILE_SPRING}
                    animate={{
                      borderColor: isFlashed ? "#FFD600" : "#262626",
                      boxShadow: isFlashed
                        ? "0 0 0 1px rgba(255, 214, 0, 0.55)"
                        : "0 0 0 0px rgba(255, 214, 0, 0)",
                    }}
                    className="rounded-xl border bg-[#111111] p-5 space-y-4"
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-[#262626] pb-3.5">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="inline-flex items-center rounded-md border border-[#FFD600]/45 bg-[#FFD600]/14 px-2.5 py-0.5 tabular-telemetry text-xs font-semibold text-[#FFD600]">
                          {order.orderCode}
                        </span>
                        <OrderStatusBadge status={order.status} />
                        <StockStateBadge stockState={order.stockState} />
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#666666]">
                          <Clock className="h-3 w-3" />
                          <span className="tabular-telemetry">
                            {formatOrderTimestamp(order.createdAt)}
                          </span>
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="tabular-telemetry text-xl font-semibold text-[#FAFAFA] leading-none">
                          {formatBdt(order.totalBdt)}
                        </p>
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666] mt-1">
                          COD TOTAL · {order.source}
                        </p>
                      </div>
                    </div>

                    {/* Customer Telemetry Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#FAFAFA]">
                          <User className="h-3.5 w-3.5 text-[#FFD600] shrink-0" />
                          <span className="truncate">{order.customer.name}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 tabular-telemetry text-[#FAFAFA]">
                          <Phone className="h-3.5 w-3.5 text-[#A3A3A3] shrink-0" />
                          {order.customer.phoneNormalized}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#181818] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#A3A3A3]">
                          <MapPin className="h-3 w-3 text-[#FFD600]" />
                          {order.customer.district}
                        </span>
                      </div>
                      <p className="text-[#A3A3A3] sm:text-right break-words">
                        {order.customer.address}
                      </p>
                    </div>

                    {/* Line Items Table */}
                    <div className="rounded-lg border border-[#262626] bg-[#181818] divide-y divide-dashed divide-[#262626]">
                      {order.items.map((item) => (
                        <div
                          key={`${order.id}-${item.productId}-${item.sku}`}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="tabular-telemetry font-semibold text-[#FFD600]">
                              {item.qty}×
                            </span>
                            <span className="rounded border border-[#262626] bg-[#111111] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#FAFAFA]">
                              {item.sku}
                            </span>
                            <span className="text-[#A3A3A3] truncate">
                              — {item.name}
                            </span>
                            <span className="tabular-telemetry text-[11px] text-[#666666]">
                              (@ {formatBdt(item.unitPriceBdt)})
                            </span>
                          </div>
                          <span className="tabular-telemetry font-semibold text-[#FAFAFA] shrink-0">
                            {formatBdt(item.lineTotalBdt)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Lifecycle Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#262626] pt-3.5">
                      <span className="tabular-telemetry text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                        IDEM: {order.idempotencyKey.slice(0, 8)}… ·{" "}
                        {order.allowedNextStatuses.length === 0
                          ? `TERMINAL // STOCK ${order.stockState}`
                          : "NEXT LIFECYCLE TRANSITIONS"}
                      </span>

                      {order.allowedNextStatuses.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          {releaseActions.map((nextStatus) => {
                            const meta = getTransitionMeta(nextStatus);
                            const isBusyThis =
                              activeTransitionTarget === nextStatus;
                            return (
                              <motion.button
                                key={nextStatus}
                                type="button"
                                whileTap={{ scale: 0.97 }}
                                disabled={isTransitioning}
                                onClick={() => {
                                  void handleTransitionStatus(
                                    order,
                                    nextStatus
                                  );
                                }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#404040] bg-[#181818] px-3.5 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#FAFAFA] transition-colors hover:border-[#FFD600] hover:text-[#FFD600] disabled:opacity-40 cursor-pointer"
                              >
                                {isBusyThis ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FFD600]" />
                                ) : (
                                  <RotateCcw className="h-3 w-3 text-[#A3A3A3]" />
                                )}
                                {meta.label}
                              </motion.button>
                            );
                          })}

                          {primaryActions.map((nextStatus) => {
                            const meta = getTransitionMeta(nextStatus);
                            const isBusyThis =
                              activeTransitionTarget === nextStatus;
                            return (
                              <motion.button
                                key={nextStatus}
                                type="button"
                                whileTap={{ scale: 0.97 }}
                                disabled={isTransitioning}
                                onClick={() => {
                                  void handleTransitionStatus(
                                    order,
                                    nextStatus
                                  );
                                }}
                                className="inline-flex items-center gap-1.5 rounded-full bg-[#FFD600] px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                              >
                                {isBusyThis ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <ArrowRight className="h-3.5 w-3.5" />
                                )}
                                {meta.label}
                              </motion.button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </motion.section>
      </motion.div>

      <CreateOrderModal
        isOpen={createModalOpen}
        sessionKey={modalSession}
        onClose={() => setCreateModalOpen(false)}
        onCreated={handleOrderCreated}
      />
    </>
  );
}

export default function OrdersPage() {
  return (
    <ProtectedRoute
      requireOnboarded={true}
      allowedRoles={["OWNER", "STAFF"]}
    >
      <OrdersCommandCenterContent />
    </ProtectedRoute>
  );
}
