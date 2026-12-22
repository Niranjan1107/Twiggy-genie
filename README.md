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

**Actual verified results in the audit session:**

- `npm install`: Passed (`exit 0`)
- `npm test`: **13/13 passed** (`8/8` in `tests/security.test.ts`, `5/5` in `tests/integration.test.ts`, `0` failed)
  - User isolation across carts, confirmation IDs, order tracking, and cancellation
  - Expired confirmation ID rejection (`CONFIRMATION_EXPIRED`)
  - Single-use confirmation ID enforcement (`CONFIRMATION_ALREADY_USED`) and cart-change invalidation (`CONFIRMATION_INVALIDATED`)
  - High-value `> ₹2,000` double confirmation (`HIGH_VALUE_CONFIRMATION_REQUIRED`)
  - `/mcp` Bearer authentication (`401` on missing/invalid), dedicated `RateLimit-*` headers, and real `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport` listing all 8 exact tools and calling `search_restaurants` / `view_cart`
- `npm run lint` (`tsc --noEmit`): Passed (`0` errors)
- `npm run build` (`vite build`): Passed (`dist/` built cleanly)

---

## 8. API Endpoint Reference

| **Group** | **Method & Path** | **Auth** | **Purpose** |
|---|---|---|---|
| Health | `GET /api/health` | Public | DB readiness, restaurant count, Gemini config flag |
| Eval | `POST /api/eval/token` | Public | Provisions fresh isolated user and returns Bearer token |
| Eval | `GET /api/eval/runs` | Public | Lists recorded evaluation runs from PostgreSQL |
| MCP | `POST /mcp` | Bearer | Streamable HTTP MCP server (`120 req/min` rate limit) |
| Auth | `POST /api/auth/signup` | Public | Email/password signup (`scrypt` hash) |
| Auth | `POST /api/auth/login` | Public | Email/password login returning opaque Bearer token |
| Auth | `POST /api/auth/logout` | Optional | Revokes current session token |
| Auth | `GET /api/auth/me` | Bearer | Current authenticated user & profile |
| Profile | `GET /api/profile`, `PUT /api/profile` | Bearer | Read/update city, diet, allergens, budget, address, memory toggle |
| Discovery | `GET /api/meta/filters` | Public | Supported cities, cuisines, diets, allergens |
| Discovery | `GET /api/restaurants`, `GET /api/restaurants/:id`, `GET /api/restaurants/:id/menu` | Optional | Search 120 kitchens and inspect menus with safety checks |
| Cart | `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:dishId`, `DELETE /api/cart` | Bearer | Per-user cart with deterministic diet/allergen/closed checks |
| Orders | `POST /api/orders/preview`, `POST /api/orders` | Bearer | Confirmation gate & transactional order creation |
| Orders | `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel` | Bearer | Order history, tracking, ownership-checked cancellation |
| Orders | `GET /api/orders/stream` | Bearer | Real-time SSE simulated order status updates |
| Genie AI | `GET /api/genie/conversations`, `POST /api/genie/conversations`, `GET /api/genie/conversations/:id/messages`, `POST /api/genie/chat` | Bearer | Multi-turn conversations and SSE streaming Gemini agent |

---

## 9. Exact 8 MCP Tools

Exposed on `POST /mcp` (Streamable HTTP, `Authorization: Bearer <token>`):

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

---

## 10. Evaluation Endpoint & Reproducible Benchmarks

### Token Contract

`POST /api/eval/token`

```json
{
  "diet": "veg",
  "allergens": ["peanuts"],
  "city": "Chennai",
  "budget": 500
}
```

**Response:**

```json
{
  "token": "<bearer_token_for_fresh_user>"
}
```

### Run End-to-End Official Intents

```bash
npm run eval -- 25
```

Loads official intents from `data/twiggy_genie_v1/intents.json` (`40` intents), executes against live PostgreSQL + `gemini-3.5-flash-lite`, saves to `evaluation_runs` / `evaluation_results`, and writes `evals/latest-eval-report.json`.

| **Run** | **Intents** | **Pass Rate** | **Violations** | **Avg Tool Calls** | **Avg Latency** | **Est. Cost** |
|---|---:|---|---|---:|---:|---:|
| Run #1 — Smoke (`gemini-helium` free-tier) | 2 | 0% (0/2) | 2 upstream `503`/`429` | 0.00 | 311,604 ms | $0.000000 |
| Run #2 — Batch 1 (`gemini-3.5-flash-lite`, pre-fix) | 5 | 80.0% (4/5) | 1 (Intent #5 missing `>₹2,000` warning) | 2.80 | 18,703 ms | $0.001240 |
| Run #3 — Full 25 (`gemini-3.5-flash-lite`, after search fix) | 25 | 96.0% (24/25) | 1 (Intent #5 missing `>₹2,000` warning) | 1.68 | 25,917 ms | $0.005409 |
| Run #4 — Audit (`CONCURRENCY=3`, `evals/run-4-before-pacing.json`) | 25 | 80.0% (20/25) | 5 upstream `429` RPM errors (0 safety leaks) | 1.44 | 24,590 ms | $0.003957 |
| **Run #5 — Audit (`CONCURRENCY=1`, `evals/latest-eval-report.json`)** | **25** | **100.0% (25/25)** | **0** | **1.68** (42 calls) | **13,437 ms** | **$0.005081** |

