/**
 * Minimal Upstox API v2 client.
 * Server-side only. Bearer token pulled from CredentialStore on each call.
 */
import axios, { type AxiosInstance } from 'axios';
import { SERVER_CONFIG } from '../config.js';
import { credentials } from '../credentials.js';
import type { Candle, OptionChainSlice, OptionLeg } from '@trading-intel/shared';

export interface MarketQuote {
  symbol: string;
  instrument_key: string;
  ltp: number;
  volume: number;
  oi: number;
  oi_change_pct: number;
  change_pct: number;
  prev_high: number;
  prev_low: number;
  prev_close: number;
  open: number;
  high: number;
  low: number;
  close: number;
  vwap: number;
}

export class UpstoxClient {
  #http: AxiosInstance;

  constructor() {
    this.#http = axios.create({
      baseURL: SERVER_CONFIG.UPSTOX_BASE,
      timeout: 15_000,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  #authHeaders() {
    return {
      Authorization: `Bearer ${credentials.getUpstoxToken()}`,
      Accept: 'application/json',
    };
  }

  /**
   * Batch LTP/volume/OI for a list of instrument keys.
   * Upstox supports up to ~500 instruments per call; we chunk defensively.
   */
  async quotes(instrumentKeys: string[]): Promise<MarketQuote[]> {
    if (!instrumentKeys.length) return [];
    const out: MarketQuote[] = [];
    const CHUNK = 50;
    for (let i = 0; i < instrumentKeys.length; i += CHUNK) {
      const slice = instrumentKeys.slice(i, i + CHUNK);
      const url = `/market-quote/quote/l-snapshot?instrument_key=${encodeURIComponent(
        slice.join(',')
      )}`;
      const res = await this.#http.get(url, { headers: this.#authHeaders() });
      const data = res.data?.data ?? [];
      for (const row of data) {
        out.push({
          symbol: row.tradingsymbol ?? row.symbol ?? '',
          instrument_key: row.instrument_key ?? '',
          ltp: Number(row.last_price ?? row.ltp ?? 0),
          volume: Number(row.volume ?? 0),
          oi: Number(row.oi ?? 0),
          oi_change_pct: Number(row.oi_change_percent ?? row.oi_change_pct ?? 0),
          change_pct: Number(row.net_change_pct ?? row.change_pct ?? 0),
          prev_high: Number(row.ohlc?.high ?? row.prev_high ?? 0),
          prev_low: Number(row.ohlc?.low ?? row.prev_low ?? 0),
          prev_close: Number(row.ohlc?.close ?? row.prev_close ?? 0),
          open: Number(row.ohlc?.open ?? 0),
          high: Number(row.ohlc?.high ?? 0),
          low: Number(row.ohlc?.low ?? 0),
          close: Number(row.ohlc?.close ?? 0),
          vwap: Number(row.vwap ?? 0),
        });
      }
    }
    return out;
  }

  /** 3-min or 5-min intraday candles for an instrument. */
  async intradayCandles(
    instrumentKey: string,
    intervalMinutes: 3 | 5,
    lookback = 200
  ): Promise<Candle[]> {
    const unit = intervalMinutes === 3 ? '3minute' : '5minute';
    const url = `/historical-candle/intraday/${unit}/${encodeURIComponent(
      instrumentKey
    )}`;
    const res = await this.#http.get(url, {
      headers: this.#authHeaders(),
      params: { lookback },
    });
    const rows: unknown[] = res.data?.data?.candles ?? [];
    return (rows as Array<[string, number, number, number, number, number]>)
      .map(([t, o, h, l, c, v]) => ({
        t: new Date(t).getTime(),
        o,
        h,
        l,
        c,
        v,
      }))
      .sort((a, b) => a.t - b.t);
  }

  /** Option chain for an underlying. Returns CE/PE legs around ATM. */
  async optionChain(
    instrumentKey: string,
    expiry = 'WEEKLY'
  ): Promise<OptionChainSlice | null> {
    try {
      const res = await this.#http.get(
        `/option/chain/${encodeURIComponent(instrumentKey)}`,
        {
          headers: this.#authHeaders(),
          params: { expiry },
        }
      );
      const arr: Array<{
        strike_price: number;
        call_options?: {
          instrument_key: string;
          oi: number;
          change_oi?: number;
          iv?: number;
          last_price?: number;
          greeks?: { delta?: number };
        };
        put_options?: {
          instrument_key: string;
          oi: number;
          change_oi?: number;
          iv?: number;
          last_price?: number;
          greeks?: { delta?: number };
        };
      }> = res.data?.data ?? [];
      if (!arr.length) return null;

      const ce: OptionLeg[] = [];
      const pe: OptionLeg[] = [];
      for (const row of arr) {
        if (row.call_options) {
          ce.push({
            strike: row.strike_price,
            oi: row.call_options.oi ?? 0,
            oiChangePct:
              row.call_options.oi && row.call_options.change_oi
                ? (row.call_options.change_oi / row.call_options.oi) * 100
                : 0,
            iv: row.call_options.iv ?? 0,
            ltp: row.call_options.last_price ?? 0,
            delta: row.call_options.greeks?.delta,
          });
        }
        if (row.put_options) {
          pe.push({
            strike: row.strike_price,
            oi: row.put_options.oi ?? 0,
            oiChangePct:
              row.put_options.oi && row.put_options.change_oi
                ? (row.put_options.change_oi / row.put_options.oi) * 100
                : 0,
            iv: row.put_options.iv ?? 0,
            ltp: row.put_options.last_price ?? 0,
            delta: row.put_options.greeks?.delta,
          });
        }
      }
      // ATM strike is the one closest to the underlying LTP — caller passes spot.
      const spot =
        (ce[0]?.strike ?? 0) +
        Math.round((pe[0]?.strike ?? 0) - (ce[0]?.strike ?? 0)) / 2;
      const atm = arr.reduce((closest, r) => {
        const d = Math.abs(r.strike_price - spot);
        return d < Math.abs(closest.strike_price - spot) ? r : closest;
      }, arr[0]).strike_price;
      return { atmStrike: atm, ce, pe };
    } catch {
      return null;
    }
  }
}
