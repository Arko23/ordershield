# OrderShield — System Architecture

## 1. High-Level Topology
```text
+-----------------------------------+        HTTPS / JSON (Bearer Firebase ID Token)        +-----------------------------------+
|            client/                | ----------------------------------------------------> |            server/                |
|  Next.js App Router (TS)          |                                                       |  Express.js (TS) + Zod            |
|  Tailwind CSS + motion/react      | <---------------------------------------------------- |  firebase-admin (Auth + FCM)      |
|  Firebase Client SDK (Auth + FCM) |        FCM Web Push Notifications                     |  @google/genai (Gemini Parser)    |
+-----------------------------------+                                                       +-----------------+-----------------+
                                                                                                              |
                                                                                                              | Mongoose ODM
                                                                                                              v
                                                                                            +-----------------------------------+
                                                                                            |             MongoDB               |
                                                                                            |  Shops, Users, Products, Orders,  |
                                                                                            |  FraudBlacklist, NotificationLogs |
                                                                                            +-----------------------------------+
```

## 2. Repository Structure
```text
/
├── AGENTS.md
├── .gitignore
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── RULES.md
│   ├── DESIGN.md
│   ├── TASKS.md
│   └── MEMORY.md
├── client/                  # Next.js App Router frontend (port 3000)
│   ├── src/
│   │   ├── app/             # App Router pages & layouts
│   │   ├── components/      # Nothing OS UI primitives & feature components
│   │   ├── lib/             # Firebase client, API client, motion presets
│   │   └── types/           # Shared frontend TypeScript interfaces
│   ├── public/              # Static assets & firebase-messaging-sw.js (Phase 6)
│   └── .env.example
└── server/                  # Express TypeScript API (port 5000)
    ├── src/
    │   ├── config/          # Env validation (Zod), DB, Firebase Admin, Gemini
    │   ├── middleware/      # Auth, RBAC, Tenant scoping, Error handler
    │   ├── models/          # Mongoose schemas
    │   ├── routes/          # Express routers
    │   ├── controllers/     # Request handlers
    │   ├── services/        # Atomic stock, Fraud scoring, AI parser, FCM
    │   ├── utils/           # BD phone normalizer, logger, idempotency helpers
    │   ├── app.ts           # Express app wiring
    │   └── index.ts         # Server bootstrap
    └── .env.example
```

## 3. Authentication, Tenancy & RBAC
1. User authenticates in `client/` via Firebase Client SDK (Email/Password or Google Sign-In).
2. Frontend attaches `Authorization: Bearer <firebaseIdToken>` to all protected API requests.
3. Server `requireAuth` middleware verifies the token using `firebase-admin` (`getAuth().verifyIdToken(token)`).
4. Server loads the corresponding `User` document by `firebaseUid` (attaching `userId`, `role`, and `shopId` to `req.auth`).
5. Route guards:
   - `requireRole('ADMIN')`: Protects `/api/v1/admin/*` (Shop management & Global Fraud Blacklist).
   - `requireRole('OWNER')`: Protects shop settings, staff management, and destructive inventory ops.
   - `requireRole('OWNER', 'STAFF')`: Protects order operations, inventory read, AI parser, and fraud checks.
   - `requireTenant`: Guarantees `req.auth.shopId` exists and is applied to every tenant query/mutation.

## 4. Data Models (MongoDB / Mongoose)

### `Shop`
- `_id`, `name`, `slug` (unique), `status` (`ACTIVE | SUSPENDED`), `lowStockThreshold` (default `5`), `highRiskThreshold` (default `70`), `ownerUserId`, `createdAt`, `updatedAt`.

### `User`
- `_id`, `firebaseUid` (unique), `email` (unique), `displayName`, `role` (`ADMIN | OWNER | STAFF`), `shopId` (nullable only for `ADMIN` or pre-onboarding), `fcmTokens: string[]`, `createdAt`, `updatedAt`.

### `Product`
- `_id`, `shopId` (indexed), `sku` (unique per `shopId`), `name`, `variant`, `priceBdt`, `availableStock` (min `0`), `reservedStock` (min `0`), `lowStockThreshold`, `isActive`, `createdAt`, `updatedAt`.
- Compound unique index: `{ shopId: 1, sku: 1 }`.

