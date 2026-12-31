"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Building2,
  Loader2,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { BrandMark, RoleBadge } from "@/components/ui/BrandMark";
import { useAuth } from "@/context/AuthContext";
import { ApiError, checkAdminRbac } from "@/lib/api";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";

interface AdminProbeState {
  status: number;
  ok: boolean;
  latencyMs: number;
  payload: unknown;
}

function AdminConsoleContent() {
  const router = useRouter();
  const { user, signOut } = useAuth();

  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<AdminProbeState | null>(null);

  async function verifyAdminEndpoint() {
    setProbing(true);
    const startedAt = performance.now();
    try {
      const data = await checkAdminRbac();
      setProbe({
        status: 200,
        ok: true,
        latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
        payload: { data },
      });
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (err instanceof ApiError) {
        setProbe({
          status: err.status,
          ok: false,
          latencyMs,
          payload: {
            error: {
              code: err.code,
              message: err.message,
              ...(err.details !== undefined ? { details: err.details } : {}),
            },
          },
        });
      } else {
        setProbe({
          status: 0,
          ok: false,
          latencyMs,
          payload: {
            error: {
              code: "UNKNOWN_ERROR",
              message: err instanceof Error ? err.message : "Request failed",
            },
          },
        });
      }
    } finally {
      setProbing(false);
    }
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-dot-matrix flex flex-col">
      <header className="w-full border-b border-[#262626] bg-[#000000]/85 backdrop-blur-sm sticky top-0 z-20">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 gap-3">
          <div className="flex items-center gap-4 sm:gap-5">
            <BrandMark href="/admin" />
            <nav
              aria-label="Primary navigation"
              className="hidden sm:flex items-center gap-1 rounded-full border border-[#262626] bg-[#111111] p-1"
            >
              <Link
                href="/dashboard"
                className="rounded-full px-3.5 py-1 text-xs font-medium text-[#A3A3A3] transition-colors hover:text-[#FAFAFA]"
              >
                Dashboard
              </Link>
              <Link
                href="/admin"
                className="rounded-full bg-[#FFD600] px-3.5 py-1 text-xs font-semibold text-[#000000]"
              >
                Admin Gate
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <RoleBadge role={user.role} />
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              aria-label="Sign Out"
              title="Sign Out"
              onClick={() => {
                void signOut().then(() => router.replace("/login"));
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#262626] bg-[#111111] px-3 sm:px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-[#FAFAFA] transition-colors hover:border-[#404040] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-[#FFD600]" />
              <span className="hidden sm:inline">Sign Out</span>
            </motion.button>
          </div>
        </div>

        {/* Mobile navigation strip */}
        <div className="sm:hidden border-t border-[#262626] px-4 py-2">
          <nav
            aria-label="Mobile navigation"
            className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#111111] p-1"
          >
            <Link
              href="/dashboard"
              className="rounded-full px-3.5 py-1 text-xs font-medium text-[#A3A3A3] transition-colors hover:text-[#FAFAFA]"
            >
              Dashboard
            </Link>
            <Link
              href="/admin"
              className="rounded-full bg-[#FFD600] px-3.5 py-1 text-xs font-semibold text-[#000000]"
            >
              Admin Gate
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-6 py-10">
        <motion.div
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="visible"
          className="space-y-6"
        >
          <motion.section
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-7 sm:p-8 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-dashed border-[#262626] pb-5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-[#FFD600]" />
                <span className="micro-label font-mono text-[#FFD600]">
                  SUPER ADMIN GATE // CLEARANCE VERIFIED
                </span>
              </div>
              <span className="tabular-telemetry text-xs text-[#666666]">
                {user.email}
              </span>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-2xl space-y-2">
                <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  Platform Governance Console
                </h1>
                <p className="text-sm text-[#A3A3A3] leading-relaxed">
                  You are authenticated with verified{" "}
                  <span className="font-mono text-[#FFD600]">ADMIN</span> role
                  clearance. Non-admin operators (
                  <span className="font-mono">OWNER</span> or{" "}
                  <span className="font-mono">STAFF</span>) attempting to open{" "}
                  <span className="font-mono">/admin</span> or call{" "}
                  <span className="font-mono">/api/v1/admin/*</span> are blocked
                  with <span className="font-mono">403 ACCESS RESTRICTED</span>.
                </p>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={probing}
                onClick={() => {
                  void verifyAdminEndpoint();
                }}
                className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2.5 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                {probing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Terminal className="h-3.5 w-3.5" />
                )}
                Verify Admin RBAC Endpoint
              </motion.button>
            </div>

            {probe && (
              <div className="rounded-lg border border-[#262626] bg-[#181818] overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-[#262626] px-4 py-2.5 font-mono text-xs">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.1em] ${
                        probe.ok
                          ? "border border-[#FFD600] bg-[#FFD600]/14 text-[#FFD600]"
                          : "bg-[#FFD600] text-[#000000]"
                      }`}
                    >
                      HTTP {probe.status || "ERR"}
                    </span>
                    <span className="text-[#FAFAFA]">
                      GET /api/v1/auth/rbac-check/admin
                    </span>
                  </div>
                  <span className="tabular-telemetry text-[#666666]">
                    {probe.latencyMs}ms
                  </span>
                </div>
                <pre className="p-4 overflow-x-auto tabular-telemetry text-xs text-[#FAFAFA] leading-relaxed">
                  {JSON.stringify(probe.payload, null, 2)}
                </pre>
              </div>
            )}
          </motion.section>

          {/* Phase 4 Upcoming Governance Modules */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <motion.section
              variants={STAGGER_ITEM}
              className="rounded-xl border border-dashed border-[#262626] bg-[#111111] p-6 space-y-3"
            >
              <div className="flex items-center justify-between">
                <Building2 className="h-4 w-4 text-[#FFD600]" />
                <span className="rounded-full border border-[#262626] bg-[#181818] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#A3A3A3]">
                  ARRIVING IN PHASE 04
                </span>
              </div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                Platform Shop Directory
              </h2>
              <p className="text-sm text-[#A3A3A3] leading-relaxed">
                Approve, audit, or suspend onboarded F-Commerce shops across the
                OrderShield multi-tenant cluster.
              </p>
            </motion.section>

            <motion.section
              variants={STAGGER_ITEM}
              className="rounded-xl border border-dashed border-[#262626] bg-[#111111] p-6 space-y-3"
            >
              <div className="flex items-center justify-between">
                <ShieldAlert className="h-4 w-4 text-[#FFD600]" />
                <span className="rounded-full border border-[#262626] bg-[#181818] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#A3A3A3]">
                  ARRIVING IN PHASE 04
                </span>
              </div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                Global COD Fraud Blacklist
              </h2>
              <p className="text-sm text-[#A3A3A3] leading-relaxed">
                Curate cross-tenant flagged Bangladeshi buyer phone numbers (
                <span className="font-mono">01XXXXXXXXX</span>) with severity
                tiers and automated risk-point injection.
              </p>
            </motion.section>
          </div>
        </motion.div>
      </main>
    </div>
  );
}

export default function AdminPage() {
  return (
    <ProtectedRoute requireOnboarded={false} allowedRoles={["ADMIN"]}>
      <AdminConsoleContent />
    </ProtectedRoute>
  );
}
