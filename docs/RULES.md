# OrderShield — Engineering & Security Rules

## 1. Security & Secret Hygiene (STRICT — ZERO EXCEPTIONS)
1. **NEVER hardcode secrets or credentials** anywhere in source files, tests, documentation, or commit messages (including MongoDB connection strings, Gemini API keys, Firebase API keys/private keys, or service account JSON).
2. **NEVER commit sensitive files**:
   - `.env`, `.env.local`, `.env.*.local`, `.env.production`, `.env.development`
   - `*firebase-adminsdk*.json`, `*serviceAccount*.json`, `service-account*.json`, `*.pem`, `*.key`
3. **`.env.example` policy**:
   - Both `client/.env.example` and `server/.env.example` MUST exist and contain **empty values only** (`VAR_NAME=`).
   - Never place real tokens, project IDs, or sample secrets in `.env.example`.
4. **Startup env validation**:
   - Server validates required runtime variables using Zod. Missing secrets fail gracefully with clear messages that never echo secret values.
5. **Firebase Admin credentials**:
   - Load exclusively from environment variables (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` or `GOOGLE_APPLICATION_CREDENTIALS` pointing to an untracked local file).
6. **Multi-tenant isolation**:
   - Every tenant-owned database query (`Product`, `Order`, `NotificationLog`) MUST filter by `shopId: req.auth.shopId`.
   - Never accept `shopId` or `role` from untrusted client payloads for authorization decisions.
7. **Server-side RBAC**:
   - Every `/api/v1/admin/*` endpoint MUST enforce `role === 'ADMIN'`.
   - Destructive or shop-admin routes MUST enforce `role === 'OWNER'`.

## 2. Phase Execution Discipline (STRICT)
1. **One phase at a time**: Only implement items listed in the currently authorized phase of `docs/TASKS.md`.
2. **Stop & Checkpoint**: Upon finishing a phase, verify all acceptance criteria, update `docs/TASKS.md` and `docs/MEMORY.md`, and **STOP** until the user gives explicit approval for the next phase.
3. **Evidence over claims**: Never mark a task complete without running real verification commands (typecheck, build, or live endpoint test) after the final edit.

## 3. Backend Engineering Rules (`server/`)
1. **TypeScript strict mode** enabled (`"strict": true`). Avoid `any`; use explicit types and Zod-inferred types.
2. **Validate all boundaries with Zod**: Request body, query params, route params, and Gemini AI structured responses must pass Zod schemas.
3. **Atomic inventory mutations only**:
   - Forbidden: `product.availableStock -= qty; await product.save();`
   - Required: `findOneAndUpdate` with `{ availableStock: { $gte: qty } }` and `$inc`.
4. **Idempotent order creation**: Require `Idempotency-Key` header and enforce MongoDB unique compound index `{ shopId: 1, idempotencyKey: 1 }`.
5. **BD phone normalization**: Always normalize Bangladeshi phone numbers to `01XXXXXXXXX` (11 digits starting with `01[3-9]`) before fraud scoring or blacklist checks.
6. **Consistent error envelopes**: Return structured JSON errors `{ error: { code, message, details? } }` with proper HTTP status codes (`400`, `401`, `403`, `404`, `409`, `422`, `500`).

## 4. Frontend Engineering Rules (`client/`)
1. **Next.js App Router + TypeScript strict mode**.
2. **Use `motion/react`** (from the `motion` package) for animations — keep transitions smooth, GPU-accelerated (`transform`, `opacity`), and respect reduced motion where appropriate.
3. **Nothing OS visual discipline**:
   - Stick strictly to the palette in `docs/DESIGN.md` (`#000000`, `#111111`, `#262626`, `#FFD600`).
   - Use **plain Yellow (`#FFD600`)** as the primary accent instead of red.
4. **No direct database/secret exposure**: Only `NEXT_PUBLIC_*` Firebase client config keys (from `.env.local`, never committed) may exist in browser bundles. Gemini API calls MUST happen exclusively on `server/`.
