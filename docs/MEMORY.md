# OrderShield — Persistent Project Memory

## Current Status
- **Active Phase**: Phase 0 — **COMPLETED** (Awaiting user go-ahead for Phase 1)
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
  - Stopped before Phase 1 awaiting user confirmation.

## Next Phase Entry Checklist (Phase 1)
- Confirm MongoDB URI and Firebase project credentials (placed only in local untracked `.env` / `client/.env.local`) when ready to test live auth & DB connections.
- Implement Zod env config, MongoDB connection, Mongoose models (`Shop`, `User`, `Product`, `Order`, `FraudBlacklist`, `NotificationLog`), Firebase Admin auth + RBAC middleware, and Client Firebase Auth + Onboarding.
