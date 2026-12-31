# OrderShield — Persistent Project Memory

## Current Status
- **Active Phase**: Phase 3 — **COMPLETED** (All 3 Mandatory Quality Gates PASSED; awaiting user go-ahead for Phase 4)
- **Last Updated**: 2026-12-31

## Environment Snapshot
- **Workspace**: `ordershield` monorepo root (`client/` + `server/`)
- **OS**: Linux
- **Node.js**: `v26.13.0`
- **npm**: `11.20.0`
- **Git**: `2.56.1`

## Installed Key Dependencies
- **`client/`**:
  - `next`: `^16.5.3` (App Router, Turbopack)
  - `react` / `react-dom`: `^19.3.1`
  - `tailwindcss`: `4.3.3` (`@tailwindcss/turbopack`)
  - `motion`: `^15.1.0` (import from `motion/react`)
  - `firebase`: `^13.5.1` (Auth + FCM)
  - `lucide-react`: `^1.98.0`
- **`server/`**:
  - `express`: `^5.1.0`
  - `mongoose`: `^8.13.2`
  - `zod`: `^3.24.2`
  - `firebase-admin`: `^13.2.0`
  - `@google/genai`: `^1.0.0` (resolved `1.52.0`)
  - `cors`: `^2.8.5`, `dotenv`: `^16.4.7`
  - `typescript`: `^5.8.3`, `tsx`: `^4.19.3`

## Architectural & Design Decisions
1. **Monorepo Layout**: Two top-level packages (`client/` for Next.js App Router on port 3000, `server/` for Express TypeScript API on port 5000) plus root `AGENTS.md`, `.gitignore`, and `docs/`.
2. **Design Accent**: Nothing OS ultra-minimal dark mode (`#000000` canvas, `#111111` cards, `#262626` 1px borders, dot-matrix pattern) using **Plain Yellow (`#FFD600`)** as the primary accent instead of red.
3. **Animation Library**: `motion` package importing from `motion/react`.
4. **AI SDK**: Official Google Gen AI SDK (`@google/genai`) strictly on `server/` so Gemini API keys never reach browser bundles.
5. **Security Posture**: Strict root `.gitignore` + updated `client/.gitignore` (`!.env.example` exception) blocking all `.env*` files and `*firebase-adminsdk*.json` / `*serviceAccount*.json` files while keeping `.env.example` templates tracked with empty values only.
6. **Code Craftsmanship & Workflow**: Maintain senior-level, clean, modular, interview-explainable code (CV/portfolio quality) and coordinate work using a main agent + specialized subagents across phases.
7. **Git Remote**: Connected `origin` to `git@github.com:Arko23/ordershield.git` on branch `main`.

## Verified Gotchas & Notes
- **Next.js 16 typegen**: `client/src/app/layout.tsx` uses `LayoutProps<"/">`, which requires `next build` or `next typegen` to generate `.next/types` before running standalone `npx tsc --noEmit`.
- **`client/.gitignore` override**: `create-next-app` generates `.env*` in `client/.gitignore`, which initially ignored `client/.env.example`. Added `!.env.example` to `client/.gitignore` and verified via `git check-ignore`.

## Phase Log
- **Phase 0 (2026-12-31) — COMPLETE**:
  - Authored `AGENTS.md` and `docs/{PRD,ARCHITECTURE,RULES,DESIGN,TASKS,MEMORY}.md`.
  - Verified `node v26.13.0`, `npm 11.20.0`, `git 2.56.1`.
  - Initialized git repo, root `.gitignore`, `client/.env.example`, and `server/.env.example` (empty values only).
  - Verified `server/` `npm run typecheck`, `npm run build`, `npm run dev` -> `GET http://localhost:5000/health` returned `200 OK` JSON.
  - Verified `client/` `npm run build`, `npx tsc --noEmit`, `npm run dev` -> `GET http://localhost:3000` returned `HTTP 200`.
  - Committed (`896b1c4`) and pushed to `origin/main` after clean security audit.