### `Order`
- `_id`, `shopId` (indexed), `orderCode` (unique per `shopId`, e.g., `OS-2026-0001`), `idempotencyKey`, `customer: { name, phoneRaw, phoneNormalized, address, district }`, `items: [{ productId, sku, name, qty, unitPriceBdt }]`, `totalBdt`, `status` (`PENDING | CONFIRMED | PACKED | SHIPPED | DELIVERED | CANCELLED | RETURNED`), `stockState` (`LOCKED | COMMITTED | RELEASED`), `fraudScore` (`0–100`), `fraudTier` (`LOW | MEDIUM | HIGH`), `fraudSignals: string[]`, `source` (`MANUAL | AI_PARSER`), `createdBy`, `createdAt`, `updatedAt`.
- Compound unique index: `{ shopId: 1, idempotencyKey: 1 }`.
- Fraud lookup index: `{ 'customer.phoneNormalized': 1, status: 1 }`.

### `FraudBlacklist`
- `_id`, `phoneNormalized` (unique), `reason`, `severity` (`MEDIUM | HIGH | CRITICAL`), `riskPoints`, `status` (`ACTIVE | REMOVED`), `addedByAdminId`, `createdAt`, `updatedAt`.

### `NotificationLog`
- `_id`, `shopId`, `type` (`HIGH_RISK_ORDER | LOW_STOCK | PARCEL_RETURNED`), `title`, `body`, `metadata`, `deliveredCount`, `createdAt`.

## 5. Atomic Stock Locking & Idempotency
- **Idempotency**: Every `POST /api/v1/orders` request requires an `Idempotency-Key` header. If an order already exists for `(shopId, idempotencyKey)`, the server returns `200 OK` with that existing order without mutating inventory.
- **Atomic Lock**: For each line item, the server executes an atomic conditional update:
  ```ts
  Product.findOneAndUpdate(
    { _id: item.productId, shopId, isActive: true, availableStock: { $gte: item.qty } },
    { $inc: { availableStock: -item.qty, reservedStock: item.qty } },
    { new: true, session }
  )
  ```
  - When connected to a MongoDB replica set (e.g., Atlas), multi-item orders + order insertion run inside a Mongoose session transaction.
  - If an item fails the `$gte` check, all locks abort/roll back and the API responds with `409 Conflict` (`INSUFFICIENT_STOCK`).
- **Commit & Release**:
  - `DELIVERED`: Atomically decrements `reservedStock` by `item.qty` (`stockState: LOCKED -> COMMITTED`).
  - `CANCELLED` or `RETURNED`: Atomically decrements `reservedStock` and increments `availableStock` by `item.qty` (`stockState: LOCKED -> RELEASED`), guarded by `stockState: 'LOCKED'` to prevent double-release.

## 6. Banglish AI Chat Parser (`@google/genai`)
- Server endpoint `POST /api/v1/ai/parse-order` accepts raw chat text plus optional shop SKU context.
- Calls Gemini via `@google/genai` with a strict JSON response schema (`responseMimeType: 'application/json'`).
- Server validates output with Zod, normalizes the extracted BD phone number, attempts fuzzy SKU/product matching against the shop's active catalog, and runs a preview fraud check before returning structured JSON to the client.

## 7. FCM Push Notification Flow
- Client registers service worker (`firebase-messaging-sw.js`), requests notification permission, obtains FCM token, and posts it to `POST /api/v1/notifications/token`.
- Server triggers `firebase-admin` `getMessaging().sendEachForMulticast()` on:
  - Order created with `fraudTier === 'HIGH'`
  - Product `availableStock <= lowStockThreshold` after a stock lock
  - Order status transitioned to `RETURNED`
- Invalid/unregistered tokens returned by FCM are automatically pruned from `User.fcmTokens`.

## 8. Planned API Surface
- `GET /health` — Server liveness & timestamp (Phase 0).
- `/api/v1/auth/*` — Session sync, onboarding shop creation, profile/role lookup (Phase 1).
- `/api/v1/products/*` — Shop inventory CRUD & stock adjustment (Phase 2).
- `/api/v1/orders/*` — Idempotent order creation, list/filter, status transitions (Phase 3).
- `/api/v1/fraud/*` — Phone fraud risk preview & shop return history (Phase 4).
- `/api/v1/admin/*` — Super Admin shop management & Global Fraud Blacklist CRUD (Phase 4).
- `/api/v1/ai/parse-order` — Banglish chat-to-JSON extraction (Phase 5).
- `/api/v1/notifications/*` — FCM token registration & notification history (Phase 6).
