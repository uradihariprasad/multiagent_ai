# Production image for Render / any Docker host.
# Single image hosts both the React SPA (built) and the Node API + Socket.IO.

# ─── 1. Install deps with full workspace context ────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* tsconfig.base.json ./
COPY shared/package.json   ./shared/
COPY server/package.json   ./server/
COPY web/package.json      ./web/
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

# ─── 2. Build the React SPA ─────────────────────────────────────
FROM deps AS web-build
COPY shared/ ./shared/
COPY web/    ./web/
RUN npm run build --workspace web

# ─── 3. Runtime image — Node service that also serves web/dist ──
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=10000

# Copy only what the server needs at runtime.
COPY package.json package-lock.json* tsconfig.base.json ./
COPY shared/  ./shared/
COPY server/  ./server/
COPY --from=web-build /app/web/dist ./web/dist

# Install prod deps for the server only (skip web devDeps).
RUN npm ci --omit=dev --workspace server --no-audit --no-fund \
 || npm install --omit=dev --workspace server --no-audit --no-fund

# Render health-check pings /health.
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:10000/health || exit 1

# Run server with tsx (no separate build step required; tsx reads .ts directly).
CMD ["npx", "-y", "tsx", "server/src/index.ts"]