- **Phase 1 (2026-12-31) — COMPLETE (All 3 Mandatory Quality Gates PASSED)**:
  - **Server (`server/src/`)**: Zod env config (`env.ts`), MongoDB connection (`database.ts`), Firebase Admin singleton (`firebase.ts`), all 6 Mongoose models (`Shop`, `User`, `Product`, `Order`, `FraudBlacklist`, `NotificationLog`), centralized error envelopes (`errorHandler.ts`), `validateBody`, `rateLimit.ts`, auth/RBAC/tenant middleware (`verifyFirebaseToken` with `checkRevoked: true`, `requireAuth`, `requireRole`, `requireTenant`), and `/api/v1/auth/*` endpoints (`sync`, `me`, `onboarding`, `staff`, `rbac-check/tenant`, `rbac-check/admin`).
  - **Client (`client/src/`)**: Nothing OS foundation (`globals.css`, `layout.tsx`, `Providers.tsx` with `MotionConfig reducedMotion="user"`), Firebase Client SDK (`firebase.ts`), typed Bearer API client (`api.ts`), `AuthContext`, `ProtectedRoute`, Phase 1 pages (`/`, `/login`, `/onboarding`, `/dashboard`, `/admin`), and `Cross-Origin-Opener-Policy: same-origin-allow-popups` in `client/next.config.ts` to keep Firebase Google popup flows free of Chrome COOP console errors.
  - **Gate 1 (Senior Code Review)**: `PASS` — 10 initial findings fixed and re-verified (`server` `typecheck`/`build`, `client` `build`/`tsc`/`lint` all 0 errors, 0 warnings; zero `any` casts; 100% Nothing OS `#FFD600` yellow palette with zero red accents).
  - **Gate 2 (Security & RBAC Audit)**: `PASS` — 6 initial findings closed and re-verified (`emailVerified === true` enforced before `ADMIN`/`STAFF` binding, atomic onboarding & staff binding, closed staff-invite email enumeration oracle, per-user rate limit on staff invites, token revocation checks, security headers, `.env`/`.env.local` gitignored, zero secrets).
  - **Gate 3 (Live SQA in External Chrome via `chrome-devtools-mcp`)**: `PASS` — Verified live in user's Chrome across `/` landing, unauthenticated `/dashboard` → `/login` redirect, live Google OAuth sign-in (`POST /api/v1/auth/sync` 200), live Shop Onboarding (`POST /api/v1/auth/onboarding` 201), `/dashboard` `OWNER` tenant workspace, Staff Invite flow (`POST /api/v1/auth/staff` 201 + `INVITED` badge; temp SQA staff cleaned up afterward), Live RBAC telemetry probes (`GET /rbac-check/tenant` → `200`, `GET /rbac-check/admin` → `403 FORBIDDEN`), direct `/admin` navigation (`403 ACCESS RESTRICTED` card), Sign Out flow, responsive desktop (`1920×937`) & mobile (`390×844`, `horizontalOverflow: false`) checks, and zero console/network errors.

- **Phase 2 (2026-12-31) — COMPLETE (All 3 Mandatory Quality Gates PASSED)**:
  - **Server (`server/src/`)**: Reusable atomic `inventoryService.ts` (`RESTOCK`, `DEDUCT`, `LOCK`, `RELEASE`, `COMMIT` via conditional `$gte`/`$lte` + `$inc`, `Number.isSafeInteger`, `MAX_TOTAL_STOCK = 1_000_000`, optional `ClientSession` ready for Phase 3 transactions, single-pipeline tenant `getShopInventorySummary`), `productController.ts` (`.strict()` Zod schemas, ReDoS-safe `escapeRegex`, `.limit(250).lean()`, atomic `reservedStock: 0` delete guard, structured `[inventory]` audit logs), `productRoutes.ts` (`requireAuth`, `requireTenant`, `requireRole`, per-user mutation rate limiting), and `verifyAtomicStock.ts` concurrency stress script.
  - **Client (`client/src/`)**: Persistent Next.js App Router route-group layout `(app)/layout.tsx` + `<AppShell>` with `layoutId="nav-active-pill"` sliding yellow pill nav and `AppRefreshContext`, enhanced `motion.ts` presets, accessible modal hook (`useModalAccessibility.ts` with scroll lock, focus trap, Escape, focus restoration), `AbortController` search cancellation in `api.ts` & `/inventory`, and Nothing OS `/inventory` command center (`InventoryMeter.tsx`, `ProductFormModal.tsx`, `StockAdjustModal.tsx`, `(app)/inventory/page.tsx`).
  - **Concurrency Proof**: `npx tsx src/scripts/verifyAtomicStock.ts` against live MongoDB — 20 concurrent `LOCK`s on 5 units → exactly 5 succeeded, 15 rejected (`409 INSUFFICIENT_STOCK`), DB = `{ availableStock: 0, reservedStock: 5 }`; 10 concurrent `RELEASE`s → exactly 5 succeeded, 5 rejected (`409 INSUFFICIENT_RESERVED_STOCK`), DB = `{ availableStock: 5, reservedStock: 0 }`.
  - **Gate 1 (Senior Code Review)**: `PASS` — 3 medium + 5 low findings fixed and re-verified (`server` `typecheck`/`build`, `client` `build`/`tsc`/`lint` 0 errors, 0 warnings; zero red accents).
  - **Gate 2 (Security & Concurrency Audit)**: `PASS` — strict tenant isolation, RBAC, atomic mutations, mass-assignment rejection, `.strict()` schemas, rate limiting, zero secret leaks.
  - **Gate 3 (Live Chrome SQA via `chrome-devtools-mcp`)**: `PASS` — verified `/inventory` unauth redirect, Email/Password sign-up + onboarding, persistent `<AppShell>` `Dashboard` ↔ `Inventory` sliding pill transition, SKU creation (`HD-BLK-XL`, `৳1,450.5`), atomic `LOCK × 3` triggering `#FFD600` `LOW STOCK` alert & focus restoration, `409 RESERVED_STOCK_ACTIVE` delete protection, mobile (`390×844`, `horizontalOverflow: false`) responsiveness, zero console errors, and clean teardown of temporary SQA account/shop/SKU.

