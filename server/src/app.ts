/**
 * Express + Socket.IO server.
 *
 * Architecture notes:
 *  - All Upstox + OpenRouter calls happen server-side only.
 *  - Credentials are kept in a process-local store; never logged, never
 *    sent back to the client (not even masked).
 *  - Socket events are narrow + typed; see @trading-intel/shared events.
 *  - REST polling fallback: see ./routes/api.ts.
 *  - In production (NODE_ENV=production), the server also serves the
 *    built React app from web/dist, so a single Render Web Service can
 *    host both the API and the UI on the same origin (no CORS friction
 *    for Socket.IO, single TLS cert, single health check).
 */
import express from 'express';
import cors from 'cors';
import { Server as IOServer } from 'socket.io';
import { createServer } from 'http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { CONFIG, EVENTS } from '@trading-intel/shared';
import type {
  ServerToClientEvents,
  ClientToServerEvents,
  ServerState,
} from '@trading-intel/shared';
import { SERVER_CONFIG } from './config.js';
import { credentials } from './credentials.js';
import { apiRouter } from './routes/api.js';
import { runOneCycle, getLastSetups, getCycleCount } from './orchestrator/scanCycle.js';

export type TypedServer = IOServer<ClientToServerEvents, ServerToClientEvents>;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Resolve the built React app directory.
 *  - In dev (tsx), web/dist usually doesn't exist — we just don't serve it.
 *  - In production, we look at ../web/dist (relative to server/src).
 */
function resolveWebDistDir(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../web/dist'),
    path.resolve(process.cwd(), 'web/dist'),
    path.resolve('/app/web/dist'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function buildApp() {
  const app = express();
  app.use(cors({ origin: SERVER_CONFIG.CORS_ORIGIN }));
  app.use(express.json());

  app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));
  app.use('/api', apiRouter);

  // Serve the built React app in production. Only mounted if web/dist exists.
  const webDist = resolveWebDistDir();
  if (webDist) {
    app.use(express.static(webDist, { maxAge: '1h', index: false }));
    // SPA fallback: any non-/api route returns index.html so React Router
    // (or in our case, the single-page app) handles it client-side.
    app.get(/^(?!\/api|\/socket\.io|\/health).*/, (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  const httpServer = createServer(app);
  const io: TypedServer = new IOServer(httpServer, {
    cors: { origin: SERVER_CONFIG.CORS_ORIGIN },
    // Socket.IO needs these for Render / proxies that buffer upgrades.
    transports: ['websocket', 'polling'],
    allowEIO3: true,
  });

  io.on('connection', (socket) => {
    // Send current state on connect
    const initial: ServerState = {
      status: credentials.hasUpstox() ? 'ready' : 'awaiting_upstox',
      aiEnabled: credentials.aiEnabled(),
      shortlistSize: 0,
      lastCycleTs: null,
      cycleCount: getCycleCount(),
      modelChoices: credentials.getModels(),
    };
    socket.emit(EVENTS.STATE, initial);

    // Replay the last known Master setups so a fresh client sees data
    // immediately instead of waiting for the next cycle tick.
    const last = getLastSetups();
    if (last.length) {
      socket.emit(EVENTS.MASTER, {
        setups: last,
        ts: last[0]?.timestamp ?? new Date().toISOString(),
        mode: credentials.aiEnabled() ? 'ai' : 'rule-based',
      });
    }

    socket.on(EVENTS.SUBMIT_CREDS, (payload, ack) => {
      const upstox = payload?.upstoxToken?.trim();
      if (!upstox) {
        ack({ ok: false, message: 'Upstox token is required' });
        socket.emit(EVENTS.ERROR, { message: 'Upstox token missing' });
        return;
      }
      credentials.set(upstox, payload.openrouterKey);
      ack({ ok: true });
      const next: ServerState = {
        status: 'ready',
        aiEnabled: credentials.aiEnabled(),
        shortlistSize: 0,
        lastCycleTs: null,
        cycleCount: 0,
        modelChoices: credentials.getModels(),
      };
      io.emit(EVENTS.STATE, next);
      // Kick a cycle immediately so the client sees data without waiting.
      void runOneCycle(io);
    });

    socket.on(EVENTS.SET_OPENROUTER, (key, ack) => {
      if (!credentials.hasUpstox()) {
        ack({ ok: false, message: 'Upstox token must be set first' });
        return;
      }
      // Replace OpenRouter key only — keep Upstox token intact.
      const existing = credentials.getUpstoxToken();
      credentials.set(existing, key);
      ack({ ok: true });
      io.emit(EVENTS.STATE, {
        status: 'ready',
        aiEnabled: credentials.aiEnabled(),
        shortlistSize: 0,
        lastCycleTs: null,
        cycleCount: getCycleCount(),
        modelChoices: credentials.getModels(),
      });
      // Re-run a cycle so the AI synthesis takes effect immediately.
      void runOneCycle(io);
    });

    socket.on(EVENTS.SET_MODELS, (payload) => {
      credentials.setModels(payload);
      io.emit(EVENTS.STATE, {
        status: credentials.hasUpstox() ? 'ready' : 'awaiting_upstox',
        aiEnabled: credentials.aiEnabled(),
        shortlistSize: 0,
        lastCycleTs: null,
        cycleCount: 0,
        modelChoices: credentials.getModels(),
      });
    });

    socket.on(EVENTS.ACK_NOTIFY, () => {
      // No-op for v1 — placeholder for future ack tracking.
    });
  });

  // Periodic scan cadence — full-universe + shortlist tier.
  let timer: NodeJS.Timeout | null = null;
  function startLoop() {
    if (timer) return;
    timer = setInterval(() => {
      void runOneCycle(io);
    }, CONFIG.FULL_UNIVERSE_INTERVAL_MS);
  }
  function stopLoop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }
  startLoop();

  return { app, io, httpServer, startLoop, stopLoop };
}
