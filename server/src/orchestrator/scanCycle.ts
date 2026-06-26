/**
 * Orchestrator — runs the periodic scan cycle described in §5 of the spec.
 *
 * Cycle:
 *   1. MarketDataService.refreshUniverse()  (cheap)
 *   2. Agent 2 runs on the full universe -> shortlist
 *   3. For the shortlist: refresh option chain + candles (tiered)
 *   4. Agent 1 + Agent 3 run in parallel per shortlisted symbol
 *      (with per-agent timeouts and graceful degradation)
 *   5. Master Agent runs once shortlist agent outputs are in -> Top 3
 *   6. Emit narrow typed events; notify on material changes / high-conf.
 */
import { CONFIG, EVENTS } from '@trading-intel/shared';
import type {
  Agent1Output,
  Agent2Output,
  Agent3Output,
  MasterOutput,
  NotifyPayload,
  TradeSetup,
} from '@trading-intel/shared';
import { marketData } from '../services/MarketDataService.js';
import { runAgent2 } from '../agents/agent2.js';
import { runAgent1 } from '../agents/agent1.js';
import { runAgent3 } from '../agents/agent3.js';
import { runMaster, type MasterInput } from '../agents/master.js';
import type { TypedServer } from '../app.js';
import { credentials } from '../credentials.js';

interface CycleState {
  lastSetups: TradeSetup[];
  cycleCount: number;
  running: boolean;
}

const state: CycleState = {
  lastSetups: [],
  cycleCount: 0,
  running: false,
};

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T | null> {
  return Promise.race<T | null>([
    p,
    new Promise<T | null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]).then((v) => {
    if (v === null) {
      // We can't throw inside the race; we signal via null but the caller
      // also knows which call timed out by tagging.
      void label;
    }
    return v;
  });
}

function diffSetups(prev: TradeSetup[], next: TradeSetup[]): {
  newSymbols: string[];
  invalidatedSl: string[];
  invalidatedT1: string[];
} {
  const prevMap = new Map(prev.map((s) => [s.symbol, s]));
  const newSymbols: string[] = [];
  const invalidatedSl: string[] = [];
  const invalidatedT1: string[] = [];

  for (const n of next) {
    const p = prevMap.get(n.symbol);
    if (!p) newSymbols.push(n.symbol);
    else {
      // Live check: did price cross SL or target1 since last cycle?
      const ltp = marketData.getSnapshot(n.symbol)?.ltp;
      if (ltp != null) {
        if (n.direction === 'long') {
          if (ltp <= n.stoploss) invalidatedSl.push(n.symbol);
          else if (ltp >= n.target1) invalidatedT1.push(n.symbol);
        } else {
          if (ltp >= n.stoploss) invalidatedSl.push(n.symbol);
          else if (ltp <= n.target1) invalidatedT1.push(n.symbol);
        }
      }
    }
  }
  return { newSymbols, invalidatedSl, invalidatedT1 };
}

