# OrderShield — Product Requirements Document (PRD)

## 1. Executive Summary
**OrderShield** is a multi-tenant B2B SaaS platform tailored for Bangladeshi F-Commerce (Facebook, Instagram, WhatsApp) businesses. It solves three high-cost operational bottlenecks:
1. **Manual Banglish chat order entry** — converting unstructured Bangla/Banglish/English customer messages into structured, validated orders via Gemini AI.
2. **Overselling during high-velocity campaigns** — enforcing atomic stock locking (`availableStock` -> `reservedStock`) and idempotent order creation across concurrent operators and flaky mobile connections.
3. **Cash-on-Delivery (COD) fake orders & parcel returns** — scoring every COD order in real time using normalized Bangladeshi phone numbers, a Super-Admin-curated Global Fraud Blacklist, and shop/network return history.

## 2. User Personas & RBAC
OrderShield enforces three strict roles:

| Role | Scope | Capabilities |
| :--- | :--- | :--- |
| **`ADMIN`** (Super Admin) | Platform-wide (`/admin`) | View/approve/suspend tenant shops, inspect platform-level metrics, manage the **Global Fraud Blacklist** (add, verify, edit, remove blacklisted BD phone numbers). |
| **`OWNER`** | Single Shop (`shopId`) | Full control of their shop: manage products/SKUs & stock, configure low-stock & fraud thresholds, invite/manage `STAFF`, create/manage orders, run Banglish AI parser, view analytics, receive FCM push alerts. |
| **`STAFF`** | Single Shop (`shopId`) | Day-to-day order operations: run Banglish AI parser, create orders, progress order statuses (`CONFIRMED` -> `PACKED` -> `SHIPPED` -> `DELIVERED`/`CANCELLED`/`RETURNED`), inspect stock & risk badges. Cannot alter shop billing/settings or manage staff/admin resources. |

## 3. Core Features

### 3.1 Authentication & Multi-Tenant Onboarding
- Firebase Authentication supporting **Email/Password** and **Google Sign-In**.
- New shop owners onboard by creating a Shop profile (`OWNER` role).
- Every tenant resource (`Product`, `Order`, `NotificationLog`) is strictly scoped by `shopId`.

### 3.2 Inventory Management & Atomic Stock Locking
- Products track `availableStock`, `reservedStock`, `lowStockThreshold`, `sku`, and `priceBdt`.
- **On Order Creation**: Atomically decrement `availableStock` and increment `reservedStock` only if `availableStock >= requestedQty`. Concurrent requests cannot oversell.
- **On Delivery/Completion**: Decrement `reservedStock` (stock is permanently consumed).
- **On Cancellation / Parcel Return**: Atomically decrement `reservedStock` and increment `availableStock` (stock returns to sellable pool).

### 3.3 Idempotent Order Creation
- Order creation accepts an `Idempotency-Key` header (UUID generated per submission attempt on the client).
- Duplicate retries (e.g., double-tap or poor 4G reconnection) return the original created order without creating duplicate records or double-locking inventory.

### 3.4 COD Fraud-Risk Scoring Engine
- Normalizes Bangladeshi mobile numbers (`+8801XXXXXXXXX`, `8801XXXXXXXXX`, `01XXXXXXXXX`, dashes/spaces) to canonical 11-digit `01XXXXXXXXX`.
- Evaluates risk signals:
  - Hit in platform **Global Fraud Blacklist** (managed by `ADMIN`).
  - Historical `RETURNED` / `CANCELLED` rate for that phone number.
  - Order value / quantity anomaly & incomplete delivery address heuristics.
- Produces `fraudScore` (`0–100`), `fraudTier` (`LOW`, `MEDIUM`, `HIGH`), and human-readable `fraudSignals[]`.

### 3.5 Banglish AI Chat Parser
- Powered by Google Gemini via `@google/genai` on the backend.
- Shop operators paste raw customer messages in Banglish, Bangla, or English (e.g., *"Bhai 2ta black hoodie XL size pathan, Mirpur 10, Dhaka, 01711-000000, name Rahim"*).
- Returns strict schema-validated JSON containing customer name, normalized BD phone, full address, district/area, matched SKU/product suggestions, quantities, delivery note, and parse confidence.
- Displayed in the UI with a Nothing OS **yellow laser scanline** animation and one-click pre-fill into the Idempotent Order Creation drawer.

### 3.6 Firebase Cloud Messaging (FCM) Push Notifications
Real-time web push notifications delivered to shop `OWNER` and subscribed `STAFF` devices for:
1. **High-Risk Order** (`fraudTier === 'HIGH'`)
2. **Low Stock Alert** (`availableStock <= lowStockThreshold`)
3. **Parcel Returned** (order transitions to `RETURNED` and stock is released)

## 4. Non-Functional Requirements
- **Security**: Strict secret hygiene, verified Firebase ID tokens, server-side RBAC & tenant scoping, Zod input validation.
- **Data Integrity**: Zero overselling under concurrent order placement; zero duplicate orders on retry.
- **UX & Aesthetics**: Ultra-minimal Nothing OS dark theme (`#000000`, `#111111`, `#262626`, `#FFD600` yellow accent) with responsive desktop/mobile layouts and smooth Framer Motion (`motion/react`) interactions.

## 5. Phased Roadmap
- **Phase 0**: Project documentation, tooling verification, `client/` & `server/` scaffolding, strict `.gitignore` & `.env.example`, `/health` and startup verification.
- **Phase 1**: MongoDB connection, core Mongoose schemas, Firebase Auth integration (Client + Admin SDK), RBAC & tenant middleware, shop onboarding.
- **Phase 2**: Nothing OS UI shell, sliding pill navigation, Inventory CRUD & Atomic Stock Locking engine.
- **Phase 3**: Idempotent Order Creation, Order Lifecycle transitions, and atomic stock lock/commit/release flows.
- **Phase 4**: COD Fraud-Risk Scoring Engine and Super Admin (`/admin`) dashboard (Shop Management + Global Fraud Blacklist).
- **Phase 5**: Banglish AI Chat Parser (`@google/genai`) with laser scanline UI & one-click order creation.
- **Phase 6**: Firebase FCM push notifications (High-Risk Order, Low Stock, Parcel Returned), end-to-end verification, and hardening.