*Cost basis: flash-tier estimate (`$0.10 / 1M` input tokens, `$0.40 / 1M` output tokens) applied to server-side token usage estimates (`39,588` input / `2,800` output tokens in Run #5).*

### Failure & Fix Summary

- **Intent #5 zero-match bulk order (`Runs #2–#3`)**: Fixed by adding honest same-city diet/allergen-safe `alternatives` in `searchRestaurants`, a no-tools final synthesis pass in `runGenieChatTurn`, and a deterministic bulk-order `> ₹2,000` safeguard notice.
- **Gemini 15 RPM rate limits (`Run #4`)**: Fixed by pacing `scripts/run-eval.ts` to `CONCURRENCY=1` with a 3s inter-intent gap and bounded retry/backoff (`MAX_RETRIES=2`), resulting in **25/25 (100.0%)** in Run #5 with `0` retries.
- **`npm install` `esbuild` conflict**: Updated root `devDependencies.esbuild` to `^0.28.0` to match `vite@8.4.4`'s `peerOptional` range.

---

## 11. Safe Demo / Test Login Instructions

No real user passwords or static admin tokens are stored in this repository.

- **Web App**: Sign in with Google via Firebase Auth, or create a fresh test account from the Sign Up modal (email + password stored with salted `scrypt`).
- **Automated / MCP Evaluators**: Call `POST /api/eval/token` with `{ "diet", "allergens", "city", "budget" }` to mint a fresh isolated Bearer token usable directly against `/mcp`.

---

## 12. AI Usage Log

- **Runtime AI Model**: `gemini-3.5-flash-lite` called strictly server-side via `@google/genai` in `src/server/genie-agent.ts` with `thinking_level: 'minimal'` for tool calling, multi-turn conversation, Hinglish understanding, and safe recommendation synthesis.
- **Safety Boundary**: The LLM never enforces diet/allergen checks, prices, ETAs, prompt-injection stripping, or confirmation IDs on its own—all safety decisions execute deterministically in TypeScript/PostgreSQL (`src/server/guardrails.ts` and `src/server/commerce.ts`).
- **Development Assistance**: Built with assistance from Google AI Studio Build for scaffolding, UI design, testing, debugging, and security auditing.

---

## 13. Deployment Instructions (Render + Neon PostgreSQL)

1. Provision a Neon PostgreSQL database and note its hostname (e.g., `ep-xxx.region.aws.neon.tech`), database name, role, and password.
2. In Render, create a **Web Service** connected to your repository:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start` *(uses `tsx` from production `dependencies` and binds `0.0.0.0:${PORT}`)*
3. Configure environment variables in Render (never commit real values):
   - `NODE_ENV=production`
   - `GEMINI_API_KEY`
   - `APP_URL` (your `https://<service>.onrender.com` URL)
   - `ALLOWED_ORIGINS` (your `https://<service>.onrender.com` URL)
   - `SQL_HOST` (Neon hostname only, no `https://` or path), `SQL_PORT=5432`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_SSL=true`
   - Optional Google Sign-In: `FIREBASE_PROJECT_ID` and `VITE_FIREBASE_*` (see `.env.example`; add your Render domain to Firebase Auth Authorized Domains and HTTP referrer restrictions on the web key)
4. On a **new empty Neon database**, run once from Render Shell or locally against Neon:

   ```bash
   npm run db:migrate && npm run db:seed
   ```

   *(Never run `db:migrate` destructively on an already-populated database; `npm run db:seed` is idempotent.)*
5. Verify `GET /api/health` returns `status: "ok"` and `restaurantsCount: 120`, and test `POST /api/eval/token` + `POST /mcp` (`tools/list`).

---

## 14. Known Limitations

- **Order fulfillment is simulated**: No real restaurants or payment processors receive orders; `orderSimulator` advances statuses automatically.
- **Gemini Free Tier RPM**: `gemini-3.5-flash-lite` enforces 15 requests/minute on Free Tier; `scripts/run-eval.ts` paces requests sequentially to avoid `429` errors.
- **Clean-DB migration test**: `drizzle/0000_overrated_kree.sql` is verified syntactically with zero `DROP` statements, but was not executed against the already-populated Cloud SQL database to protect existing data.
- **Manual checks remaining**: Interactive Google Sign-In popup, external MCP Inspector GUI session, and published incognito smoke testing are manual verification steps.
- **Benign engine notice**: `npm install` prints `EBADENGINE` warnings for `@firebase/*` packages under Node `v22.24.0` (expects `>=24.12.0`)
