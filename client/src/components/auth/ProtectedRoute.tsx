"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { CARD_ENTRANCE, TACTILE_SPRING } from "@/lib/motion";
import type { UserRole } from "@/types/auth";

export interface ProtectedRouteProps {
  children: ReactNode;
  requireOnboarded?: boolean;
  allowedRoles?: UserRole[];
}

function NothingLoadingPulse({ label }: { label: string }) {
  return (
    <div className="min-h-screen bg-dot-matrix flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={TACTILE_SPRING}
        className="w-full max-w-sm rounded-xl bg-[#111111] border border-[#262626] p-8 flex flex-col items-center gap-5 text-center"
      >
        <div className="relative flex items-center justify-center h-12 w-12">
          <motion.span
            aria-hidden="true"
            animate={{ scale: [1, 1.75, 1], opacity: [0.5, 0, 0.5] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
            className="absolute h-8 w-8 rounded-full border border-[#FFD600]"
          />
          <span className="h-3 w-3 rounded-full bg-[#FFD600]" />
        </div>
        <div className="space-y-1.5">
          <p className="micro-label font-mono text-[#FFD600]">{label}</p>
          <p className="text-xs text-[#A3A3A3] font-mono">
            ORDERSHIELD // ZERO-TRUST SESSION GUARD
          </p>
        </div>
      </motion.div>
    </div>
  );
}

export function ProtectedRoute({
  children,
  requireOnboarded = true,
  allowedRoles,
}: ProtectedRouteProps) {
  const router = useRouter();
  const {
    firebaseUser,
    user,
    loading,
    syncError,
    syncErrorCode,
    refreshSession,
    resendVerificationEmail,
    signOut,
  } = useAuth();

  const [retrying, setRetrying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  const needsOnboarding = Boolean(
    user && requireOnboarded && user.role !== "ADMIN" && !user.isOnboarded
  );

  useEffect(() => {
    if (loading) {
      return;
    }

    if (!firebaseUser) {
      router.replace("/login");
      return;
    }

    if (needsOnboarding) {
      router.replace("/onboarding");
    }
  }, [loading, firebaseUser, needsOnboarding, router]);

  async function handleRetrySync() {
    setRetrying(true);
    setResendNotice(null);
    try {
      await refreshSession();
    } finally {
      setRetrying(false);
    }
  }

  async function handleResendEmail() {
    setResending(true);
    setResendNotice(null);
    try {
      await resendVerificationEmail();
      setResendNotice(
        `Verification link sent to ${firebaseUser?.email ?? "your inbox"}.`
      );
    } catch (err) {
      setResendNotice(
        err instanceof Error
          ? err.message
          : "Unable to send verification email right now."
      );
    } finally {
      setResending(false);
    }
  }

  if (loading) {
    return <NothingLoadingPulse label="VERIFYING OPERATOR SESSION..." />;
  }

  if (!firebaseUser) {
    return <NothingLoadingPulse label="REDIRECTING TO AUTH GATE..." />;
  }

  if (!user && syncErrorCode === "EMAIL_VERIFICATION_REQUIRED") {
    return (
      <div className="min-h-screen bg-dot-matrix flex items-center justify-center p-6">
        <motion.div
          variants={CARD_ENTRANCE}
          initial="hidden"
          animate="visible"
          className="w-full max-w-md rounded-xl bg-[#111111] border border-[#FFD600] p-7 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-dashed border-[#262626] pb-4">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#000000]">
              <MailCheck className="h-3.5 w-3.5" />
              EMAIL VERIFICATION REQUIRED
            </span>
            <span className="font-mono text-xs text-[#666666]">403 // GATE</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
              Verify your email to activate access
            </h1>
            <p className="text-sm text-[#A3A3A3] leading-relaxed">
              {syncError ??
                "OrderShield requires a verified email address before binding your operator account or shop role."}
            </p>
            {firebaseUser.email && (
              <p className="font-mono text-xs text-[#FFD600] pt-1">
                {firebaseUser.email}
              </p>
            )}
          </div>

          {resendNotice && (
            <div className="rounded-lg border border-[#262626] bg-[#181818] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#FAFAFA]">
              <CheckCircle2 className="h-4 w-4 text-[#FFD600] shrink-0 mt-0.5" />
              <span>{resendNotice}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.985 }}
              disabled={retrying || resending}
              onClick={() => {
                void handleRetrySync();
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FFD600] px-5 py-2.5 text-sm font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {retrying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              I&apos;ve Verified — Retry Sync
            </motion.button>

            <div className="grid grid-cols-2 gap-2.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={retrying || resending}
                onClick={() => {
                  void handleResendEmail();
                }}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#FFD600] bg-[#181818] px-4 py-2.5 text-xs font-semibold text-[#FFD600] transition-colors hover:bg-[#FFD600]/14 disabled:opacity-40 cursor-pointer"
              >
                {resending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Resend Verification Email
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={retrying || resending}
                onClick={() => {
                  void signOut().then(() => router.replace("/login"));
                }}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#262626] bg-[#181818] px-4 py-2.5 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#404040] disabled:opacity-40 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-dot-matrix flex items-center justify-center p-6">
        <motion.div
          variants={CARD_ENTRANCE}
          initial="hidden"
          animate="visible"
          className="w-full max-w-md rounded-xl bg-[#111111] border border-[#262626] p-7 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-dashed border-[#262626] pb-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#FFD600] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[#FFD600]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FFD600]" />
              SESSION SYNC REQUIRED
            </span>
            <span className="font-mono text-xs text-[#666666]">API // 01</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
              Unable to sync operator profile
            </h1>
            <p className="text-sm text-[#A3A3A3] leading-relaxed">
              {syncError ??
                "Your Firebase identity is active, but the OrderShield API could not verify your tenant session."}
            </p>
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              disabled={retrying}
              onClick={() => {
                void handleRetrySync();
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[#FFD600] px-5 py-2.5 text-sm font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {retrying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Retry Sync
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                void signOut().then(() => router.replace("/login"));
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#262626] bg-[#181818] px-4 py-2.5 text-sm font-medium text-[#FAFAFA] transition-colors hover:border-[#404040] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </motion.button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (needsOnboarding) {
    return <NothingLoadingPulse label="ROUTING TO SHOP ONBOARDING..." />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallbackHref =
      user.role === "ADMIN"
        ? "/admin"
        : user.isOnboarded
          ? "/dashboard"
          : "/onboarding";

    const fallbackLabel =
      user.role === "ADMIN"
        ? "Return to Admin Console"
        : user.isOnboarded
          ? "Return to Dashboard"
          : "Continue Shop Onboarding";

    return (
      <div className="min-h-screen bg-dot-matrix flex items-center justify-center p-6">
        <motion.div
          variants={CARD_ENTRANCE}
          initial="hidden"
          animate="visible"
          className="w-full max-w-md rounded-xl bg-[#111111] border border-[#262626] p-8 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-dashed border-[#262626] pb-4">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#000000]">
              <ShieldAlert className="h-3.5 w-3.5" />
              403 ACCESS RESTRICTED
            </span>
            <span className="font-mono text-xs text-[#666666]">RBAC GATE</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
              Insufficient clearance for this zone
            </h1>
            <p className="text-sm text-[#A3A3A3] leading-relaxed">
              This route is restricted by server-enforced RBAC policy. Your
              verified account role does not match the clearance level required
              here.
            </p>
          </div>

          <div className="rounded-lg bg-[#181818] border border-[#262626] p-4 space-y-2 font-mono text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#666666]">ACTIVE ROLE</span>
              <span className="text-[#FFD600] font-semibold">{user.role}</span>
            </div>
            <div className="flex items-center justify-between border-t border-dashed border-[#262626] pt-2">
              <span className="text-[#666666]">REQUIRED CLEARANCE</span>
              <span className="text-[#FAFAFA]">{allowedRoles.join(" / ")}</span>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.985 }}
            onClick={() => router.replace(fallbackHref)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FFD600] px-5 py-3 text-sm font-semibold text-[#000000] transition-opacity hover:opacity-90 cursor-pointer"
          >
            {fallbackLabel}
            <ArrowRight className="h-4 w-4" />
          </motion.button>
        </motion.div>
      </div>
    );
  }

  return <>{children}</>;
}
