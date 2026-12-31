"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Loader2,
  LogOut,
  RefreshCw,
  Shield,
  Terminal,
  UserPlus,
  Users,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { BrandMark, RoleBadge } from "@/components/ui/BrandMark";
import { useAuth } from "@/context/AuthContext";
import {
  ApiError,
  checkAdminRbac,
  checkTenantRbac,
  fetchStaffMembers,
  inviteStaffMember,
} from "@/lib/api";
import { STAGGER_CONTAINER, STAGGER_ITEM } from "@/lib/motion";
import type { StaffMemberDTO } from "@/types/auth";

interface RbacProbeResult {
  label: string;
  endpoint: string;
  status: number;
  ok: boolean;
  latencyMs: number;
  timestamp: string;
  payload: unknown;
}

function formatIsoDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function DashboardContent() {
  const router = useRouter();
  const { user, shop, signOut, refreshSession } = useAuth();

  const [refreshingSession, setRefreshingSession] = useState(false);

  const canManageStaff = Boolean(user?.role === "OWNER" && shop);

  // Staff Roster state (OWNER with active shop only)
  const [staffList, setStaffList] = useState<StaffMemberDTO[]>([]);
  const [staffLoading, setStaffLoading] = useState<boolean>(canManageStaff);
  const [staffError, setStaffError] = useState<string | null>(null);
  const staffRequestIdRef = useRef<number>(0);

  // Invite Staff form state
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState<{
    kind: "success" | "notice";
    message: string;
  } | null>(null);

  // Live RBAC Telemetry state
  const [probingTarget, setProbingTarget] = useState<"tenant" | "admin" | null>(
    null
  );
  const [probeResult, setProbeResult] = useState<RbacProbeResult | null>(null);

  const loadStaff = useCallback(async () => {
    if (!canManageStaff) {
      return;
    }

    const requestId = ++staffRequestIdRef.current;
    setStaffLoading(true);
    setStaffError(null);

    try {
      const members = await fetchStaffMembers();
      if (staffRequestIdRef.current !== requestId) {
        return;
      }
      setStaffList(members);
    } catch (err) {
      if (staffRequestIdRef.current !== requestId) {
        return;
      }
      setStaffError(
        err instanceof Error ? err.message : "Unable to load shop staff roster."
      );
    } finally {
      if (staffRequestIdRef.current === requestId) {
        setStaffLoading(false);
      }
    }
  }, [canManageStaff]);

  useEffect(() => {
    if (!canManageStaff) {
      return;
    }

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadStaff();
      }
    });

    return () => {
      cancelled = true;
      staffRequestIdRef.current += 1;
    };
  }, [canManageStaff, loadStaff]);

  async function handleRefreshSession() {
    setRefreshingSession(true);
    try {
      await refreshSession();
      if (canManageStaff) {
        await loadStaff();
      }
    } finally {
      setRefreshingSession(false);
    }
  }

  async function handleInviteStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteFeedback(null);

    const trimmedName = inviteName.trim();
    const trimmedEmail = inviteEmail.trim();

    if (trimmedName.length < 2 || !trimmedEmail) {
      setInviteFeedback({
        kind: "notice",
        message: "Provide both staff display name and email address.",
      });
      return;
    }

    setInviting(true);
    try {
      const invited = await inviteStaffMember({
        displayName: trimmedName,
        email: trimmedEmail,
      });
      setInviteName("");
      setInviteEmail("");
      setInviteFeedback({
        kind: "success",
        message: `Seat provisioned for ${invited.email}. They will auto-bind to ${shop?.name ?? "your shop"} on sign-in.`,
      });
      await loadStaff();
    } catch (err) {
      setInviteFeedback({
        kind: "notice",
        message:
          err instanceof Error ? err.message : "Failed to invite staff member.",
      });
    } finally {
      setInviting(false);
    }
  }

  async function runRbacProbe(target: "tenant" | "admin") {
    const endpoint =
      target === "tenant"
        ? "/api/v1/auth/rbac-check/tenant"
        : "/api/v1/auth/rbac-check/admin";
    const label =
      target === "tenant" ? "Tenant Scope Check" : "Super Admin Gate Check";

    setProbingTarget(target);
    const startedAt = performance.now();

    try {
      const data =
        target === "tenant" ? await checkTenantRbac() : await checkAdminRbac();
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

      setProbeResult({
        label,
        endpoint,
        status: 200,
        ok: true,
        latencyMs,
        timestamp: new Date().toLocaleTimeString("en-US", { hour12: false }),
        payload: { data },
      });
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (err instanceof ApiError) {
        setProbeResult({
          label,
          endpoint,
          status: err.status,
          ok: false,
          latencyMs,
          timestamp: new Date().toLocaleTimeString("en-US", { hour12: false }),
          payload: {
            error: {
              code: err.code,
              message: err.message,
              ...(err.details !== undefined ? { details: err.details } : {}),
            },
          },
        });
      } else {
        setProbeResult({
          label,
          endpoint,
          status: 0,
          ok: false,
          latencyMs,
          timestamp: new Date().toLocaleTimeString("en-US", { hour12: false }),
          payload: {
            error: {
              code: "UNKNOWN_ERROR",
              message: err instanceof Error ? err.message : "Request failed",
            },
          },
        });
      }
    } finally {
      setProbingTarget(null);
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
            <BrandMark href="/dashboard" />
            <nav
              aria-label="Primary navigation"
              className="hidden sm:flex items-center gap-1 rounded-full border border-[#262626] bg-[#111111] p-1"
            >
              <Link
                href="/dashboard"
                className="rounded-full bg-[#FFD600] px-3.5 py-1 text-xs font-semibold text-[#000000]"
              >
                Dashboard
              </Link>
              {user.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className="rounded-full px-3.5 py-1 text-xs font-medium text-[#A3A3A3] transition-colors hover:text-[#FAFAFA]"
                >
                  Admin Gate
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <RoleBadge role={user.role} />
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                void handleRefreshSession();
              }}
              disabled={refreshingSession}
              title="Refresh verified session"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#262626] bg-[#111111] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshingSession ? "animate-spin text-[#FFD600]" : ""}`}
              />
            </motion.button>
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
              className="rounded-full bg-[#FFD600] px-3.5 py-1 text-xs font-semibold text-[#000000]"
            >
              Dashboard
            </Link>
            {user.role === "ADMIN" && (
              <Link
                href="/admin"
                className="rounded-full px-3.5 py-1 text-xs font-medium text-[#A3A3A3] transition-colors hover:text-[#FAFAFA]"
              >
                Admin Gate
              </Link>
            )}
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
          {/* Page Header */}
          <motion.div
            variants={STAGGER_ITEM}
            className="flex flex-wrap items-end justify-between gap-4"
          >
            <div className="space-y-1">
              <p className="micro-label font-mono text-[#FFD600]">
                PHASE 01 // TENANT &amp; RBAC COMMAND CENTER
              </p>
              <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                Operator Command Console
              </h1>
            </div>
            <p className="tabular-telemetry text-xs text-[#666666]">
              UID: {user.firebaseUid.slice(0, 12)}… · VERIFIED SERVER SESSION
            </p>
          </motion.div>

          {/* Identity + Shop Tenant Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Active User Identity Card */}
            <motion.section
              variants={STAGGER_ITEM}
              className="rounded-xl border border-[#262626] bg-[#111111] p-6 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-dashed border-[#262626] pb-4">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#FFD600]" />
                  <h2 className="micro-label font-mono text-[#A3A3A3]">
                    ACTIVE OPERATOR IDENTITY
                  </h2>
                </div>
                <RoleBadge role={user.role} />
              </div>

              <div className="space-y-1">
                <p className="text-xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  {user.displayName || "Unnamed Operator"}
                </p>
                <p className="font-mono text-xs text-[#A3A3A3]">{user.email}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#262626] bg-[#181818] p-4 font-mono text-xs">
                <div className="space-y-1">
                  <span className="text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                    ONBOARDED
                  </span>
                  <p className="text-[#FAFAFA]">
                    {user.isOnboarded ? "TRUE // ACTIVE" : "PENDING"}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                    JOINED
                  </span>
                  <p className="tabular-telemetry text-[#FAFAFA]">
                    {formatIsoDate(user.createdAt)}
                  </p>
                </div>
                <div className="col-span-2 border-t border-dashed border-[#262626] pt-2.5 flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                    SHOP TENANT ID
                  </span>
                  <span className="tabular-telemetry text-[#A3A3A3]">
                    {user.shopId ?? "GLOBAL // PLATFORM SCOPE"}
                  </span>
                </div>
              </div>
            </motion.section>

            {/* Active Shop Tenant Card OR Admin Portal Card */}
            <motion.section
              variants={STAGGER_ITEM}
              className="rounded-xl border border-[#262626] bg-[#111111] p-6 space-y-5 flex flex-col justify-between"
            >
              {shop ? (
                <>
                  <div className="flex items-center justify-between border-b border-dashed border-[#262626] pb-4">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#FFD600]" />
                      <h2 className="micro-label font-mono text-[#A3A3A3]">
                        ACTIVE SHOP TENANT
                      </h2>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] ${
                        shop.status === "ACTIVE"
                          ? "border border-[#FFD600] bg-[#FFD600]/14 text-[#FFD600]"
                          : "bg-[#FFD600] text-[#000000]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          shop.status === "ACTIVE"
                            ? "bg-[#FFD600]"
                            : "bg-[#000000]"
                        }`}
                      />
                      {shop.status}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <p className="text-xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                      {shop.name}
                    </p>
                    <p className="font-mono text-xs text-[#FFD600]">
                      ordershield/{shop.slug}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 rounded-lg border border-[#262626] bg-[#181818] p-4 font-mono text-xs">
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                        LOW STOCK
                      </span>
                      <p className="tabular-telemetry text-base font-semibold text-[#FAFAFA]">
                        {String(shop.lowStockThreshold).padStart(2, "0")}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                        HIGH RISK COD
                      </span>
                      <p className="tabular-telemetry text-base font-semibold text-[#FFD600]">
                        {shop.highRiskThreshold}/100
                      </p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                        CREATED
                      </span>
                      <p className="tabular-telemetry text-xs text-[#A3A3A3] pt-1">
                        {formatIsoDate(shop.createdAt)}
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between border-b border-dashed border-[#262626] pb-4">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#FFD600]" />
                      <h2 className="micro-label font-mono text-[#A3A3A3]">
                        PLATFORM GOVERNANCE SCOPE
                      </h2>
                    </div>
                    <span className="rounded-full bg-[#FFD600] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#000000]">
                      SUPER ADMIN
                    </span>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                      Global Super Admin Account
                    </p>
                    <p className="text-sm text-[#A3A3A3] leading-relaxed">
                      Your account operates above individual shop tenants. Open
                      the Super Admin Gate to manage platform-level controls and
                      verify admin-only endpoints.
                    </p>
                  </div>

                  <div>
                    <Link
                      href="/admin"
                      className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-5 py-2.5 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90"
                    >
                      Open Super Admin Console
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </div>
                </>
              )}
            </motion.section>
          </div>

          {/* Staff Roster Panel (OWNER with active shop ONLY) */}
          {canManageStaff && (
            <motion.section
              variants={STAGGER_ITEM}
              className="rounded-xl border border-[#262626] bg-[#111111] p-6 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-[#262626] pb-4">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#FFD600]" />
                  <h2 className="micro-label font-mono text-[#A3A3A3]">
                    SHOP STAFF ROSTER // OWNER EXCLUSIVE
                  </h2>
                </div>
                <span className="tabular-telemetry text-xs text-[#666666]">
                  {staffList.length}{" "}
                  {staffList.length === 1 ? "MEMBER" : "MEMBERS"} REGISTERED
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                {/* Roster List */}
                <div className="lg:col-span-3 space-y-3">
                  {staffLoading ? (
                    <div className="rounded-lg border border-[#262626] bg-[#181818] p-5 flex items-center gap-3 font-mono text-xs text-[#A3A3A3]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#FFD600]" />
                      FETCHING TENANT MEMBERS...
                    </div>
                  ) : staffError ? (
                    <div className="rounded-lg border border-[#FFD600] bg-[#FFD600]/10 p-4 text-xs text-[#FAFAFA]">
                      {staffError}
                    </div>
                  ) : staffList.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#262626] bg-[#181818] p-5 text-xs font-mono text-[#666666]">
                      No team members found yet. Invite a staff operator on the
                      right.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#262626] rounded-lg border border-[#262626] bg-[#181818]">
                      {staffList.map((member) => (
                        <div
                          key={member.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-sm font-medium text-[#FAFAFA] truncate">
                              {member.displayName}
                            </p>
                            <p className="font-mono text-xs text-[#A3A3A3] truncate">
                              {member.email}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#666666]">
                              {member.isActivated ? "ACTIVE" : "INVITED"}
                            </span>
                            <RoleBadge role={member.role} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Compact Invite Staff Form */}
                <form
                  onSubmit={handleInviteStaff}
                  className="lg:col-span-2 rounded-lg border border-[#262626] bg-[#181818] p-5 space-y-4"
                >
                  <div className="flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-[#FFD600]" />
                    <h3 className="micro-label font-mono text-[#FAFAFA]">
                      INVITE STAFF OPERATOR
                    </h3>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="micro-label font-mono text-[#A3A3A3]">
                      Display Name
                    </span>
                    <input
                      type="text"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      placeholder="e.g. Tanvir Hasan"
                      required
                      disabled={inviting}
                      className="w-full rounded-lg border border-[#262626] bg-[#111111] px-3 py-2 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="micro-label font-mono text-[#A3A3A3]">
                      Staff Email
                    </span>
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="staff@shop.bd"
                      required
                      disabled={inviting}
                      className="w-full rounded-lg border border-[#262626] bg-[#111111] px-3 py-2 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                    />
                  </label>

                  {inviteFeedback && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                        inviteFeedback.kind === "success"
                          ? "border-[#262626] bg-[#111111] text-[#FAFAFA]"
                          : "border-[#FFD600] bg-[#FFD600]/10 text-[#FAFAFA]"
                      }`}
                    >
                      {inviteFeedback.kind === "success" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#FFD600] shrink-0 mt-0.5" />
                      ) : (
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#FFD600] shrink-0" />
                      )}
                      <span>{inviteFeedback.message}</span>
                    </div>
                  )}

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.985 }}
                    disabled={inviting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FFD600] px-4 py-2.5 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                  >
                    {inviting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Provisioning Seat...
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        Invite Staff Member
                      </>
                    )}
                  </motion.button>
                </form>
              </div>
            </motion.section>
          )}

          {/* Live RBAC Verification Telemetry Card */}
          <motion.section
            variants={STAGGER_ITEM}
            className="rounded-xl border border-[#262626] bg-[#111111] p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-dashed border-[#262626] pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-[#FFD600]" />
                  <h2 className="micro-label font-mono text-[#A3A3A3]">
                    LIVE RBAC VERIFICATION TELEMETRY
                  </h2>
                </div>
                <p className="text-xs text-[#666666]">
                  Exercise real server-side Firebase JWT + MongoDB role guards
                  and inspect the live HTTP status &amp; JSON response.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={probingTarget !== null}
                  onClick={() => {
                    void runRbacProbe("tenant");
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-4 py-2 text-xs font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  {probingTarget === "tenant" && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Test Tenant Scope
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={probingTarget !== null}
                  onClick={() => {
                    void runRbacProbe("admin");
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-[#FFD600] bg-[#181818] px-4 py-2 text-xs font-semibold text-[#FFD600] transition-colors hover:bg-[#FFD600]/14 disabled:opacity-40 cursor-pointer"
                >
                  {probingTarget === "admin" && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Test Super Admin Gate
                </motion.button>
              </div>
            </div>

            {probeResult ? (
              <div className="rounded-lg border border-[#262626] bg-[#181818] overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-[#262626] px-4 py-2.5 font-mono text-xs">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.1em] ${
                        probeResult.ok
                          ? "border border-[#FFD600] bg-[#FFD600]/14 text-[#FFD600]"
                          : "bg-[#FFD600] text-[#000000]"
                      }`}
                    >
                      HTTP {probeResult.status || "ERR"}
                    </span>
                    <span className="text-[#FAFAFA]">
                      GET {probeResult.endpoint}
                    </span>
                  </div>
                  <span className="tabular-telemetry text-[#666666]">
                    {probeResult.latencyMs}ms · {probeResult.timestamp}
                  </span>
                </div>
                <pre className="p-4 overflow-x-auto tabular-telemetry text-xs text-[#FAFAFA] leading-relaxed">
                  {JSON.stringify(probeResult.payload, null, 2)}
                </pre>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#262626] bg-[#181818] px-4 py-6 text-center font-mono text-xs text-[#666666]">
                AWAITING TELEMETRY PROBE — TRIGGER AN ENDPOINT ABOVE TO VERIFY
                SERVER-SIDE RBAC ENFORCEMENT.
              </div>
            )}
          </motion.section>
        </motion.div>
      </main>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute
      requireOnboarded={true}
      allowedRoles={["OWNER", "STAFF", "ADMIN"]}
    >
      <DashboardContent />
    </ProtectedRoute>
  );
}
