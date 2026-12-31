"use client";

import Link from "next/link";
import { motion } from "motion/react";
import {
  ArrowRight,
  Cpu,
  Lock,
  ShieldCheck,
  Sparkles,
  LogOut,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { BrandMark, RoleBadge } from "@/components/ui/BrandMark";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";

const TELEMETRY_CHIPS = [
  {
    code: "01 // LOCK",
    title: "Atomic Stock Lock",
    metric: "$gte + $inc",
    detail:
      "Zero overselling under flash-sale concurrency via atomic MongoDB conditional mutations.",
    icon: Lock,
  },
  {
    code: "02 // SHIELD",
    title: "COD Fraud Shield",
    metric: "0–100 RISK",
    detail:
      "Real-time Bangladeshi phone normalization, return-rate telemetry, and global blacklist screening.",
    icon: ShieldCheck,
  },
  {
    code: "03 // PARSE",
    title: "Banglish AI Parser",
    metric: "CHAT → JSON",
    detail:
      "Turns unstructured Messenger and WhatsApp Banglish order chats into validated order payloads.",
    icon: Sparkles,
  },
] as const;

export default function HomePage() {
  const { user, shop, loading, signOut } = useAuth();

  const destinationHref = !user
    ? "/login"
    : user.role === "ADMIN"
      ? "/admin"
      : user.isOnboarded
        ? "/dashboard"
        : "/onboarding";

  const destinationLabel = !user
    ? "Access Command Console"
    : user.role === "ADMIN"
      ? "Open Super Admin Gate"
      : user.isOnboarded
        ? "Enter Operator Dashboard"
        : "Complete Shop Onboarding";

  return (
    <div className="min-h-screen bg-dot-matrix flex flex-col">
      <header className="w-full border-b border-[#262626] bg-[#000000]/80 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <BrandMark href="/" />
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#111111] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[#A3A3A3]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FFD600]" />
              PHASE 01 // AUTH &amp; RBAC
            </span>
            {user ? (
              <Link
                href={destinationHref}
                className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-4 py-1.5 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90"
              >
                Console
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#111111] px-4 py-1.5 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#404040]"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <motion.div
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="visible"
          className="w-full max-w-5xl space-y-12"
        >
          <motion.section
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-8 sm:p-12 space-y-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-dashed border-[#262626] pb-6">
              <div className="inline-flex items-center gap-2.5">
                <Cpu className="h-4 w-4 text-[#FFD600]" />
                <span className="micro-label font-mono text-[#A3A3A3]">
                  F-COMMERCE ORDER OPS ENGINE // DHAKA NODE
                </span>
              </div>
              <span className="tabular-telemetry text-xs text-[#666666]">
                TENANCY: ISOLATED · AUTH: FIREBASE JWT
              </span>
            </div>

            <div className="max-w-3xl space-y-4">
              <h1 className="text-4xl sm:text-5xl font-semibold tracking-[-0.02em] leading-[1.08] text-[#FAFAFA]">
                Industrial order control for{" "}
                <span className="text-[#FFD600]">high-velocity</span> Bangladeshi
                F-Commerce.
              </h1>
              <p className="text-base sm:text-lg text-[#A3A3A3] leading-relaxed max-w-2xl">
                Lock stock atomically, score risky COD buyers before dispatch,
                and convert raw Banglish inbox messages into verified orders —
                engineered inside a zero-clutter dark command console.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              {loading ? (
                <div className="inline-flex items-center gap-3 rounded-full border border-[#262626] bg-[#181818] px-6 py-3 font-mono text-xs text-[#A3A3A3]">
                  <span className="h-2 w-2 rounded-full bg-[#FFD600] animate-pulse" />
                  CHECKING OPERATOR SESSION...
                </div>
              ) : (
                <>
                  <motion.div whileTap={{ scale: 0.985 }}>
                    <Link
                      href={destinationHref}
                      className="inline-flex items-center gap-2.5 rounded-full bg-[#FFD600] px-7 py-3.5 text-sm font-semibold text-[#000000] transition-opacity hover:opacity-90"
                    >
                      {destinationLabel}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </motion.div>

                  {user ? (
                    <div className="flex flex-wrap items-center gap-3 rounded-full border border-[#262626] bg-[#181818] px-4 py-2">
                      <RoleBadge role={user.role} />
                      <span className="font-mono text-xs text-[#FAFAFA]">
                        {user.displayName || user.email}
                      </span>
                      {shop && (
                        <span className="font-mono text-xs text-[#666666]">
                          @{shop.slug}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void signOut();
                        }}
                        className="inline-flex items-center gap-1 border-l border-[#262626] pl-3 font-mono text-[11px] uppercase tracking-[0.1em] text-[#A3A3A3] transition-colors hover:text-[#FFD600] cursor-pointer"
                      >
                        <LogOut className="h-3 w-3" />
                        Exit
                      </button>
                    </div>
                  ) : (
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-2 rounded-full border border-[#262626] bg-[#181818] px-5 py-3.5 font-mono text-xs uppercase tracking-[0.12em] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA]"
                    >
                      Create Shop Owner Account
                    </Link>
                  )}
                </>
              )}
            </div>
          </motion.section>

          <motion.section
            variants={STAGGER_CONTAINER}
            className="grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            {TELEMETRY_CHIPS.map((chip) => {
              const Icon = chip.icon;
              return (
                <motion.div
                  key={chip.code}
                  variants={STAGGER_ITEM}
                  className="rounded-xl border border-[#262626] bg-[#111111] p-6 space-y-4 transition-colors hover:border-[#404040]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#666666]">
                      {chip.code}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#262626] bg-[#181818] px-2.5 py-0.5 tabular-telemetry text-[11px] text-[#FFD600]">
                      <Icon className="h-3 w-3" />
                      {chip.metric}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                      {chip.title}
                    </h2>
                    <p className="text-sm text-[#A3A3A3] leading-relaxed">
                      {chip.detail}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </motion.section>
        </motion.div>
      </main>
    </div>
  );
}
