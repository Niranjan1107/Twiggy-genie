# Twiggy Genie

<p align="center">
  <img src="https://img.shields.io/badge/AI--First-Food%20Ordering-00C853?style=for-the-badge" />
  <img src="https://img.shields.io/badge/India%20AI%20Open-Round%202-blueviolet?style=for-the-badge" />
  <img src="https://img.shields.io/badge/TypeScript-Ready-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img src="https://img.shields.io/badge/PostgreSQL-Database-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" />
</p>

<p align="center">
  <b>AI-first food ordering platform built for India AI Open — Round 2 (AI Engineer Build Track).</b>
</p>

---

## 1. Project Overview

Twiggy Genie connects three tightly integrated components over one PostgreSQL source of truth:

1. **Twiggy Commerce Backend** — Express + TypeScript + Drizzle ORM + PostgreSQL (Cloud SQL), seeded with the official **120 restaurants (`R001`–`R120`)** and **3,000 dishes (`D0001`–`D3000`)**, deterministic ETA calculation, closed-restaurant blocking, and an automated simulated order lifecycle (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`).
2. **Remote Streamable HTTP MCP Server (`/mcp`)** — Official `@modelcontextprotocol/sdk` server authenticated per-user via Bearer token, protected by a dedicated `120 req/min` rate limiter, and exposing the exact 8 required tools.
3. **Genie Web App** — React + Tailwind CSS storefront with Google Sign-In (Firebase Auth), email/password auth, dietary/allergen onboarding, 120-kitchen discovery, streaming Gemini chat (`gemini-3.5-flash-lite`) with expandable MCP tool traces, live cart/preview gate, real-time SSE order tracking, Hinglish support, and Web Speech API voice ordering.

---

## 2. Features & Current Implementation Status

- **M1 Auth & Profile**: Implemented — Google Sign-In (Firebase Auth + server-side `firebase-admin` ID token verification), salted `scrypt` email/password signup/login, isolated eval users, persistent dietary/allergen/city/budget profiles.
- **M2 Commerce API**: Implemented — 120 restaurants & 3,000 dishes from `data/twiggy_genie_v1/`, search filters, menu safety checks, deterministic ETA, cart operations, closed-kitchen blocking, order lifecycle simulator.
- **M3 Remote MCP Server**: Implemented — `POST /mcp` Streamable HTTP with dedicated `120 req/min` rate limiter, exact 8 tools, Bearer auth, expiring hash-bound confirmations.
- **M4 Genie AI Agent**: Implemented — `gemini-3.5-flash-lite` server-side tool loop, multi-turn context, clarifying question rule, explicit confirmation gate, deterministic bulk-order `> ₹2,000` notice.
- **M5 Deterministic Guardrails**: Implemented & verified via `npm test` (13/13 passing).
- **M6 Evaluation Suite**: Implemented — `scripts/run-eval.ts` stores runs in PostgreSQL and writes structured JSON reports (`evals/latest-eval-report.json`).
- **G1 Streaming & Tool Trace**: Implemented — SSE streaming responses with expandable tool-call trace in Genie chat.
- **G2 Preference Memory**: Implemented — repeat-order favorites toggleable per user.
- **G3 Live Order Tracking**: Implemented — real-time SSE order lifecycle updates (`/api/orders/stream`).
- **Bonus**: Hinglish natural language support and Web Speech API voice ordering (STT + TTS).
- **Customer UI Separation**: MCP endpoint and technical tool documentation live in `README.md`, `ARCHITECTURE.md`, and a footer-only Developer Docs modal—removed from customer-facing profile/dashboard screens.

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide React |
| **Backend** | Node.js (`tsx`), Express 4, Zod, `express-rate-limit`, Server-Sent Events (SSE) |
| **Database** | PostgreSQL (Cloud SQL), Drizzle ORM, `pg` driver, Drizzle Kit migrations |
| **AI & Protocol** | `@google/genai` (`gemini-3.5-flash-lite`), `@modelcontextprotocol/sdk` (Streamable HTTP) |
| **Authentication** | Firebase Auth (Google Sign-In) + `firebase-admin`, salted `scrypt` email/password sessions, SHA-256 hashed opaque Bearer tokens in PostgreSQL |

---

## 4. Local Installation Instructions

```bash
# 1. Install dependencies (clean peer resolution with esbuild ^0.28.0)
npm install

# 2. Copy environment template and configure real values locally
cp .env.example .env

# 3. Apply reproducible Drizzle SQL migrations (15 tables, FKs, indexes)
npm run db:migrate

# 4. Seed the official 120 restaurants & 3,000 dishes (idempotent)
npm run db:seed

# 5. Start full-stack dev server (Express + Vite on http://localhost:3000)
npm run dev
```

---

## 5. Environment Variables & `.env.example`

Copy `.env.example` to `.env` locally (never commit `.env`):

- `GEMINI_API_KEY` — Server-side Gemini API key required for Genie chat and evals
- `APP_URL` — Public HTTPS URL where the app is hosted
- `PORT` — Server port (default `3000`)
- `NODE_ENV` — `development` or `production`
- `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` — PostgreSQL connection parameters used by `src/db/index.ts`
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` — Optional privileged DB credentials preferred by `npm run db:migrate` / `npm run db:push` (falls back to `SQL_USER` / `SQL_PASSWORD`)
- `ALLOWED_ORIGINS` — Optional comma-separated CORS allowlist
- `DISABLE_HMR` — Optional Vite HMR toggle (`false` locally)
- `TEST_BASE_URL` — Base URL used by `tests/integration.test.ts` (default `http://127.0.0.1:3000`)

> **Firebase Configuration (`firebase-applet-config.json` is gitignored)**: No real Firebase API key is committed in Git. Copy `firebase-applet-config.example.json` to `firebase-applet-config.json` locally, **or** set `FIREBASE_PROJECT_ID` and `VITE_FIREBASE_*` in `.env` (see `.env.example`). Both the browser client (`GET /api/firebase-config` / `VITE_FIREBASE_*`) and `firebase-admin` load config dynamically at runtime. Remember to restrict any Firebase Web API key by HTTP referrer and allowed APIs in Google Cloud Console.

---

## 6. Database Migration & Seeding

- Schema source of truth: `src/db/schema.ts` (15 PostgreSQL tables).
- Baseline SQL migration: `drizzle/0000_overrated_kree.sql` (pure `CREATE TABLE`, `ALTER TABLE ... FOREIGN KEY`, and `CREATE INDEX` statements — zero `DROP` statements).
- Generate future migrations after editing `src/db/schema.ts`:

  ```bash
  npm run db:generate
  ```

- **Clean database**: run `npm run db:migrate` then `npm run db:seed`.
- **Pre-existing populated database**: do **not** drop or wipe data; verify schema alignment with `drizzle/0000_overrated_kree.sql` and run only `npm run db:seed` (restaurants upsert via `onConflictDoUpdate`; dishes skip duplicates via `onConflictDoNothing`).
- Verified seed counts: `120` restaurants (`R001`–`R120`), `3,000` dishes (`D0001`–`D3000`), `8` restaurants flagged with `has_injection_flag = true`, `9` closed restaurants.

---

## 7. Automated Tests & Actual Results

```bash
npm test      # 8 unit tests + 5 live integration & MCP SDK client tests
npm run lint  # TypeScript check (tsc --noEmit)
npm run build # Production Vite build (dist/)
```

**Actual verified
