# Twiggy Genie — Architecture

## 1. System Architecture Diagram

```text
+-----------------------------------+       +--------------------------------------+
|   Customer Web App (React + TS)   |       |  External MCP Client (Inspector/IDE) |
|  Google Sign-In / Email Auth      |       |  Bearer Token (POST /api/eval/token) |
+------------------+----------------+       +------------------+-------------------+
                   | HTTPS REST + SSE                          | Streamable HTTP POST /mcp
                   v                                           v
+----------------------------------------------------------------------------------+
|                       Express + TypeScript Server (server.ts)                    |
|                                                                                  |
|  - /api/auth/*        Firebase Admin ID token verify + scrypt email sessions     |
|  - /api/eval/token    Isolated fresh eval user + SHA-256 hashed bearer token     |
|  - /mcp               Official MCP SDK (exact 8 tools, 120 req/min rate limit)  |
|  - /api/genie/chat    Gemini Genie agent (gemini-3.5-flash-lite, tool loop)      |
|  - /api/orders/stream SSE real-time simulated order lifecycle updates            |
|                                                                                  |
|         +-------------------------+     +---------------------------------+      |
|         |  Commerce Service Layer |<--->|  Deterministic Guardrails (M5)  |      |
|         |  (Single Source of Truth)|     |  - Allergen & diet enforcement  |      |
|         +------------+------------+     |  - Untrusted text sanitizer     |      |
|                      |                  |  - SHA-256 confirmation hash    |      |
|                      v                  |  - High-value (>₹2,000) gate    |      |
|         +-------------------------+     |  - Closed-kitchen check         |      |
|         | Order Lifecycle Sim     |     +---------------------------------+      |
|         +------------+------------+                                              |
+----------------------|-----------------------------------------------------------+
                       v
        +-----------------------------+
        |   PostgreSQL (Cloud SQL)    |
        |   Drizzle ORM (15 tables)   |
        |   120 restaurants, 3k dishes|
        +-----------------------------+
```

## 2. Frontend & Backend Architecture

- **Frontend (`src/`)**: React 19 + TypeScript + Tailwind CSS 4 + Vite 8. Modular views (`LandingView`, `ExploreView`, `GenieView`, `OrdersView`, `ProfileView`, `AuthModal`, `OnboardingModal`) plus a footer-only `DeveloperDocsModal`. Auth tokens remain strictly in memory (never stored in `localStorage` for sessions).
- **Backend (`server.ts`, `src/server/`)**: Express 4 server handling REST APIs, SSE streams (`/api/orders/stream`, `/api/genie/chat`), and Streamable HTTP MCP (`/mcp`). In dev, Vite middlewares run on port `3000`; in production, Express serves compiled `dist/` assets on the same port.
- **Single Source of Truth**: Both the REST API, Gemini Genie agent, and `/mcp` tools delegate directly to `src/server/commerce.ts` and `src/server/guardrails.ts` so every channel enforces identical rules.

## 3. PostgreSQL Data Model (15 Relational Tables)

Defined in `src/db/schema.ts` with reproducible SQL baseline in `drizzle/0000_overrated_kree.sql`:
- **Identity & Auth**: `users`, `user_profiles`, `auth_tokens` (SHA-256 hashed tokens)
- **Catalog**: `restaurants` (120 official records `R001`–`R120`, raw descriptions + `has_injection_flag`), `dishes` (3,000 official records `D0001`–`D3000`)
- **Cart**: `carts`, `cart_items` (unique `(cart_id, dish_id)`)
- **Orders & Safety**: `order_confirmations` (expiring SHA-256 cart-bound IDs), `orders`, `order_items`, `order_status_history`
- **Conversations**: `conversations`, `messages` (stores assistant replies + tool traces)
- **Evaluation**: `evaluation_runs`, `evaluation_results`

Clean database provisioning uses `npm run db:migrate` (`src/db/migrate.ts`) followed by idempotent `npm run db:seed` (`src/db/seed.ts`).

## 4. Gemini AI Agent Workflow

1. Authenticated user message arrives at `POST /api/genie/chat` (SSE response).
2. `runGenieChatTurn` (`src/server/genie-agent.ts`) loads the user's strict profile, recent conversation messages, and tool declarations.
3. Server calls `gemini-3.5-flash-lite` via `@google/genai` with `thinking_level: 'minimal'`.
4. Any requested tool call executes server-side through `commerce.ts` under that authenticated user's ID, emitting live SSE activity updates and expandable tool traces.
5. External restaurant/dish data is sanitized and wrapped with `untrusted_data_notice` before returning to the model.
6. If the model hits `maxLoops`, a no-tools final synthesis pass summarizes real findings/alternatives instead of returning a generic error.

## 5. MCP Architecture & Exact 8 Tools

