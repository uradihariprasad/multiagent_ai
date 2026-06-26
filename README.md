# Trading Intel — Multi-Agent AI Trading Intelligence Bot

A web app that scans the **NSE F&O universe** with a 4-agent AI system and surfaces the **Top 3 intraday trade setups** with entry, target, stoploss, dynamic support/resistance, and a confidence score — pushed to the dashboard over WebSockets in real time.

**All data is fetched live from the Upstox API v2.** The server does not generate, simulate, or substitute any market data under any condition. Without an Upstox access token, the scan cycle does not run and the dashboard shows no fabricated values.

## Deploy to Render (one-click Blueprint)

The fastest path — Render reads `render.yaml` and creates the service automatically.

1. **Push this repo to GitHub** (public or private).
2. In Render, click **New + → Blueprint** → connect the repo.
3. Render detects `render.yaml` and creates a single **Web Service** named `trading-intel` on the Starter plan ($7/mo, always-on). Switch to **Free** if you don't mind 15-min idle sleeps.
4. Wait for the first build (~2–3 min). When the deploy turns green, Render gives you a URL like `https://trading-intel.onrender.com`.
5. Open it. The login screen appears. Paste your **Upstox access token** (and optionally an OpenRouter key) — that's it.

That's the whole deployment. No databases to provision, no environment variables to set, no secrets to commit. The Upstox token is supplied per-session through the login screen and lives only in process memory; restarting the service clears it.

### Why a single Web Service (not split)?

The Node service already serves both the API + Socket.IO and the built React SPA from the same port. This avoids CORS friction for Socket.IO, gives you one TLS cert, one health check, and one URL to remember. If you outgrow this later, splitting into a Render Static Site + a Render Web Service is a 5-minute change — see "Splitting later" below.

### Manual setup (alternative to the Blueprint)

If you prefer not to use `render.yaml`:

1. New → **Web Service** → connect the repo.
2. **Runtime:** Docker.
3. **Dockerfile path:** `./Dockerfile`.
4. **Plan:** Starter (or Free).
5. **Health check path:** `/health`.
6. **Environment variables:**
   - `NODE_ENV` = `production`
   - `PORT` = `10000`
   - `CORS_ORIGIN` = `https://<your-service>.onrender.com` (set after first deploy)
7. Click **Create Web Service**.

### What the Dockerfile does

Three stages, kept small with `node:20-alpine`:

1. **deps** — installs all workspaces.
2. **web-build** — runs `vite build`, produces `web/dist/`.
3. **runtime** — copies the server source + the prebuilt `web/dist/` into the final image. The Node service serves `web/dist/` via `express.static` and falls back to `index.html` for any non-`/api` route (single-page-app routing). Socket.IO upgrades work on the same port with no extra config.

### Why Socket.IO works on Render

Render Web Services support WebSockets natively (the service listens on a single HTTP port that handles both regular requests and WS upgrades). Socket.IO's `transports: ['websocket', 'polling']` lets it negotiate the best transport. The included `HEALTHCHECK` in the Dockerfile pings `/health` every 30s so Render keeps the instance warm.

### Why credentials aren't env vars

Putting `UPSTOX_TOKEN` in Render's env-var panel would mean **every visitor to your dashboard would share one user's Upstox account** — catastrophic for a multi-user app, and a serious credential-leak surface. Instead, the login screen accepts the token per-browser, the server holds it in a process-local closure, and it's gone the moment the service restarts. Each user authenticates against Upstox themselves.

### Splitting later (when you outgrow single-service)

If you need a global CDN for the SPA:

1. Add a **Static Site** service in Render pointing at `web/dist` (build command `npm run build --workspace web`, publish dir `web/dist`).
2. In the Static Site's **Redirects/Rewrites** tab, add a fallback rewrite `/` → `/index.html` (200 status) for SPA routing.
3. In the Web Service's environment variables, set `CORS_ORIGIN` to the Static Site's URL.
4. The Web Service no longer needs to serve `web/dist` — the conditional `resolveWebDistDir()` in `server/src/app.ts` already handles the case where the folder is absent.

## Local development