- **Phase 3 (2026-12-31) — COMPLETE (All 3 Mandatory Quality Gates PASSED)**:
  - **Server (`server/src/`)**: Shared BD phone normalizer (`utils/phone.ts` supporting ASCII + Bengali numerals `০-৯` + `+88`/`0088`/`88` prefixes), shared `escapeRegex` (`utils/common.ts`), transactional `orderService.ts` (Stripe-style SHA-256 `idempotencyRequestHash` payload fingerprinting rejecting key reuse with different payloads via `409 IDEMPOTENCY_KEY_MISMATCH`, canonical lowercase ObjectId consolidation + ASCII lock-order sorting, reusing `inventoryService.ts` atomic lock/commit/release inside MongoDB transactions, single-pipeline tenant `getShopOrderSummary`), `orderController.ts` (`Idempotency-Key` validation, `Idempotent-Replay` header exposed via CORS, `.strict()` Zod schemas, `.limit(250).lean()`), `orderRoutes.ts` (`requireAuth`, `requireRole("OWNER", "STAFF")`, `requireTenant`, read & write rate limiters), eager cold-start `Model.init()` in `index.ts`, and `verifyOrderConcurrency.ts` 6-scenario distributed-systems verification suite.
  - **Client (`client/src/`)**: Added `Orders` sliding-pill tab to persistent `<AppShell>` + quick-action card on `/dashboard`, `types/order.ts`, `api.ts` order methods, `OrderStatusBadge.tsx`, `CreateOrderModal.tsx` (stable `Idempotency-Key` telemetry + `IDEMPOTENCY_KEY_MISMATCH` recovery + 1:1 Bengali/ASCII BD phone preview + live active-SKU cart), and `(app)/orders/page.tsx` (4-card KPI telemetry, `AbortController` debounced search/filters, synchronous `inFlightTransitionsRef` double-click guard, `409`/`404` auto-reconcile, one-click lifecycle transitions).
  - **Live MongoDB Concurrency & Idempotency Proofs (`npx tsx src/scripts/verifyOrderConcurrency.ts`)**:
    - 10-way concurrent identical `Idempotency-Key` creates → 1 fresh + 9 replays, 1 Order, single stock lock.
    - 12-way concurrent oversell race against 4 units → 4 created + 8 rejected (`409 INSUFFICIENT_STOCK`), zero oversell.
    - Simultaneous `DELIVERED` vs `RETURNED` and 5-way `CANCELLED` races → exactly 1 winner, losers `409 INVALID_ORDER_TRANSITION`, zero stock drift.
    - Payload mismatch (`409 IDEMPOTENCY_KEY_MISMATCH`), mixed-case `productId` consolidation, Bengali phone normalization, and multi-item partial-failure transaction rollback all verified PASS.
  - **Gate 1 (Senior Code Review)**: `PASS` — 1 high, 3 medium, 2 low findings resolved and re-verified (`server` `typecheck`/`build`, `client` `build`/`tsc`/`lint` 0 errors, 0 warnings; zero red accents).
  - **Gate 2 (Security & Concurrency Audit)**: `PASS` — all 4 findings resolved and re-verified; `.env`/`.env.local` confirmed gitignored.
  - **Gate 3 (Live Chrome SQA via `chrome-devtools-mcp`)**: `PASS` — verified `/orders` unauth redirect, onboarding, persistent 3-tab `<AppShell>`, Bengali-digit order creation (`০১৭১১-৫৫৫৬৬৬` → `01711555666`), full lifecycle `PENDING → CONFIRMED → PACKED → SHIPPED → DELIVERED` (`COMMITTED`), live `/inventory` reflecting exact committed stock (`AVAIL 03 / RES 00`, `LOW STOCK`), mobile (`390×844`, `horizontalOverflow: false`), zero console errors, and clean teardown of temporary SQA data.

## Next Phase Entry Checklist (Phase 4)
- Implement COD Fraud-Risk Scoring service (`server/src/services/fraudService.ts`) combining normalized BD phone, Global Fraud Blacklist (`FraudBlacklist`), cross-shop/shop-local `RETURNED`/`CANCELLED` history, and order/address heuristics (`0–100` score + `LOW`/`MEDIUM`/`HIGH` tier + `fraudSignals[]`).
- Integrate real-time fraud scoring into `createOrderAtomically` and expose `POST /api/v1/fraud/check` preview endpoint.
- Implement `/api/v1/admin/*` (`ADMIN`-only) endpoints for Shop Management (list/approve/suspend) and Global Fraud Blacklist CRUD.
- Build `/admin` Super Admin Nothing OS dashboard UI and surface COD Fraud Risk badges & signals across `/orders` and `CreateOrderModal`.