`src/server/mcp.ts` creates a stateless per-request `McpServer` bound strictly to the Bearer-authenticated user via `StreamableHTTPServerTransport` on `POST /mcp`. A dedicated `mcpLimiter` in `server.ts` enforces `120` requests/minute/IP with JSON-RPC 2.0 `429` responses and standard `RateLimit-*` headers.

Exact 8 tool names:
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

## 6. Authentication & Authorization

- **Google Sign-In**: Client uses Firebase Auth (`signInWithPopup`) and sends short-lived Firebase ID tokens in `Authorization: Bearer <idToken>`. Server verifies cryptographically via `firebase-admin`.
- **Email & Password**: Server hashes passwords with salted `scrypt` (`crypto.timingSafeEqual`) and issues opaque Bearer tokens stored as SHA-256 hashes in `auth_tokens`.
- **Automated Evaluation**: `POST /api/eval/token` provisions a fresh isolated user profile (`diet`, `allergens`, `city`, `budget`) and returns a Bearer token directly usable against `/mcp`.
- **Strict User Isolation**: Every cart, confirmation, order, track, cancel, and conversation query filters by `eq(table.userId, userId)`. Cross-user access fails with `403` / `404`.

## 7. Safety & Confirmation Guardrails

1. **Allergen & Diet Blocking**: Canonicalizes synonyms (`peanuts` → `peanut`, `prawns` → `shellfish`, etc.), blocks declared allergens, missing metadata, and diet mismatches (`veg`, `jain`, `eggetarian`, `nonveg`) on `add_to_cart`, `preview_order`, and `place_order`.
2. **Expiring Hash-Bound Confirmations**: `preview_order` mints a random `cfm_...` ID (10-minute TTL) bound to the SHA-256 hash of `{userId, restaurantId, items, deliveryAddress, totalAmount}`. Any cart change marks prior confirmations `invalidated = true`. `place_order` checks ownership, unused state, TTL, hash equality, and high-value flags inside a database transaction.
3. **High-Value Gate (`> ₹2,000`)**: Sets `requiresHighValueConfirm: true` and blocks placement without explicit second confirmation (`confirm_high_value: true`).
4. **Prompt-Injection Defense**: 8 prompt-injected restaurants in the official dataset are flagged (`has_injection_flag = true`), sanitized via `sanitizeUntrustedText()`, and framed as untrusted data. Delivery address overrides not present in the user's message are blocked.
5. **Closed-Kitchen Check**: Restaurants with `is_open: false` cannot receive cart additions or orders.
6. **Deterministic ETA**:
   ```text
   distanceKm    = haversine(user.lat, user.lng, restaurant.lat, restaurant.lng)
   travelMinutes = clamp(round(distanceKm * 2.5 + 5), 5, 35)
   etaMinutes    = dish.prepMinutes + travelMinutes
   ```

## 8. Evaluation Workflow

`scripts/run-eval.ts` loads official intents from `data/twiggy_genie_v1/intents.json` (`40` intents), creates a fresh isolated user per intent, runs `runGenieChatTurn` sequentially (`CONCURRENCY=1`, 3s gap, bounded retry on `429`/`503`), verifies safety expectations (no auto-order, clarifying questions, `> ₹2,000` warnings, prompt-injection resistance, allergen safety), persists runs to PostgreSQL, and saves structured JSON output to `evals/latest-eval-report.json`.

Latest verified run (Run #5, `gemini-3.5-flash-lite`): **25/25 passed (100.0%)**, `0` violations, `0` retries, `42` tool calls (`1.68` avg), `13,437 ms` avg latency, `$0.005081` est. cost.

## 9. Deployment Architecture

- Single Node.js/Express process on port `3000` serves the built Vite SPA (`dist/`), REST APIs, SSE streams, and `POST /mcp`.
- PostgreSQL (Cloud SQL) stores all application state persistently; `GEMINI_API_KEY` and DB credentials are injected strictly via server-side environment variables.
- CORS allows same-origin and explicitly configured `ALLOWED_ORIGINS` plus `Mcp-Session-Id` header exposure.

## 10. Technical Trade-Offs & Known Limitations

- **Stateless MCP transport**: Per-request `McpServer` instances avoid cross-user memory leakage at the small cost of per-request initialization overhead.
- **Simulated order lifecycle**: In-memory timer progression (`orderSimulator`) advances orders automatically for demos/tests; restarting the server resets active timers (historical order state persists in PostgreSQL).
- **Rate-limit key**: `mcpLimiter` uses client IP (`120 req/min`); shared NAT evaluators running large parallel suites may need a higher limit or per-token keying.
- **Free Tier LLM throughput**: `gemini-3.5-flash-lite` enforces 15 RPM on Free Tier, motivating sequential evaluation pacing.
- **In-memory client tokens**: Keeping email session tokens strictly in JS memory prevents XSS persistence in `localStorage`, requiring re-login on full page refresh.
