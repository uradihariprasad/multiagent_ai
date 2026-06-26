/**
 * REST polling fallback for clients that miss a socket event.
 * All routes are read-only and return no secrets.
 */
import { Router, type Request, type Response } from 'express';
import type { ServerState, TradeSetup } from '@trading-intel/shared';
import { marketData } from '../services/MarketDataService.js';
import { credentials } from '../credentials.js';
import { getCycleCount, getLastSetups } from '../orchestrator/scanCycle.js';

export const apiRouter = Router();

apiRouter.get('/state', (_req: Request, res: Response) => {
  const state: ServerState = {
    status: credentials.hasUpstox() ? 'ready' : 'awaiting_upstox',
    aiEnabled: credentials.aiEnabled(),
    shortlistSize: 0,
    lastCycleTs: null,
    cycleCount: getCycleCount(),
    modelChoices: credentials.getModels(),
  };
  res.json(state);
});

apiRouter.get('/top3', (_req: Request, res: Response) => {
  const setups: TradeSetup[] = getLastSetups();
  res.json({ setups, ts: new Date().toISOString() });
});

apiRouter.get('/snapshot/:symbol', (req: Request, res: Response) => {
  const sym = String(req.params.symbol).toUpperCase();
  const snap = marketData.getSnapshot(sym);
  if (!snap) {
    res.status(404).json({ message: `no snapshot for ${sym}` });
    return;
  }
  res.json(snap);
});

apiRouter.get('/universe', (_req: Request, res: Response) => {
  // Don't return full candle arrays here — just the quote surface.
  const list = marketData.getUniverse().map((s) => ({
    symbol: s.symbol,
    ltp: s.ltp,
    volume: s.volume,
    avgVolume20d: s.avgVolume20d,
    oi: s.oi,
    oiChangePct: s.oiChangePct,
    priceChangePct: s.priceChangePct,
    prevDayHigh: s.prevDayHigh,
    prevDayLow: s.prevDayLow,
    vwap: s.vwap,
  }));
  res.json({ count: list.length, symbols: list });
});
