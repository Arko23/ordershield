# OrderShield — Persistent Project Memory

## Current Status
- **Active Phase**: Phase 1 — **COMPLETED** (All 3 Mandatory Quality Gates PASSED; awaiting user go-ahead for Phase 2)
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

## Next Phase Entry Checklist (Phase 2)
- Implement full Nothing OS authenticated App Shell with sliding pill navigation (`layoutId`) and role-aware links (including `/admin` for `ADMIN`).
- Implement `/api/v1/products` CRUD & atomic stock adjustment endpoints in `server/` (`$gte` + `$inc` atomic patterns only).
- Build `/inventory` UI with dual `availableStock` / `reservedStock` telemetry meters and low-stock `#FFD600` alerts.
