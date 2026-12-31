# OrderShield — Phased Execution Plan & Task Tracker

> **Strict Rule**: Work strictly ONE phase at a time. Complete all checks, update `docs/TASKS.md` and `docs/MEMORY.md`, then STOP and wait for user approval before starting the next phase.

---

## Phase 0: Foundation, Docs & Monorepo Scaffold
- [x] Create `AGENTS.md` and `docs/` (`PRD.md`, `ARCHITECTURE.md`, `RULES.md`, `DESIGN.md`, `TASKS.md`, `MEMORY.md`)
- [x] Verify `node`, `npm`, and `git` are installed
- [x] Initialize root `.gitignore` (blocking `.env*`, `*firebase-adminsdk*.json`, `*serviceAccount*.json`, `node_modules/`, `.next/`, `dist/`)
- [x] Scaffold `client/` (Next.js App Router, TypeScript, Tailwind CSS, `motion`, `firebase`, `lucide-react`) + `client/.env.example`
- [x] Scaffold `server/` (Express.js, TypeScript, `mongoose`, `zod`, `firebase-admin`, `@google/genai`, `cors`, `dotenv`) with `GET /health` on port 5000 + `server/.env.example`
- [x] Verify `client/` (port 3000) and `server/` (port 5000 `/health`) build/typecheck and start cleanly
- [x] Update `docs/TASKS.md` and `docs/MEMORY.md`, then STOP

---

## Phase 1: Auth, Multi-Tenant Models & RBAC
- [x] Implement Zod env config & MongoDB Mongoose connection in `server/`
- [x] Create Mongoose models: `Shop`, `User`, `Product`, `Order`, `FraudBlacklist`, `NotificationLog`
- [x] Configure `firebase-admin` token verification middleware (`requireAuth`, `requireRole`, `requireTenant`)
- [x] Implement `/api/v1/auth/sync` and `/api/v1/auth/onboarding` (create Shop & assign `OWNER` role; support `ADMIN` & `STAFF`)
- [x] Set up Firebase Client SDK in `client/` (Email/Password + Google Sign-In) with auth context & protected route guard
- [x] Verify auth & RBAC flows end-to-end (Gate 3: Live SQA in external Chrome via `chrome-devtools-mcp`)

---

## Phase 2: Nothing OS Shell & Atomic Inventory Engine
- [x] Implement Nothing OS global styling (`#000000`, `#111111`, `#262626`, `#FFD600`, dot-matrix canvas, typography) & `motion/react` presets
- [x] Build authenticated App Shell with sliding pill navigation (`layoutId`) and role-aware links (including `/admin` for `ADMIN`)
- [x] Build `/api/v1/products` CRUD & atomic stock adjustment endpoints in `server/`
- [x] Build `/inventory` UI with dual `availableStock` / `reservedStock` telemetry and low-stock yellow alerts
- [x] Verify concurrent inventory operations & UI responsiveness

---

## Phase 3: Idempotent Orders & Atomic Stock Locking
- [x] Implement `POST /api/v1/orders` with `Idempotency-Key` deduplication and atomic `availableStock -> reservedStock` locking
- [x] Implement Order Lifecycle transitions (`PENDING`, `CONFIRMED`, `PACKED`, `SHIPPED`, `DELIVERED`, `CANCELLED`, `RETURNED`) with atomic stock commit & release
- [x] Build `/orders` UI (Order list, status progression controls, manual idempotent order creation modal)
- [x] Verify concurrency safety (no overselling) and idempotency retry safety

---

## Phase 4: COD Fraud-Risk Engine & Super Admin (`/admin`)
- [ ] Implement Bangladeshi phone normalizer (`01XXXXXXXXX`) and COD Fraud-Risk Scoring service (Global Blacklist + return history + heuristics)
- [ ] Integrate real-time fraud scoring into order creation and preview endpoint (`/api/v1/fraud/check`)
- [ ] Implement `/api/v1/admin/*` endpoints for Shop management & Global Fraud Blacklist CRUD (`ADMIN` only)
- [ ] Build `/admin` Super Admin dashboard UI and fraud risk badges across `/orders`
- [ ] Verify RBAC enforcement (`OWNER`/`STAFF` blocked from `/admin` APIs) and scoring accuracy

---

## Phase 5: Banglish AI Chat Parser (`@google/genai`)
- [ ] Implement Gemini structured-output Banglish order parser service (`@google/genai` + Zod validation + catalog SKU matching)
- [ ] Expose `POST /api/v1/ai/parse-order` endpoint
- [ ] Build AI Chat Parser UI with Nothing OS `#FFD600` laser scanline animation, editable parsed preview, fraud score readout, and one-click idempotent order creation
- [ ] Verify parser schema handling, error states, and order handoff

---

## Phase 6: Firebase FCM Push Notifications & Final Verification
- [ ] Implement FCM token registration (`POST /api/v1/notifications/token`) and multicast dispatch service with stale-token cleanup
- [ ] Trigger FCM notifications on: High-Risk Order, Low Stock threshold breach, and Parcel Returned
- [ ] Configure `client/public/firebase-messaging-sw.js` and foreground toast/notification center
- [ ] Run full security audit (`.gitignore`, no secrets, RBAC, tenant isolation), typechecks, production builds, and end-to-end verification
