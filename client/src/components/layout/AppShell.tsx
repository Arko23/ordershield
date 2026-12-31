"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Boxes,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { BrandMark, RoleBadge } from "@/components/ui/BrandMark";
import { useAuth } from "@/context/AuthContext";
import { NAV_PILL_SPRING } from "@/lib/motion";

export type AppRefreshHandler = () => Promise<void> | void;

interface AppRefreshContextValue {
  registerRefreshHandler: (handler: AppRefreshHandler) => () => void;
}

const AppRefreshContext = createContext<AppRefreshContextValue | null>(null);

/**
 * Registers a page-level refresh callback with the persistent `<AppShell>` header.
 * Whenever the operator triggers Refresh Session, both `refreshSession()` and
 * all active page refresh handlers execute safely.
 */
export function useRegisterRefreshHandler(handler?: AppRefreshHandler): void {
  const context = useContext(AppRefreshContext);
  const handlerRef = useRef<AppRefreshHandler | undefined>(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!context) {
      return;
    }

    return context.registerRefreshHandler(() => handlerRef.current?.());
  }, [context]);
}

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface AppShellProps {
  children: ReactNode;
  /**
   * Optional direct refresh hook (pages inside `(app)/layout.tsx` should prefer
   * `useRegisterRefreshHandler`).
   */
  onRefresh?: AppRefreshHandler;
}

function isRouteActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children, onRefresh }: AppShellProps) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const { user, shop, loading, signOut, refreshSession } = useAuth();

  const [refreshing, setRefreshing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const refreshHandlersRef = useRef<Set<AppRefreshHandler>>(new Set());
  const onRefreshPropRef = useRef<AppRefreshHandler | undefined>(onRefresh);

  useEffect(() => {
    onRefreshPropRef.current = onRefresh;
  }, [onRefresh]);

  const registerRefreshHandler = useCallback((handler: AppRefreshHandler) => {
    refreshHandlersRef.current.add(handler);
    return () => {
      refreshHandlersRef.current.delete(handler);
    };
  }, []);

  const refreshContextValue = useMemo<AppRefreshContextValue>(
    () => ({ registerRefreshHandler }),
    [registerRefreshHandler]
  );

  const navItems = useMemo<NavItem[]>(() => {
    if (!user) {
      return [];
    }

    const items: NavItem[] = [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
      },
    ];

    if ((user.role === "OWNER" || user.role === "STAFF") && shop) {
      items.push(
        {
          label: "Orders",
          href: "/orders",
          icon: ClipboardList,
        },
        {
          label: "Inventory",
          href: "/inventory",
          icon: Boxes,
        }
      );
    }

    if (user.role === "ADMIN") {
      items.push({
        label: "Admin",
        href: "/admin",
        icon: ShieldCheck,
      });
    }

    return items;
  }, [user, shop]);

  async function handleRefresh() {
    if (refreshing) {
      return;
    }

    setRefreshing(true);
    try {
      await refreshSession();
      const handlers: AppRefreshHandler[] = [
        ...(onRefreshPropRef.current ? [onRefreshPropRef.current] : []),
        ...Array.from(refreshHandlersRef.current),
      ];
      await Promise.allSettled(
        handlers.map((fn) => Promise.resolve().then(() => fn()))
      );
    } catch {
      // Session sync errors are captured and surfaced by AuthContext.
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) {
      return;
    }

    setSigningOut(true);
    try {
      await signOut();
    } catch {
      // Route back to the auth gate even if remote sign-out encounters an error.
    } finally {
      setSigningOut(false);
      router.replace("/login");
    }
  }

  const needsOnboarding = Boolean(
    user && user.role !== "ADMIN" && !user.isOnboarded
  );
  const isRouteRoleMismatch = Boolean(
    user &&
      ((isRouteActive(pathname, "/admin") && user.role !== "ADMIN") ||
        ((isRouteActive(pathname, "/inventory") ||
          isRouteActive(pathname, "/orders")) &&
          user.role === "ADMIN"))
  );

  const showShellChrome = Boolean(
    user && !loading && !needsOnboarding && !isRouteRoleMismatch
  );

  if (!showShellChrome) {
    return (
      <AppRefreshContext.Provider value={refreshContextValue}>
        {children}
      </AppRefreshContext.Provider>
    );
  }

  const brandHref = user?.role === "ADMIN" ? "/admin" : "/dashboard";

  return (
    <AppRefreshContext.Provider value={refreshContextValue}>
      <div className="min-h-screen bg-dot-matrix flex flex-col overflow-x-clip">
        <header className="sticky top-0 z-30 w-full border-b border-[#262626] bg-[#000000]/90 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 md:grid md:grid-cols-[1fr_auto_1fr]">
            {/* Left: BrandMark + Active Tenant Slug */}
            <div className="flex items-center gap-3 min-w-0 justify-self-start">
              <BrandMark href={brandHref} />
              {shop && (
                <span
                  title={`${shop.name} (/${shop.slug})`}
                  className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-[#262626] bg-[#111111] px-2.5 py-0.5 font-mono text-[11px] text-[#A3A3A3] max-w-[180px]"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFD600]" />
                  <span className="truncate">/{shop.slug}</span>
                </span>
              )}
            </div>

            {/* Center: Desktop Sliding Pill Navigation */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1 rounded-full border border-[#262626] bg-[#111111] p-1 justify-self-center"
            >
              {navItems.map((item) => {
                const active = isRouteActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[#FFD600] ${
                      active
                        ? "font-semibold text-[#000000]"
                        : "font-medium text-[#A3A3A3] hover:text-[#FAFAFA]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-active-pill"
                        transition={NAV_PILL_SPRING}
                        className="absolute inset-0 rounded-full bg-[#FFD600]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                    <span className="relative z-10">{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Right: Role Badge, Refresh Session, Sign Out */}
            <div className="flex items-center gap-2 sm:gap-2.5 justify-self-end shrink-0">
              {user && <RoleBadge role={user.role} />}

              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  void handleRefresh();
                }}
                disabled={refreshing || signingOut}
                aria-label="Refresh verified session"
                title="Refresh verified session"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#262626] bg-[#111111] text-[#A3A3A3] transition-colors hover:border-[#404040] hover:text-[#FAFAFA] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    refreshing ? "animate-spin text-[#FFD600]" : ""
                  }`}
                />
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  void handleSignOut();
                }}
                disabled={signingOut}
                aria-label="Sign Out"
                title="Sign Out"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#262626] bg-[#111111] px-2.5 sm:px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] text-[#FAFAFA] transition-colors hover:border-[#404040] disabled:opacity-50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 text-[#FFD600]" />
                <span className="hidden sm:inline">Sign Out</span>
              </motion.button>
            </div>
          </div>

          {/* Mobile Sliding Pill Navigation Strip */}
          {navItems.length > 0 && (
            <div className="md:hidden border-t border-[#262626] bg-[#000000]/95 px-4 py-2">
              <nav
                aria-label="Mobile navigation"
                className="flex w-full items-center gap-1 rounded-full border border-[#262626] bg-[#111111] p-1"
              >
                {navItems.map((item) => {
                  const active = isRouteActive(pathname, item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex flex-1 min-w-0 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors ${
                        active
                          ? "font-semibold text-[#000000]"
                          : "font-medium text-[#A3A3A3] hover:text-[#FAFAFA]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="nav-active-pill-mobile"
                          transition={NAV_PILL_SPRING}
                          className="absolute inset-0 rounded-full bg-[#FFD600]"
                          aria-hidden="true"
                        />
                      )}
                      <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                      <span className="relative z-10 truncate">
                        {item.label}
                      </span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          )}
        </header>

        <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 sm:py-10">
          {children}
        </main>
      </div>
    </AppRefreshContext.Provider>
  );
}
