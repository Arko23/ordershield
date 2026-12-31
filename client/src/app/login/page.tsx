"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  User,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { BrandMark } from "@/components/ui/BrandMark";
import { CARD_ENTRANCE, TACTILE_SPRING } from "@/lib/motion";

type AuthMode = "signin" | "signup";

function GoogleMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="none"
    >
      <path
        d="M21.805 10.023H12.2v4.11h5.525c-.24 1.32-.98 2.44-2.09 3.19v2.65h3.38c1.98-1.82 3.12-4.51 3.12-7.68 0-.77-.07-1.52-.33-2.27Z"
        fill="#FAFAFA"
      />
      <path
        d="M12.2 22c2.83 0 5.21-.94 6.95-2.54l-3.38-2.65c-.94.63-2.14 1.01-3.57 1.01-2.75 0-5.08-1.86-5.91-4.35H2.8v2.73C4.53 19.65 8.08 22 12.2 22Z"
        fill="#A3A3A3"
      />
      <path
        d="M6.29 13.47a6.03 6.03 0 0 1 0-3.84V6.9H2.8a10.01 10.01 0 0 0 0 9.3l3.49-2.73Z"
        fill="#FFD600"
      />
      <path
        d="M12.2 5.28c1.54 0 2.92.53 4.01 1.57l3.01-3.01C17.4 2.13 15.03 1.1 12.2 1.1 8.08 1.1 4.53 3.45 2.8 6.9l3.49 2.73c.83-2.49 3.16-4.35 5.91-4.35Z"
        fill="#FAFAFA"
      />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const {
    firebaseUser,
    user,
    loading,
    syncError,
    syncErrorCode,
    firebaseReady,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    refreshSession,
    resendVerificationEmail,
    signOut,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [verifyingSync, setVerifyingSync] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !user) {
      return;
    }

    if (user.role === "ADMIN") {
      router.replace("/admin");
    } else if (user.isOnboarded) {
      router.replace("/dashboard");
    } else {
      router.replace("/onboarding");
    }
  }, [loading, user, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setVerificationNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Email and password are required.");
      return;
    }

    if (mode === "signup" && displayName.trim().length < 2) {
      setErrorMessage("Enter your display name (at least 2 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const session =
        mode === "signin"
          ? await signInWithEmail(trimmedEmail, password)
          : await signUpWithEmail(displayName.trim(), trimmedEmail, password);

      if (session) {
        if (session.user.role === "ADMIN") {
          router.replace("/admin");
        } else if (session.user.isOnboarded) {
          router.replace("/dashboard");
        } else {
          router.replace("/onboarding");
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Authentication failed."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setErrorMessage(null);
    setVerificationNotice(null);
    setGoogleLoading(true);
    try {
      const session = await signInWithGoogle();
      if (session) {
        if (session.user.role === "ADMIN") {
          router.replace("/admin");
        } else if (session.user.isOnboarded) {
          router.replace("/dashboard");
        } else {
          router.replace("/onboarding");
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Google authentication failed."
      );
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleRetryAfterVerify() {
    setVerifyingSync(true);
    setVerificationNotice(null);
    try {
      const session = await refreshSession();
      if (session) {
        if (session.user.role === "ADMIN") {
          router.replace("/admin");
        } else if (session.user.isOnboarded) {
          router.replace("/dashboard");
        } else {
          router.replace("/onboarding");
        }
      }
    } finally {
      setVerifyingSync(false);
    }
  }

  async function handleResendVerification() {
    setResendingEmail(true);
    setVerificationNotice(null);
    try {
      await resendVerificationEmail();
      setVerificationNotice(
        `Fresh verification link sent to ${firebaseUser?.email ?? "your email"}.`
      );
    } catch (err) {
      setVerificationNotice(
        err instanceof Error
          ? err.message
          : "Unable to resend verification email right now."
      );
    } finally {
      setResendingEmail(false);
    }
  }

  const requiresEmailVerification = Boolean(
    firebaseUser && !user && syncErrorCode === "EMAIL_VERIFICATION_REQUIRED"
  );
  const activeError = requiresEmailVerification
    ? null
    : (errorMessage ?? syncError);
  const isBusy = submitting || googleLoading;

  return (
    <div className="min-h-screen bg-dot-matrix flex flex-col">
      <header className="w-full border-b border-[#262626] bg-[#000000]/80 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <BrandMark href="/" />
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#666666]">
            AUTH GATE // FIREBASE + RBAC
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <motion.div
          variants={CARD_ENTRANCE}
          initial="hidden"
          animate="visible"
          className="w-full max-w-md rounded-xl border border-[#262626] bg-[#111111] p-7 sm:p-8 space-y-6"
        >
          {requiresEmailVerification ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-dashed border-[#262626] pb-4">
                <span className="inline-flex items-center gap-2 rounded-full bg-[#FFD600] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#000000]">
                  <MailCheck className="h-3.5 w-3.5" />
                  EMAIL VERIFICATION REQUIRED
                </span>
                <span className="font-mono text-xs text-[#666666]">VERIFY</span>
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  Check your inbox to continue
                </h1>
                <p className="text-sm text-[#A3A3A3] leading-relaxed">
                  We sent a verification link to{" "}
                  <span className="font-mono text-[#FFD600]">
                    {firebaseUser?.email}
                  </span>
                  . Verify your email address, then click below to sync your
                  operator role.
                </p>
              </div>

              {verificationNotice && (
                <div className="rounded-lg border border-[#262626] bg-[#181818] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#FAFAFA]">
                  <CheckCircle2 className="h-4 w-4 text-[#FFD600] shrink-0 mt-0.5" />
                  <span>{verificationNotice}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  disabled={verifyingSync || resendingEmail}
                  onClick={() => {
                    void handleRetryAfterVerify();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FFD600] px-5 py-3 text-sm font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  {verifyingSync ? (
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
                    disabled={verifyingSync || resendingEmail}
                    onClick={() => {
                      void handleResendVerification();
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-[#FFD600] bg-[#181818] px-4 py-2.5 text-xs font-semibold text-[#FFD600] transition-colors hover:bg-[#FFD600]/14 disabled:opacity-40 cursor-pointer"
                  >
                    {resendingEmail && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Resend Email
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    disabled={verifyingSync || resendingEmail}
                    onClick={() => {
                      void signOut();
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-[#262626] bg-[#181818] px-4 py-2.5 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#404040] disabled:opacity-40 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </motion.button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="micro-label font-mono text-[#FFD600]">
                    OPERATOR ACCESS
                  </span>
                  <span className="tabular-telemetry text-[11px] text-[#666666]">
                    {mode === "signin" ? "MODE 01" : "MODE 02"}
                  </span>
                </div>
                <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  {mode === "signin"
                    ? "Sign in to OrderShield"
                    : "Create operator account"}
                </h1>
                <p className="text-sm text-[#A3A3A3]">
                  {mode === "signin"
                    ? "Authenticate to access your shop console or Super Admin gate."
                    : "Register as a new shop owner or activate an invited staff seat."}
                </p>
              </div>

              {!firebaseReady && (
                <div className="rounded-lg border border-[#FFD600] bg-[#FFD600]/10 p-4 flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 text-[#FFD600] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#FFD600]">
                      FIREBASE CONFIG MISSING
                    </p>
                    <p className="text-xs text-[#FAFAFA] leading-relaxed">
                      Populate{" "}
                      <span className="font-mono">NEXT_PUBLIC_FIREBASE_*</span>{" "}
                      environment variables in{" "}
                      <span className="font-mono">client/.env.local</span> and
                      restart the Next.js server to enable sign-in.
                    </p>
                  </div>
                </div>
              )}

              {/* Sliding Pill Auth Mode Toggle */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 rounded-full border border-[#262626] bg-[#181818] p-1"
              >
                {(
                  [
                    { id: "signin", label: "Sign In" },
                    { id: "signup", label: "Create Account" },
                  ] as const
                ).map((tab) => {
                  const active = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setMode(tab.id);
                        setErrorMessage(null);
                      }}
                      className={`relative rounded-full py-2 text-xs font-semibold tracking-wide transition-colors cursor-pointer ${
                        active
                          ? "text-[#000000]"
                          : "text-[#A3A3A3] hover:text-[#FAFAFA]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="auth-mode-pill"
                          transition={TACTILE_SPRING}
                          className="absolute inset-0 rounded-full bg-[#FFD600]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <AnimatePresence initial={false} mode="popLayout">
                  {mode === "signup" && (
                    <motion.div
                      key="display-name-field"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={TACTILE_SPRING}
                      className="overflow-hidden"
                    >
                      <label className="block space-y-1.5 pb-0.5">
                        <span className="micro-label font-mono text-[#A3A3A3]">
                          Display Name
                        </span>
                        <div className="relative">
                          <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#666666]" />
                          <input
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="e.g. Rafiq Ahmed"
                            autoComplete="name"
                            disabled={isBusy || !firebaseReady}
                            className="w-full rounded-lg border border-[#262626] bg-[#181818] py-2.5 pl-10 pr-3.5 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                          />
                        </div>
                      </label>
                    </motion.div>
                  )}
                </AnimatePresence>

                <label className="block space-y-1.5">
                  <span className="micro-label font-mono text-[#A3A3A3]">
                    Email Address
                  </span>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#666666]" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="operator@shop.bd"
                      autoComplete="email"
                      required
                      disabled={isBusy || !firebaseReady}
                      className="w-full rounded-lg border border-[#262626] bg-[#181818] py-2.5 pl-10 pr-3.5 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                    />
                  </div>
                </label>

                <label className="block space-y-1.5">
                  <span className="micro-label font-mono text-[#A3A3A3]">
                    Password
                  </span>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#666666]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      autoComplete={
                        mode === "signin" ? "current-password" : "new-password"
                      }
                      required
                      minLength={6}
                      disabled={isBusy || !firebaseReady}
                      className="w-full rounded-lg border border-[#262626] bg-[#181818] py-2.5 pl-10 pr-10 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666] transition-colors hover:text-[#FAFAFA] cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </label>

                {activeError && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-lg border border-[#FFD600] bg-[#FFD600]/10 px-3.5 py-2.5 flex items-start gap-2.5"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#FFD600] shrink-0" />
                    <p className="text-xs text-[#FAFAFA] leading-relaxed">
                      {activeError}
                    </p>
                  </motion.div>
                )}

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.985 }}
                  disabled={isBusy || !firebaseReady}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FFD600] px-5 py-3 text-sm font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {mode === "signin"
                        ? "Authenticating..."
                        : "Creating Account..."}
                    </>
                  ) : (
                    <>
                      {mode === "signin" ? "Sign In" : "Create Account"}
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </motion.button>
              </form>

              <div className="relative flex items-center justify-center py-1">
                <div className="w-full border-t border-dashed border-[#262626]" />
                <span className="absolute bg-[#111111] px-3 font-mono text-[10px] uppercase tracking-[0.16em] text-[#666666]">
                  OR
                </span>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.985 }}
                onClick={() => {
                  void handleGoogleSignIn();
                }}
                disabled={isBusy || !firebaseReady}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-full border border-[#262626] bg-[#181818] px-5 py-3 text-sm font-medium text-[#FAFAFA] transition-colors hover:border-[#404040] disabled:opacity-40 cursor-pointer"
              >
                {googleLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#FFD600]" />
                    Connecting Google...
                  </>
                ) : (
                  <>
                    <GoogleMark />
                    Continue with Google
                  </>
                )}
              </motion.button>
            </>
          )}
        </motion.div>
      </main>
    </div>
  );
}
