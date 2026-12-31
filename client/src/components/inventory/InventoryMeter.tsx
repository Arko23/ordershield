"use client";

import { motion } from "motion/react";

import { TACTILE_SPRING } from "@/lib/motion";

export interface InventoryMeterProps {
  availableStock: number;
  reservedStock: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  isActive: boolean;
  compact?: boolean;
}

function formatUnits(value: number): string {
  return String(Math.max(0, value)).padStart(2, "0");
}

export function InventoryMeter({
  availableStock,
  reservedStock,
  lowStockThreshold,
  isLowStock,
  isActive,
  compact = false,
}: InventoryMeterProps) {
  const totalStock = Math.max(0, availableStock + reservedStock);
  const availPct = totalStock > 0 ? (availableStock / totalStock) * 100 : 0;
  const resPct = totalStock > 0 ? (reservedStock / totalStock) * 100 : 0;

  const isOutOfStock = isActive && availableStock === 0;

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2"}>
      {/* Tabular Readout + Status Chip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 tabular-telemetry text-xs">
          <span className="inline-flex items-center gap-1 text-[#FAFAFA] font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FAFAFA]" />
            AVAIL {formatUnits(availableStock)}
          </span>
          <span className="text-[#404040]">/</span>
          <span className="inline-flex items-center gap-1 text-[#FFD600] font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FFD600]" />
            RES {formatUnits(reservedStock)}
          </span>
        </div>

        {!isActive ? (
          <span className="inline-flex items-center rounded-full border border-[#262626] bg-[#181818] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
            INACTIVE
          </span>
        ) : isOutOfStock ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFD600] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#000000]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#000000] animate-pulse" />
            OUT OF STOCK
          </span>
        ) : isLowStock ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFD600] bg-[#FFD600]/14 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#FFD600]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FFD600] animate-pulse" />
            LOW STOCK
          </span>
        ) : (
          <span className="tabular-telemetry text-[10px] uppercase tracking-[0.1em] text-[#666666]">
            MIN {formatUnits(lowStockThreshold)}
          </span>
        )}
      </div>

      {/* Dual Telemetry Bar */}
      <div
        role="img"
        aria-label={`Stock telemetry: ${availableStock} available, ${reservedStock} reserved out of ${totalStock} total units`}
        className="h-2 w-full overflow-hidden rounded-full border border-[#262626] bg-[#181818] flex"
      >
        {totalStock > 0 ? (
          <>
            {availableStock > 0 && (
              <motion.div
                initial={false}
                animate={{ width: `${availPct}%` }}
                transition={TACTILE_SPRING}
                className="h-full bg-[#FAFAFA]"
              />
            )}
            {reservedStock > 0 && (
              <motion.div
                initial={false}
                animate={{ width: `${resPct}%` }}
                transition={TACTILE_SPRING}
                className="h-full bg-[#FFD600]"
              />
            )}
          </>
        ) : (
          <div className="h-full w-full bg-[#181818]" />
        )}
      </div>

      {!compact && (
        <div className="flex items-center justify-between tabular-telemetry text-[10px] uppercase tracking-[0.1em] text-[#666666]">
          <span>TOTAL {formatUnits(totalStock)} UNITS</span>
          <span>THRESHOLD ≤ {formatUnits(lowStockThreshold)}</span>
        </div>
      )}
    </div>
  );
}
