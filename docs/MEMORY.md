# OrderShield — Persistent Project Memory

## Current Status
- **Active Phase**: Phase 2 — **COMPLETED** (All 3 Mandatory Quality Gates PASSED; awaiting user go-ahead for Phase 3)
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

## Next Phase Entry Checklist (Phase 3)
- Implement `POST /api/v1/orders` with `Idempotency-Key` deduplication (`{ shopId, idempotencyKey }` unique index) and atomic multi-item `availableStock -> reservedStock` locking reusing `inventoryService.ts`.
- Implement Order Lifecycle state machine (`PENDING`, `CONFIRMED`, `PACKED`, `SHIPPED`, `DELIVERED`, `CANCELLED`, `RETURNED`) with atomic stock commit (`DELIVERED`) and release (`CANCELLED`/`RETURNED`, guarded by `stockState: "LOCKED"`).
- Build `/orders` Nothing OS UI (Order list, status progression controls, idempotent manual order creation modal) and add `Orders` tab to `<AppShell>`.
