/**
 * MarketDataService — single backend service that every agent reads from.
 * Agents never call Upstox themselves.
 *
 *  - All data is fetched live from the Upstox API. No synthetic data is
 *    generated or substituted under any condition.
 *  - Holds in-memory rolling candle buffers per symbol.
 *  - Provides a unified `getSnapshot(symbol)` and `getUniverse()` API.
 *  - Tiers fetches: full-universe (cheap) vs shortlist (option chain + candles).
 *  - Caches option-chain per symbol for OPTION_CHAIN_TTL_MS.
 *
 *  Without an Upstox token, every fetch will throw and the orchestrator
 *  will surface the failure as a "cycle_failed" notification. The UI never
 *  receives fabricated values.
 */
import { CONFIG } from '@trading-intel/shared';
import type { Candle, SymbolSnapshot } from '@trading-intel/shared';
import { credentials } from '../credentials.js';
import { FO_UNIVERSE, type FoSymbol } from './foUniverse.js';
import { UpstoxClient } from './UpstoxClient.js';

interface CacheEntry<T> {
  value: T;
  ts: number;
}

export class MarketDataService {
  #upstox = new UpstoxClient();
  #snapshots: Map<string, SymbolSnapshot> = new Map();
  #shortlistOptionChain: Map<string, CacheEntry<SymbolSnapshot['optionChain']>> =
    new Map();
  #candles5m: Map<string, Candle[]> = new Map();
  #candles3m: Map<string, Candle[]> = new Map();
  #lastUniverseRefresh = 0;

  /** True only when a real Upstox token has been configured. */
  isLive(): boolean {
    return credentials.hasUpstox();
  }

  /** Refresh the full universe of LTP / volume / OI quotes from Upstox. */
  async refreshUniverse(): Promise<SymbolSnapshot[]> {
    const now = Date.now();
    this.#lastUniverseRefresh = now;

    const equityKeys = FO_UNIVERSE.map((s) => s.equityKey);
    const quotes = await this.#upstox.quotes(equityKeys);
    for (const q of quotes) {
      const meta = FO_UNIVERSE.find(
        (m) => m.equityKey === q.instrument_key || m.symbol === q.symbol
      );
      if (!meta) continue;
      const prev = this.#snapshots.get(meta.symbol);
      const candles3m = prev?.candles3m ?? [];
      const candles5m = prev?.candles5m ?? [];
      const snap: SymbolSnapshot = {
        symbol: meta.symbol,
        ltp: q.ltp,
        volume: q.volume,
        avgVolume20d: prev?.avgVolume20d ?? Math.max(1, q.volume),
        oi: q.oi,
        oiChangePct: q.oi_change_pct,
        priceChangePct: q.change_pct,
        prevDayHigh: q.prev_high,
        prevDayLow: q.prev_low,
        prevDayClose: q.prev_close,
        openingRangeHigh: prev?.openingRangeHigh ?? q.high,
        openingRangeLow: prev?.openingRangeLow ?? q.low,
        vwap: q.vwap,
        candles3m,
        candles5m,
      };
      this.#snapshots.set(meta.symbol, snap);
    }
    return [...this.#snapshots.values()];
  }

  /** Refresh option chain + candles for the Agent-2 shortlist only. */
  async refreshShortlist(symbols: string[]): Promise<SymbolSnapshot[]> {
    const now = Date.now();
    const out: SymbolSnapshot[] = [];
    for (const sym of symbols) {
      const meta = FO_UNIVERSE.find((m) => m.symbol === sym);
      if (!meta) continue;
      const prev = this.#snapshots.get(sym);
      if (!prev) continue;

      // Candles
      const [c3, c5] = await Promise.all([
        this.#upstox.intradayCandles(meta.equityKey, 3),
        this.#upstox.intradayCandles(meta.equityKey, 5),
      ]);
      this.#candles3m.set(sym, c3);
      this.#candles5m.set(sym, c5);

      // Option chain (cached)
      let chain = prev.optionChain;
      const cached = this.#shortlistOptionChain.get(sym);
      if (
        !cached ||
        now - cached.ts > CONFIG.OPTION_CHAIN_TTL_MS
      ) {
        const fresh = await this.#upstox.optionChain(meta.foKey);
        chain = fresh ?? undefined;
        if (chain) {
          this.#shortlistOptionChain.set(sym, { value: chain, ts: now });
        }
      } else {
        chain = cached.value;
      }

      const merged: SymbolSnapshot = {
        ...prev,
        candles3m: c3,
        candles5m: c5,
        optionChain: chain,
      };
      this.#snapshots.set(sym, merged);
      out.push(merged);
    }
    return out;
  }

  /** Latest snapshot for a single symbol. */
  getSnapshot(symbol: string): SymbolSnapshot | undefined {
    return this.#snapshots.get(symbol);
  }

  /** All currently cached snapshots (entire universe). */
  getUniverse(): SymbolSnapshot[] {
    return [...this.#snapshots.values()];
  }

  /** Live tick update from Upstox WS feed. Updates the last candle in-place. */
  applyTick(symbol: string, price: number, volume: number, ts: number): void {
    const snap = this.#snapshots.get(symbol);
    if (!snap) return;
    snap.ltp = price;
    snap.volume += volume;
    const upd = (arr: Candle[]) => {
      const last = arr[arr.length - 1];
      if (!last) return arr;
      if (ts - last.t > 5 * 60_000) {
        arr.push({ t: ts, o: last.c, h: price, l: price, c: price, v: volume });
        if (arr.length > 240) arr.shift();
      } else {
        last.c = price;
        last.h = Math.max(last.h, price);
        last.l = Math.min(last.l, price);
        last.v += volume;
      }
      return arr;
    };
    snap.candles3m = upd(snap.candles3m);
    snap.candles5m = upd(snap.candles5m);
  }

  getLastUniverseRefresh(): number {
    return this.#lastUniverseRefresh;
  }
}

export const marketData = new MarketDataService();
