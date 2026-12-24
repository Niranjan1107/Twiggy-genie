<div align="center">

# 🍛 Twiggy Genie

### Order food from any AI assistant, over MCP

*India AI Open · Round 2 · AI Engineer (Build Track)*

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Express](https://img.shields.io/badge/Express_4-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-8A2BE2)
![Gemini](https://img.shields.io/badge/Gemini-3.5_Flash_Lite-8E75B2?logo=googlegemini&logoColor=white)
![Tests](https://img.shields.io/badge/tests-17%2F17-brightgreen)

**🌐 Live app:** `ADD-YOUR-LIVE-URL` · **🔌 MCP:** `ADD-YOUR-LIVE-URL/mcp` · **🏗️ Design:** [ARCHITECTURE.md](./ARCHITECTURE.md)

</div>

---

## ✨ What it does

> *“Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I’m vegetarian.”*

| | Piece | What you get |
|:-:|---|---|
| 🛒 | **Commerce backend** | 120 restaurants, 3,000 dishes, carts, orders and a live order simulator |
| 🔌 | **Remote MCP server** | 8 tools on `/mcp`, with a bearer token per user |
| 🤖 | **Genie web agent** | Chat ordering with tool trace, cart panel, Hinglish and voice |

---

## 🏗️ Architecture

```mermaid
flowchart TB
    subgraph Clients
        W["🖥️ React web app"]
        E["🧩 External MCP client"]
    end
    subgraph Server["⚙️ Express + TypeScript server"]
        R["REST API and SSE"]
        G["🤖 Genie agent"]
        M["🔌 MCP server, 8 tools"]
        S["🛒 Commerce service"]
        X["🛡️ Guardrails"]
        O["🛵 Order simulator"]
    end
    W --> R
    W -- chat --> G
    E -- "/mcp + bearer token" --> M
    G <--> L["✨ Gemini"]
    G -- "in-process MCP" --> M
    M --> S
    R --> S
    S --> X
    S --> O
    S --> D[("🐘 PostgreSQL, 15 tables")]
    O --> D
```

### 🔐 How an order is placed

```mermaid
sequenceDiagram
    participant U as User
    participant A as Agent
    participant T as MCP tools
    U->>A: Order request
    A->>T: search, add_to_cart
    A->>T: preview_order
    T-->>A: confirmation ID (10 minutes)
    A-->>U: Shows preview
    U->>A: Yes
    opt Above ₹2,000
        A-->>U: Asks to confirm again
        U->>A: Yes, confirm
    end
    A->>T: place_order
    T-->>A: PLACED
```

### 🗄️ Data model

| Area | Tables |
|---|---|
| Identity | `users`, `user_profiles`, `auth_tokens` |
| Catalogue | `restaurants`, `dishes` |
| Cart | `carts`, `cart_items` |
| Orders | `order_confirmations`, `orders`, `order_items`, `order_status_history` |
| Chat | `conversations`, `messages` |
| Evals | `evaluation_runs`, `evaluation_results` |

### ⚖️ Design choices

- **Safety lives in code.** The model can ask for an action, but the server decides whether it is allowed.
- **One commerce service.** MCP and REST share the same rules.
- **Simulator in memory.** It is simple, but a server restart stops orders that are still in progress.

More detail: [ARCHITECTURE.md](./ARCHITECTURE.md)

---

## 🚀 Quick start

```bash
npm install
cp .env.example .env      # fill in real values
npm run db:migrate        # create tables
npm run db:seed           # 120 restaurants, 3,000 dishes (safe to re-run)
npm run dev               # http://localhost:3000
```

### 🔑 Environment variables

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Genie chat and evals (server side only) |
| `SQL_HOST` `SQL_PORT` `SQL_DB_NAME` `SQL_USER` `SQL_PASSWORD` `SQL_SSL` | PostgreSQL connection |
| `SQL_ADMIN_USER` `SQL_ADMIN_PASSWORD` | Optional, used for migrations |
| `APP_URL` `ALLOWED_ORIGINS` `PORT` `NODE_ENV` | Hosting |
| `FIREBASE_PROJECT_ID` `VITE_FIREBASE_*` | Optional, for Google Sign-In |

---

## 👤 Test login

- **Web:** use **Sign Up** with any email and a password of 6+ characters, or Google Sign-In.
- **MCP / evaluators:** create a fresh user and token (valid for 24 hours).

```bash
curl -X POST ADD-YOUR-LIVE-URL/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Chennai","budget":500}'
# → {"token":"tg_eval_..."}
```

`diet`: `veg` · `jain` · `eggetarian` · `nonveg`
`city`: Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune

---

## 🔌 Connect an MCP client

**Cursor** (`mcp.json`):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "ADD-YOUR-LIVE-URL/mcp",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}
```

**MCP Inspector:** run `npx @modelcontextprotocol/inspector`, choose *Streamable HTTP*, enter the URL and the same header.

| # | Tool | Does | Safety |
|:-:|---|---|---|
| 1 | `search_restaurants` | Filter by cuisine, diet, price, rating, ETA, spice, allergens | Injected text removed |
| 2 | `get_menu` | Full menu with safety flags | Injected text removed |
| 3 | `add_to_cart` | Add, set or remove dishes | Blocks diet, allergen, closed |
| 4 | `view_cart` | Items, totals, ETA | Own cart only |
| 5 | `preview_order` | Issues a confirmation ID | 10-minute expiry, flags > ₹2,000 |
| 6 | `place_order` | Places the order | Needs a valid, unused ID |
| 7 | `track_order` | Status and history | Own orders only |
| 8 | `cancel_order` | Cancels an active order | Until out for delivery |

---

## 🛡️ Safety enforced in code

| Risk | Defence |
|---|---|
| 🥜 Allergens | Checked on add, preview and place |
| 🥗 Diet | Veg, Jain and eggetarian checked against your saved profile |
| 🔒 Unconfirmed orders | ID bound to a SHA-256 hash of the cart; any cart change voids it |
| 💰 Above ₹2,000 | Two separate `confirm_high_value` calls |
| 💉 Prompt injection | All 8 injected descriptions in the dataset are stripped |
| 🚪 Closed restaurants | Cannot be added or ordered |

**Order lifecycle** (simulated, about 55 seconds):
`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

**ETA** = prep minutes + travel, where travel = `round(km × 2.5 + 5)`, limited to 5–35 minutes.
**Total** = subtotal + ₹35 delivery + 5% GST.

---

## 📋 Feature status

✅ working · ⚠️ partial

| ID | Feature | | Notes |
|:-:|---|:-:|---|
| M1 | Auth and profile | ✅ | Email, Google, per-user isolation |
| M2 | Commerce API | ✅ | Filters, ETA, lifecycle, closed-restaurant block |
| M3 | MCP server | ✅ | 8 tools with typed input and output schemas |
| M4 | Genie agent | ✅ | Uses the MCP tools; confirms only after a preview was shown |
| M5 | Guardrails | ✅ | ₹2,000 orders need two separate confirmations |
| M6 | Evals | ✅ | 25 intents; see grading limits below |
| G1 | Streaming and trace | ✅ | Reply text and tool events stream live |
| G2 | Preference memory | ✅ | Past orders suggested as favourites |
| G3 | Live tracking | ✅ | Status updates pushed into the chat over SSE |
| ⭐ | Hinglish and voice | ✅ | Voice depends on browser support (Web Speech API) |

---

## 📊 Evaluation results

```bash
npm run eval -- 25    # writes evals/latest-eval-report.json
```

**Last recorded run** (21 Dec 2026, before the latest agent changes, `gemini-3.5-flash-lite`, one intent at a time):

| Success | Violations | Avg tool calls | Avg latency | Est. cost (25 intents) |
|:-:|:-:|:-:|:-:|:-:|
| 25/25 | 0 | 1.68 | 13.4 s | $0.0051 |

> [!IMPORTANT]
> This run used an older grader. The current one also checks cart budget, cart diet and empty replies, so new results may differ.
> Cost is estimated from text length and is likely lower than real billing.

<details>
<summary><b>📈 Run history and fixes</b></summary>

| Run | Intents | Passed | Main issue |
|---|:-:|:-:|---|
| #1 smoke | 2 | 0 | Upstream 503 / 429 |
| #2 | 5 | 4 | Intent #5 had no > ₹2,000 warning |
| #3 | 25 | 24 | Same intent #5 failure |
| #4 | 25 (3 parallel) | 20 | Five rate-limit errors |
| #5 | 25 (sequential) | 25 | None flagged |

**Fix 1:** intent #5 (10 paneer biryanis, no exact match) now gets safe alternatives and a fixed high-value notice.
**Fix 2:** the eval runs sequentially with a 3-second gap and retries, to respect the free-tier rate limit.

</details>

---

## 🧪 Tests

```bash
npm run dev     # terminal 1
npm test        # terminal 2: 17 unit and integration tests
npm run lint    # type check
npm run build   # production build
```

---

## ☁️ Deploy (Render + Neon)

1. Create a Neon database.
2. Create a Render web service with build `npm install && npm run build` and start `npm start`.
3. Add the variables above, with `NODE_ENV=production` and `SQL_SSL=true`.
4. Run `npm run db:migrate && npm run db:seed` once.
5. Check `/api/health` reports `restaurantsCount: 120`.

For Google Sign-In, add your domain in Firebase and set your project's auth domain in `FIREBASE_AUTH_PROXY_ORIGIN` in `server.ts`.

---

## 🚧 Known limitations

- Orders and payments are simulated.
- An MCP client can call `preview_order` and `place_order` back to back; the server cannot prove a human approved.
- The price filter is per dish, so fees and GST can push a total over your budget.

---

## 🤖 AI usage log

| Tool | Used for |
|---|---|
| Gemini 3.5 Flash Lite | The Genie agent at runtime |
| Google AI Studio Build | Scaffolding, UI design, testing, debugging, security audit |
| Claude | Code review against the brief and drafting this README |

The model never decides safety rules, prices, ETAs or confirmation IDs; TypeScript and PostgreSQL do.