export async function runOneCycle(io: TypedServer): Promise<void> {
  if (state.running) return; // never overlap cycles
  // Live data only — without an Upstox token, the cycle is a no-op.
  if (!credentials.hasUpstox()) {
    return; // waiting for credentials — no synthetic data ever substitutes
  }
  state.running = true;
  const startedAt = Date.now();

  try {
    // 1. Universe refresh
    const universe = await marketData.refreshUniverse();

    // 2. Agent 2 — full universe shortlist
    const a2: Agent2Output = await runAgent2(universe);
    io.emit(EVENTS.AGENT2, a2);
    // eslint-disable-next-line no-console
    console.log(`[cycle] agent2: scanned=${a2.scannedCount} shortlist=${a2.shortlist.length}`);

    const shortlistSymbols = a2.shortlist.map((s) => s.symbol);
    if (!shortlistSymbols.length) {
      const empty: MasterOutput = {
        setups: [],
        ts: new Date().toISOString(),
        mode: credentials.aiEnabled() ? 'ai' : 'rule-based',
      };
      io.emit(EVENTS.MASTER, empty);
      return;
    }

    // 3. Tiered fetch — option chain + candles for the shortlist only
    await marketData.refreshShortlist(shortlistSymbols);

    // 4. Agents 1 + 3 in parallel per shortlisted symbol
    const a2BySymbol = new Map(a2.shortlist.map((s) => [s.symbol, s]));
    const masterInputs: MasterInput[] = [];
    const a1Tasks = shortlistSymbols.map(async (sym) => {
      const snap = marketData.getSnapshot(sym);
      if (!snap) return;
      const a1 = await withTimeout<Agent1Output>(runAgent1(snap), CONFIG.AGENT_TIMEOUT_MS, `A1 ${sym}`);
      if (a1) io.emit(EVENTS.AGENT1, a1);
    });
    const a3Tasks = shortlistSymbols.map(async (sym) => {
      const snap = marketData.getSnapshot(sym);
      if (!snap) return;
      const a3 = await withTimeout<Agent3Output>(runAgent3(snap), CONFIG.AGENT_TIMEOUT_MS, `A3 ${sym}`);
      if (a3) {
        io.emit(EVENTS.AGENT3, a3);
        const a1 = await withTimeout<Agent1Output>(
          runAgent1(snap),
          CONFIG.AGENT_TIMEOUT_MS,
          `A1' ${sym}`
        );
        if (a1) {
          const a2Item = a2BySymbol.get(sym);
          if (a2Item) {
            masterInputs.push({ a1, a2: a2Item, a3, snap });
          }
        }
      }
    });
    await Promise.allSettled([...a1Tasks, ...a3Tasks]);

    // 5. Master Agent — once per cycle on ≤25 candidates
    const master: MasterOutput = await runMaster(masterInputs);
    // Assign ranks (defensive — already done in runMasterRule but re-assert).
    master.setups = master.setups.slice(0, 3).map((s, i) => ({ ...s, rank: (i + 1) as 1 | 2 | 3 }));
    io.emit(EVENTS.MASTER, master);

    // 6. Notifications — diff vs previous cycle
    const diff = diffSetups(state.lastSetups, master.setups);
    if (diff.newSymbols.length) {
      for (const sym of diff.newSymbols) {
        const setup = master.setups.find((s) => s.symbol === sym);
        if (!setup) continue;
        const payload: NotifyPayload = {
          kind: 'new_top3',
          symbol: sym,
          message: `New Top-3 setup: ${sym} ${setup.direction.toUpperCase()} @ ${setup.entry}`,
          setup,
          ts: new Date().toISOString(),
        };
        io.emit(EVENTS.NOTIFY, payload);
      }
    }
    if (diff.invalidatedSl.length) {
      for (const sym of diff.invalidatedSl) {
        const payload: NotifyPayload = {
          kind: 'setup_invalidated_sl',
          symbol: sym,
          message: `${sym} hit stoploss — setup invalidated`,
          ts: new Date().toISOString(),
        };
        io.emit(EVENTS.NOTIFY, payload);
      }
    }
    if (diff.invalidatedT1.length) {
      for (const sym of diff.invalidatedT1) {
        const payload: NotifyPayload = {
          kind: 'setup_invalidated_t1',
          symbol: sym,
          message: `${sym} hit Target 1`,
          ts: new Date().toISOString(),
        };
        io.emit(EVENTS.NOTIFY, payload);
      }
    }
    if (
      master.setups.length &&
      master.setups[0].confidenceScore >= CONFIG.HIGH_CONFIDENCE_FLOOR
    ) {
      const top = master.setups[0];
      const prevTopConf = state.lastSetups[0]?.confidenceScore ?? 0;
      if (top.confidenceScore - prevTopConf >= 0.1) {
        const payload: NotifyPayload = {
          kind: 'confidence_spike',
          symbol: top.symbol,
          message: `${top.symbol} confidence spike to ${(top.confidenceScore * 100).toFixed(0)}%`,
          setup: top,
          ts: new Date().toISOString(),
        };
        io.emit(EVENTS.NOTIFY, payload);
      }
    }

    state.lastSetups = master.setups;
    state.cycleCount += 1;

    io.emit(EVENTS.STATE, {
      status: 'ready',
      aiEnabled: credentials.aiEnabled(),
      shortlistSize: shortlistSymbols.length,
      lastCycleTs: new Date().toISOString(),
      cycleCount: state.cycleCount,
      modelChoices: credentials.getModels(),
    });

    void startedAt;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : '';
    // eslint-disable-next-line no-console
    console.error(`[cycle] FAILED: ${message}\n${stack}`);
    io.emit(EVENTS.NOTIFY, {
      kind: 'cycle_failed',
      message: `Scan cycle failed: ${message}`,
      ts: new Date().toISOString(),
    });
  } finally {
    state.running = false;
  }
}

export function getLastSetups(): TradeSetup[] {
  return state.lastSetups;
}

export function getCycleCount(): number {
  return state.cycleCount;
}
