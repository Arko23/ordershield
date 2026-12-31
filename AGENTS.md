# OrderShield — Agent Operating Guide

## Project Overview
**OrderShield** is a multi-tenant B2B F-Commerce Order Ops, Atomic Inventory Locking & COD Fraud-Shield SaaS built for Bangladeshi shops.

## Tech Stack
- **`client/`**: Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion (`motion/react`), Firebase Client SDK (Auth + FCM Push Notifications).
- **`server/`**: Node.js, Express.js (TypeScript), Mongoose (MongoDB), Zod, `firebase-admin`, `@google/genai` (Gemini API for Banglish-to-JSON order parsing), `cors`, `dotenv`.
- **UI Language**: Nothing OS inspired — ultra-minimal dark mode (`#000000` canvas, `#111111` cards, `#262626` 1px borders, dot-matrix background), plain Yellow (`#FFD600`) accent instead of red, and tactile Framer Motion kinetic animations.
- **RBAC Roles**: `ADMIN` (Super Admin at `/admin` managing shops & Global Fraud Blacklist), `OWNER`, `STAFF`.

## Mandatory Security Rules (NON-NEGOTIABLE)
1. **NEVER hardcode secrets**: No API keys, MongoDB URIs, Firebase Admin private keys, client configs with secrets, or JWT/session secrets in source code, docs, tests, or logs.
2. **NEVER commit sensitive files**: `.env`, `.env.local`, `.env.*.local`, `*firebase-adminsdk*.json`, `*serviceAccount*.json`, and `*.pem` / `*.key` MUST remain gitignored and untracked at all times.
3. **Maintain `.env.example` templates ONLY with empty values**: Whenever a new environment variable is added to `client/` or `server/`, add its key (with an empty value `KEY=`) and brief comment to the corresponding `.env.example`.
4. **Enforce server-side tenant isolation & RBAC**: Never trust `shopId` or `role` sent from the client. Always derive identity from the verified Firebase ID token via `firebase-admin` and lookup role/tenant membership in MongoDB.
5. **No unsafe stock mutations**: Stock locking (`availableStock` -> `reservedStock`) MUST use atomic MongoDB conditional updates (`$gte` + `$inc`) and never non-atomic read-modify-write patterns.

## Phase Discipline (STRICT)
- **Work strictly ONE phase at a time** as defined in `docs/TASKS.md`.
- Before starting a phase, read `docs/MEMORY.md`, `docs/TASKS.md`, `docs/RULES.md`, and `docs/ARCHITECTURE.md`.
- Do NOT scaffold, implement, or modify code belonging to future phases.
- After completing and verifying all acceptance criteria for the current phase:
  1. Update `docs/TASKS.md` with completed checkboxes.
  2. Update `docs/MEMORY.md` with decisions, verified outputs, and handoff notes.
  3. **STOP** and wait for explicit user approval before starting the next phase.

## Canonical Documentation
- [docs/PRD.md](docs/PRD.md) — Product requirements, roles, features, and roadmap.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System topology, schemas, concurrency, and API contracts.
- [docs/RULES.md](docs/RULES.md) — Security, coding, database, and operational guardrails.
- [docs/DESIGN.md](docs/DESIGN.md) — Nothing OS visual tokens, typography, and motion system.
- [docs/TASKS.md](docs/TASKS.md) — Phased execution checklist.
- [docs/MEMORY.md](docs/MEMORY.md) — Persistent session log, environment facts, and decisions.
