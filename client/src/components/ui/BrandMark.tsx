"use client";

import Link from "next/link";
import type { UserRole } from "@/types/auth";

export function BrandMark({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 group focus:outline-none"
    >
      <span className="relative flex h-7 w-7 items-center justify-center rounded-lg border border-[#262626] bg-[#111111] transition-colors group-hover:border-[#FFD600]">
        <span className="grid grid-cols-2 gap-0.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#FFD600]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#FAFAFA]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#FAFAFA]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#404040]" />
        </span>
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className="text-base font-semibold tracking-[-0.02em] text-[#FAFAFA]">
          OrderShield
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#666666]">
          OS/01
        </span>
      </span>
    </Link>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  if (role === "ADMIN") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFD600] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#000000]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#000000]" />
        ADMIN
      </span>
    );
  }

  if (role === "OWNER") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFD600] bg-[#FFD600]/14 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FFD600]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#FFD600]" />
        OWNER
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#262626] bg-[#181818] px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#FAFAFA]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#A3A3A3]" />
      STAFF
    </span>
  );
}
