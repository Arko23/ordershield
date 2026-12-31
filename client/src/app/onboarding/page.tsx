"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowRight,
  Building2,
  Loader2,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { BrandMark, RoleBadge } from "@/components/ui/BrandMark";
import { useAuth } from "@/context/AuthContext";
import { ApiError, completeOnboarding } from "@/lib/api";
import { CARD_ENTRANCE } from "@/lib/motion";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function slugifyShopName(input: string): string {
  const normalized = input
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  return normalized.length >= 2 ? normalized : "";
}

function OnboardingContent() {
  const router = useRouter();
  const { user, setSession, signOut } = useAuth();

  const [shopName, setShopName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [lowStockThreshold, setLowStockThreshold] = useState<string>("5");
  const [highRiskThreshold, setHighRiskThreshold] = useState<string>("70");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }
    if (user.role === "ADMIN") {
      router.replace("/admin");
      return;
    }
    if (user.isOnboarded) {
      router.replace("/dashboard");
    }
  }, [user, router]);

  function handleShopNameChange(nextValue: string) {
    setShopName(nextValue);
    if (!slugEditedManually) {
      setSlug(slugifyShopName(nextValue));
    }
  }

  function handleSlugChange(nextValue: string) {
    setSlugEditedManually(true);
    setSlug(
      nextValue
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/-+/g, "-")
        .slice(0, 60)
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = shopName.trim();
    if (trimmedName.length < 2) {
      setErrorMessage("Shop name must be at least 2 characters.");
      return;
    }

    const trimmedSlug = slug.trim();
    if (slugEditedManually && trimmedSlug.length > 0) {
      if (
        trimmedSlug.length < 2 ||
        trimmedSlug.length > 60 ||
        !SLUG_PATTERN.test(trimmedSlug)
      ) {
        setErrorMessage(
          "Shop slug must be 2–60 characters using lowercase letters, numbers, and single hyphens (or leave blank to auto-generate)."
        );
        return;
      }
    }

    const parsedLowStock = Number(lowStockThreshold);
    const parsedHighRisk = Number(highRiskThreshold);

    if (
      !Number.isInteger(parsedLowStock) ||
      parsedLowStock < 1 ||
      parsedLowStock > 1000
    ) {
      setErrorMessage(
        "Low stock threshold must be a whole number between 1 and 1000."
      );
      return;
    }

    if (
      !Number.isInteger(parsedHighRisk) ||
      parsedHighRisk < 10 ||
      parsedHighRisk > 100
    ) {
      setErrorMessage(
        "High-risk COD threshold must be a whole number between 10 and 100."
      );
      return;
    }

    setSubmitting(true);
    try {
      const normalizedSlug =
        trimmedSlug.length >= 2 && SLUG_PATTERN.test(trimmedSlug)
          ? trimmedSlug
          : "";

      const session = await completeOnboarding({
        shopName: trimmedName,
        ...(normalizedSlug ? { slug: normalizedSlug } : {}),
        lowStockThreshold: parsedLowStock,
        highRiskThreshold: parsedHighRisk,
      });

      setSession(session);
      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Failed to create your shop workspace.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!user || user.role === "ADMIN" || user.isOnboarded) {
    return null;
  }

  return (
    <div className="min-h-screen bg-dot-matrix flex flex-col">
      <header className="w-full border-b border-[#262626] bg-[#000000]/80 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <BrandMark href="/" />
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline font-mono text-xs text-[#A3A3A3]">
              {user.email}
            </span>
            <RoleBadge role={user.role} />
            <button
              type="button"
              onClick={() => {
                void signOut().then(() => router.replace("/login"));
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#262626] bg-[#111111] px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <motion.div
          variants={CARD_ENTRANCE}
          initial="hidden"
          animate="visible"
          className="w-full max-w-lg rounded-xl border border-[#262626] bg-[#111111] p-7 sm:p-9 space-y-6"
        >
          <div className="space-y-2 border-b border-dashed border-[#262626] pb-5">
            <div className="flex items-center justify-between">
              <span className="micro-label font-mono text-[#FFD600]">
                STEP 01 // TENANT PROVISIONING
              </span>
              <span className="tabular-telemetry text-[11px] text-[#666666]">
                ISOLATED SHOP DB
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#FAFAFA]">
              Initialize your F-Commerce shop
            </h1>
            <p className="text-sm text-[#A3A3A3]">
              Configure your tenant slug and default risk &amp; inventory
              thresholds. All products, orders, and staff seats will be strictly
              scoped to this shop.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <label className="block space-y-1.5">
              <span className="micro-label font-mono text-[#A3A3A3]">
                Shop Name
              </span>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#666666]" />
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => handleShopNameChange(e.target.value)}
                  placeholder="e.g. Dhaka Streetwear Co."
                  required
                  minLength={2}
                  maxLength={80}
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#262626] bg-[#181818] py-2.5 pl-10 pr-3.5 text-sm text-[#FAFAFA] placeholder:text-[#666666] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="micro-label font-mono text-[#A3A3A3]">
                  Shop Slug (Optional)
                </span>
                <span className="font-mono text-[11px] text-[#666666]">
                  2–60 chars · auto if blank
                </span>
              </div>
              <div className="flex items-center rounded-lg border border-[#262626] bg-[#181818] transition-colors focus-within:border-[#FFD600]">
                <span className="pl-3.5 pr-1 font-mono text-xs text-[#666666] select-none">
                  ordershield/
                </span>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  placeholder="auto-generated-if-blank"
                  maxLength={60}
                  disabled={submitting}
                  className="w-full bg-transparent py-2.5 pr-3.5 font-mono text-sm text-[#FFD600] placeholder:text-[#666666] outline-none disabled:opacity-50"
                />
              </div>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <label className="block space-y-1.5">
                <span className="micro-label font-mono text-[#A3A3A3] flex items-center gap-1.5">
                  <SlidersHorizontal className="h-3 w-3 text-[#FFD600]" />
                  Low Stock Alert
                </span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3.5 py-2.5 tabular-telemetry text-sm text-[#FAFAFA] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                />
                <span className="block text-[11px] text-[#666666]">
                  1–1000 units (default 5)
                </span>
              </label>

              <label className="block space-y-1.5">
                <span className="micro-label font-mono text-[#A3A3A3] flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3 text-[#FFD600]" />
                  High Risk COD
                </span>
                <input
                  type="number"
                  min={10}
                  max={100}
                  step={1}
                  value={highRiskThreshold}
                  onChange={(e) => setHighRiskThreshold(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#262626] bg-[#181818] px-3.5 py-2.5 tabular-telemetry text-sm text-[#FAFAFA] outline-none transition-colors focus:border-[#FFD600] disabled:opacity-50"
                />
                <span className="block text-[11px] text-[#666666]">
                  10–100 score (default 70)
                </span>
              </label>
            </div>

            {errorMessage && (
              <div className="rounded-lg border border-[#FFD600] bg-[#FFD600]/10 px-3.5 py-2.5 flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#FFD600] shrink-0" />
                <p className="text-xs text-[#FAFAFA] leading-relaxed">
                  {errorMessage}
                </p>
              </div>
            )}

            <motion.button
              type="submit"
              whileTap={{ scale: 0.985 }}
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FFD600] px-5 py-3 text-sm font-semibold text-[#000000] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Provisioning Shop Tenant...
                </>
              ) : (
                <>
                  Launch Shop Workspace
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </motion.button>
          </form>
        </motion.div>
      </main>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <ProtectedRoute requireOnboarded={false}>
      <OnboardingContent />
    </ProtectedRoute>
  );
}