```bash
npm install
npm run dev          # boots server :4000 + web :5173 with Vite dev proxy
```

Open http://localhost:5173, paste your Upstox access token, and the live data flows.

## Architecture

```
trading-intel-bot/
├── shared/   # Strict TypeScript types + named config constants — imported by both sides
├── server/   # Node + Express + Socket.IO. Holds credentials in-memory only.
└── web/      # React + Vite + TradingView Lightweight Charts.
```

### The agents

| Agent | Role | Runs on |
|-------|------|---------|
| **1 — Option Chain & Institutional** | OI-price classification, dynamic S/R from OI walls, max pain, bulk-deal cross-reference | Agent-2 shortlist only |
| **2 — Momentum / Breakout Scanner** | Filters ~50 F&O symbols to top N momentum setups by vol surge, OI change, RS, level proximity | Full universe, every cycle |
| **3 — Deep Technical / Continuation-Reversal** | Market structure (BOS, CHoCH, FVG, order blocks), VWAP behaviour, MTF alignment | Shortlist only |
| **Master Coordinator** | Aggregates, enforces 2-of-3 agreement, ranks, produces Top-3 trade plans with templated reasoningSummary | Once per cycle on ≤25 candidates |

Every agent output includes a `factors` breakdown so the explainability chain is preserved end-to-end. AI synthesis never overrides rule-based outputs — it only refines them.

## Highlights

- **Live data only — no synthetic / mock / fallback data.** Every quote, candle, and option-chain entry is fetched from the real Upstox API.
- **Credentials never touch disk, logs, or the browser.** They're held in a process-local store and wiped on restart.
- **Narrow typed events:** `state:update`, `agent1:update`, `agent2:update`, `agent3:update`, `master:setups`, `notify` — never one monolithic payload. A REST fallback (`/api/state`, `/api/top3`, `/api/snapshot/:symbol`, `/api/universe`) catches clients that miss a socket event.
- **Cost-tiered AI calls.** Agent 2 uses a cheap model on the full universe. Agents 1 & 3 use a stronger model on the post-filter shortlist only. The Master uses the strongest model once per cycle. All three model choices are user-controlled via the Models dropdown.
- **Option-chain caching** (default 35s TTL) prevents redundant Upstox calls within a cycle.
- **Per-agent timeouts** (12s) with graceful degradation.
- **Browser Web Notifications API** wired for high-confidence setups / stop-hit events.
- **Strict TypeScript end-to-end** with shared types in `shared/src` so frontend and backend can never drift.

## Config

All tunable constants live in **`shared/src/config.ts`**:

- `FULL_UNIVERSE_INTERVAL_MS` (default 75s) — full-universe snapshot cadence.
- `SHORTLIST_SIZE` (default 20) — top N symbols after Agent 2.
- `MIN_VOLUME_SURGE_X` (default 1.6×) — shortlist eligibility floor.
- `MIN_AGENT_AGREEMENT` (default 2) — minimum cross-agent agreement for a Top-3 setup.
- `HIGH_CONFIDENCE_FLOOR` (default 0.72) — threshold for "confidence spike" notifications.
- `SL_ATR_MULTIPLE`, `TARGET1_RR`, `TARGET2_RR` — trade-plan construction.
- Per-agent model defaults.

## Cost controls

| Call | Frequency | Universe | Model tier |
|------|-----------|----------|------------|
| `/market-quote/quotes` (Upstox) | every 75 s | full | — |
| `/option/chain` (Upstox) | per cycle, cached 35 s | shortlist only | — |
| `/historical-candle/intraday` (Upstox) | per cycle | shortlist only | — |
| Agent 2 (LLM) | every cycle | full | cheap |
| Agents 1 & 3 (LLM) | every cycle | shortlist | stronger |
| Master (LLM) | once per cycle | ≤25 candidates | strongest |

## What this is NOT

- Not an automated order-execution system. It surfaces setups for a human to evaluate and place manually.
- Not financial advice. Decision-support tooling only.
- Not a persistence layer — v1 holds state in process memory.
- **Not a demo / paper-trading tool.** Without a live Upstox token, the system will not run.
