"use client";

import { Check, Lock, Unlock } from "lucide-react";

import type { OrderStatus, StockState } from "@/types/order";

export interface OrderStatusBadgeProps {
  status: OrderStatus;
}

export function OrderStatusBadge({ status }: OrderStatusBadgeProps) {
  if (status === "PENDING") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFD600] bg-[#FFD600]/14 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#FFD600]">
        <span className="relative flex h-2 w-2 items-center justify-center">
          <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-[#FFD600] opacity-70" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#FFD600]" />
        </span>
        PENDING
      </span>
    );
  }

  if (status === "DELIVERED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFD600] bg-[#FFD600] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#000000]">
        <Check className="h-3 w-3 stroke-[2.75]" />
        DELIVERED
      </span>
    );
  }

  if (status === "CANCELLED" || status === "RETURNED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-[#404040] bg-[#181818]/60 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#A3A3A3]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#666666]" />
        {status}
      </span>
    );
  }

  // CONFIRMED | PACKED | SHIPPED
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#404040] bg-[#181818] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#FAFAFA]">
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "SHIPPED" ? "bg-[#FFD600]" : "bg-[#FAFAFA]"
        }`}
      />
      {status}
    </span>
  );
}

export interface StockStateBadgeProps {
  stockState: StockState;
}

export function StockStateBadge({ stockState }: StockStateBadgeProps) {
  if (stockState === "LOCKED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#FFD600]/45 bg-[#FFD600]/14 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#FFD600]">
        <Lock className="h-3 w-3" />
        LOCKED
      </span>
    );
  }

  if (stockState === "COMMITTED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#404040] bg-[#181818] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#FAFAFA]">
        <Check className="h-3 w-3" />
        COMMITTED
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#404040] bg-[#181818]/60 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#A3A3A3]">
      <Unlock className="h-3 w-3" />
      RELEASED
    </span>
  );
}
