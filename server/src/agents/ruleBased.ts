/**
 * Rule-based agent implementations.
 *
 * These are the deterministic trading-intelligence core of the system.
 * Every output MUST include a `factors` breakdown so the explainability
 * chain is preserved end-to-end. The optional AI layer (AgentX.llm.ts)
 * only ever refines / synthesizes on top of these values — it never
 * produces a bare score without factors.
 *
 * Conventions:
 *  - All confidence values are normalized to 0–1.
 *  - All "factors" are plain strings so the Master agent can stitch
 *    them into a templated reasoningSummary without free-form prose.
 */

import { CONFIG } from '@trading-intel/shared';
import type {
  Agent1Output,
  Agent2Output,
  Agent2ShortlistItem,
  Agent3Output,
  Candle,
  InstitutionalBias,
  OIPriceSignal,
  SetupType,
  StructureCall,
  SymbolSnapshot,
} from '@trading-intel/shared';
import { marketData } from '../services/MarketDataService.js';

// ─── Shared numeric helpers ────────────────────────────────────────────────
export function avg(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

export function std(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = avg(arr);
  const v = arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length;
  return Math.sqrt(v);
}

export function atr14(candles: Candle[]): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    const tr = Math.max(
      c.h - c.l,
      Math.abs(c.h - p.c),
      Math.abs(c.l - p.c)
    );
    trs.push(tr);
  }
  return avg(trs.slice(-14));
}

export function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

// ─── Agent 1 — Option Chain / Institutional ────────────────────────────────
export function runAgent1Rule(snap: SymbolSnapshot): Agent1Output {
  const factors: Record<string, string> = {};

  // 1. OI–price classification
  let signal: OIPriceSignal;
  if (snap.oiChangePct > 0 && snap.priceChangePct > 0) signal = 'LongBuildup';
  else if (snap.oiChangePct > 0 && snap.priceChangePct < 0) signal = 'ShortBuildup';
  else if (snap.oiChangePct < 0 && snap.priceChangePct > 0) signal = 'ShortCovering';
  else signal = 'LongUnwinding';
  factors['oi_price_signal'] = `${signal} (ΔOI ${snap.oiChangePct.toFixed(1)}%, ΔPx ${snap.priceChangePct.toFixed(2)}%)`;

  // 2. Option-chain-derived S/R + max pain
  let maxPain = snap.ltp;
  let support: number[] = [];
  let resistance: number[] = [];
  const chainConf: string[] = [];

  if (snap.optionChain) {
    const { ce, pe } = snap.optionChain;

    const totalOiAtStrike = new Map<number, number>();
    for (const leg of ce) totalOiAtStrike.set(leg.strike, (totalOiAtStrike.get(leg.strike) ?? 0) + leg.oi);
    for (const leg of pe) totalOiAtStrike.set(leg.strike, (totalOiAtStrike.get(leg.strike) ?? 0) + leg.oi);

    if (totalOiAtStrike.size) {
      maxPain = [...totalOiAtStrike.entries()].sort((a, b) => b[1] - a[1])[0][0];
    }

    support = pe
      .filter((l) => l.strike < snap.ltp)
      .sort((a, b) => b.oi - a.oi)
      .slice(0, 3)
      .map((l) => l.strike);

    resistance = ce
      .filter((l) => l.strike > snap.ltp)
      .sort((a, b) => b.oi - a.oi)
      .slice(0, 3)
      .map((l) => l.strike);

    // Concentration strength = top-3 strike OI as % of all strikes.
    const totalOi =
      ce.reduce((a, b) => a + b.oi, 0) + pe.reduce((a, b) => a + b.oi, 0);
    const top3Oi = [...ce, ...pe]
      .sort((a, b) => b.oi - a.oi)
      .slice(0, 3)
      .reduce((a, b) => a + b.oi, 0);
    const concentration = totalOi ? top3Oi / totalOi : 0;
    factors['oi_concentration'] = `top-3 strikes hold ${(concentration * 100).toFixed(1)}% of OI`;
    chainConf.push(`maxPain=${maxPain}`);
    chainConf.push(
      `nearestS=${support[0]?.toFixed(2) ?? 'n/a'}, nearestR=${resistance[0]?.toFixed(2) ?? 'n/a'}`
    );
  } else {
    factors['oi_concentration'] = 'option chain unavailable — using VWAP-based proxy';
    // Proxy: VWAP itself as a soft level, ORH/ORL as hard levels.
    support = [snap.openingRangeLow, snap.vwap].filter(Boolean);
    resistance = [snap.openingRangeHigh, snap.vwap].filter(Boolean);
  }

  // 3. Institutional bias from signal + bulk deals
  let bias: InstitutionalBias = 'neutral';
  if (signal === 'LongBuildup') bias = 'accumulation';
  else if (signal === 'ShortBuildup') bias = 'distribution';
  else if (signal === 'ShortCovering') bias = 'accumulation'; // shorts covering = supportive flow
  else if (signal === 'LongUnwinding') bias = 'distribution';

  const hasBulk = (snap.bulkDeals?.length ?? 0) > 0;
  if (hasBulk) {
    const netBuy =
      (snap.bulkDeals ?? []).filter((b) => b.side === 'buy').length -
      (snap.bulkDeals ?? []).filter((b) => b.side === 'sell').length;
    if (netBuy > 0 && bias !== 'distribution') bias = 'accumulation';
    if (netBuy < 0 && bias !== 'accumulation') bias = 'distribution';
    factors['bulk_deals'] = `net=${netBuy > 0 ? 'buy' : netBuy < 0 ? 'sell' : 'flat'} (${snap.bulkDeals?.length ?? 0} deals)`;
  } else {
    factors['bulk_deals'] = 'none available';
  }

  factors['bias'] = bias;
  factors['signal'] = signal;
  factors['chain_meta'] = chainConf.join('; ') || 'no chain';

  // 4. Confidence
  const signalMagnitude = clamp01(
    (Math.abs(snap.oiChangePct) / 8) * 0.5 +
      (Math.abs(snap.priceChangePct) / 2) * 0.5
  );
  const chainStrength = snap.optionChain ? 0.7 : 0.3;
  const bulkBoost = hasBulk ? 0.15 : 0;
  const confidence = clamp01(0.45 + signalMagnitude * 0.35 + chainStrength * 0.2 - 0.2 + bulkBoost);
  factors['confidence_basis'] = `signalMag=${signalMagnitude.toFixed(2)}, chain=${chainStrength}, bulk=${bulkBoost}`;

  return {
    symbol: snap.symbol,
    institutionalBias: bias,
    oiPriceSignal: signal,
    dynamicSupport: support,
    dynamicResistance: resistance,
    maxPain,
    confidence,
    factors,
    mode: 'rule-based',
  };
}

// ─── Agent 2 — Momentum / Breakout Scanner ─────────────────────────────────
export function runAgent2Rule(snaps: SymbolSnapshot[]): Agent2Output {
  const universe = snaps.length ? snaps : marketData.getUniverse();
  const candidates = universe
    .map((s) => scoreCandidate(s))
    .filter((c) => c.eligible)
    .sort((a, b) => b.score - a.score)
    .slice(0, CONFIG.SHORTLIST_SIZE);

  const shortlist: Agent2ShortlistItem[] = candidates.map((c) => ({
    symbol: c.snap.symbol,
    setupType: c.setupType,
    volumeSurgeX: c.volumeSurgeX,
    oiChangePct: c.snap.oiChangePct,
    rsRank: c.rsRank,
    factors: c.factors,
  }));

  return {
    shortlist,
    scannedCount: universe.length,
    ts: new Date().toISOString(),
    mode: 'rule-based',
  };
}

interface ScoredCandidate {
  snap: SymbolSnapshot;
  score: number;
  eligible: boolean;
  setupType: SetupType;
  volumeSurgeX: number;
  rsRank: number;
  factors: Record<string, string>;
}

function scoreCandidate(snap: SymbolSnapshot): ScoredCandidate {
  const factors: Record<string, string> = {};

  const volumeSurgeX =
    snap.avgVolume20d > 0 ? snap.volume / snap.avgVolume20d : 1;
  factors['volume_surge'] = `${volumeSurgeX.toFixed(2)}× vs 20d avg`;

  const absPxChg = Math.abs(snap.priceChangePct);
  const absOiChg = Math.abs(snap.oiChangePct);
  factors['price_change'] = `${snap.priceChangePct.toFixed(2)}%`;
  factors['oi_change'] = `${snap.oiChangePct.toFixed(2)}%`;

  // Proximity to key breakout/breakdown levels (0 = at level, 1 = far away).
  const proximityUp = snap.prevDayHigh
    ? Math.max(0, (snap.prevDayHigh - snap.ltp) / snap.prevDayHigh)
    : 1;
  const proximityDown = snap.prevDayLow
    ? Math.max(0, (snap.ltp - snap.prevDayLow) / snap.prevDayLow)
    : 1;
  const proximityScore = Math.min(proximityUp, proximityDown);
  factors['level_proximity'] = `within ${(proximityScore * 100).toFixed(1)}% of prevH/L`;

  // Relative-strength proxy: how far above zero the price change is vs the universe.
  // Set later when we know the universe median; place-holder first.
  const rsRank = 0;
  factors['rs_rank'] = `pending universe-rank`;

  const eligible =
    volumeSurgeX >= CONFIG.MIN_VOLUME_SURGE_X ||
    absPxChg >= CONFIG.MIN_PRICE_CHANGE_PCT;

  // Setup type from price action + levels
  let setupType: SetupType;
  if (snap.ltp >= snap.prevDayHigh && volumeSurgeX >= 1.5) {
    setupType = 'breaking_out';
  } else if (snap.ltp <= snap.prevDayLow && volumeSurgeX >= 1.5) {
    setupType = 'breaking_down';
  } else if (
    snap.priceChangePct > 0 &&
    proximityUp < 0.005 &&
    volumeSurgeX >= CONFIG.MIN_VOLUME_SURGE_X
  ) {
    setupType = 'breakout_pending';
  } else if (
    snap.priceChangePct < 0 &&
    proximityDown < 0.005 &&
    volumeSurgeX >= CONFIG.MIN_VOLUME_SURGE_X
  ) {
    setupType = 'breakdown_pending';
  } else if (snap.priceChangePct > 0) {
    setupType = 'breakout_pending';
  } else {
    setupType = 'breakdown_pending';
  }
  factors['setup_type'] = setupType;

  // Composite score
  const score =
    Math.min(volumeSurgeX, 4) * 0.35 +
    Math.min(absPxChg / 2, 1) * 0.30 +
    Math.min(absOiChg / 10, 1) * 0.15 +
    (1 - proximityScore) * 0.20;

  return {
    snap,
    score,
    eligible,
    setupType,
    volumeSurgeX,
    rsRank,
    factors,
  };
}

/** Re-rank by relative strength AFTER we know the universe. */
export function rankByRS(shortlist: Agent2ShortlistItem[]): Agent2ShortlistItem[] {
  const all = marketData.getUniverse();
  const median = (() => {
    const arr = all.map((s) => s.priceChangePct).sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)] ?? 0;
  })();
  return shortlist
    .map((item) => {
      const snap = all.find((s) => s.symbol === item.symbol);
      const rs = snap ? snap.priceChangePct - median : 0;
      return { ...item, rsRank: rs };
    })
    .sort((a, b) => b.rsRank - a.rsRank);
}

// ─── Agent 3 — Structure / Continuation-Reversal ───────────────────────────
export function runAgent3Rule(snap: SymbolSnapshot): Agent3Output {
  const factors: Record<string, string> = {};

  const c3 = snap.candles3m ?? [];
  const c5 = snap.candles5m ?? [];

  const s3 = detectStructure(c3, snap.vwap);
  const s5 = detectStructure(c5, snap.vwap);
  factors['3m_trend'] = s3.trend;
  factors['5m_trend'] = s5.trend;
  factors['3m_bos'] = s3.lastBos?.toFixed(2) ?? 'none';
  factors['5m_bos'] = s5.lastBos?.toFixed(2) ?? 'none';

  // FVGs (top 3 most recent on 5m, since they are more meaningful)
  const fvg5 = detectFVG(c5).slice(-3);
  factors['fvg_zones_5m'] = fvg5.length
    ? fvg5.map((z) => `[${z[0].toFixed(2)}-${z[1].toFixed(2)}]`).join(',')
    : 'none';

  // VWAP behaviour
  const recent3 = c3.slice(-10);
  const aboveVwap = recent3.filter((c) => c.c > snap.vwap).length;
  const belowVwap = recent3.length - aboveVwap;
  factors['vwap_recent_3m'] = `${aboveVwap} above / ${belowVwap} below`;
  const vwapBias = aboveVwap >= 7 ? 'bullish' : belowVwap >= 7 ? 'bearish' : 'mixed';
  factors['vwap_bias'] = vwapBias;

  // MTF alignment
  const aligned =
    s3.trend === s5.trend && s3.trend !== 'range';
  const mtfAlignment: 'aligned' | 'conflicting' = aligned ? 'aligned' : 'conflicting';
  factors['mtf'] = mtfAlignment;

  // Structure call
  let call: StructureCall;
  if (!aligned) {
    call = 'choppy_no_trade';
  } else if (s3.bosAgainstTrend && s5.bosAgainstTrend) {
    call = 'reversal';
  } else if (s3.hasBosInTrend && s5.hasBosInTrend) {
    call = 'continuation';
  } else {
    call = 'choppy_no_trade';
  }
  factors['structure_call'] = call;

  // Confidence
  const structureClarity = s3.swingCount >= 3 && s5.swingCount >= 3 ? 1 : 0.5;
  const vwapAlignment = vwapBias !== 'mixed' && aligned ? 1 : 0.4;
  const confidence = clamp01(
    0.4 +
      (call === 'continuation' ? 0.25 : call === 'reversal' ? 0.15 : 0.05) +
      structureClarity * 0.15 +
      vwapAlignment * 0.20
  );
  factors['confidence_basis'] =
    `clarity=${structureClarity}, vwapAlign=${vwapAlignment}, call=${call}`;

  return {
    symbol: snap.symbol,
    structureCall: call,
    mtfAlignment,
    keyStructureLevels: {
      lastBos: s5.lastBos,
      lastChoch: s5.lastChoch,
      fvgZones: fvg5,
    },
    confidence,
    factors,
    mode: 'rule-based',
  };
}

interface StructureState {
  trend: 'up' | 'down' | 'range';
  swingCount: number;
  hasBosInTrend: boolean;
  bosAgainstTrend: boolean;
  lastBos: number | null;
  lastChoch: number | null;
}

function detectStructure(candles: Candle[], vwap: number): StructureState {
  if (candles.length < 20) {
    return {
      trend: 'range',
      swingCount: 0,
      hasBosInTrend: false,
      bosAgainstTrend: false,
      lastBos: null,
      lastChoch: null,
    };
  }
  // 5-bar pivot swing highs/lows.
  const swingHighs: { i: number; price: number }[] = [];
  const swingLows: { i: number; price: number }[] = [];
  for (let i = 5; i < candles.length - 5; i++) {
    const win = candles.slice(i - 5, i + 6);
    const cur = candles[i];
    if (cur.h === Math.max(...win.map((w) => w.h))) swingHighs.push({ i, price: cur.h });
    if (cur.l === Math.min(...win.map((w) => w.l))) swingLows.push({ i, price: cur.l });
  }
  // Initial trend = last two swing highs/lows.
  let trend: 'up' | 'down' | 'range' = 'range';
  if (swingHighs.length >= 2 && swingLows.length >= 2) {
    const lastH = swingHighs[swingHighs.length - 1].price;
    const prevH = swingHighs[swingHighs.length - 2].price;
    const lastL = swingLows[swingLows.length - 1].price;
    const prevL = swingLows[swingLows.length - 2].price;
    if (lastH > prevH && lastL > prevL) trend = 'up';
    else if (lastH < prevH && lastL < prevL) trend = 'down';
  }

  // BOS: latest close breaking the most recent swing in the trend direction.
  let lastBos: number | null = null;
  let hasBosInTrend = false;
  let bosAgainstTrend = false;
  const last = candles[candles.length - 1].c;
  const prev2 = candles[candles.length - 3]?.c ?? last;
  if (trend === 'up' && swingHighs.length) {
    const ref = swingHighs[swingHighs.length - 1].price;
    if (last > ref && prev2 <= ref) {
      lastBos = ref;
      hasBosInTrend = true;
    }
    // CHoCH: broke a swing LOW while trend was up.
    if (swingLows.length && last < swingLows[swingLows.length - 1].price && prev2 >= swingLows[swingLows.length - 1].price) {
      bosAgainstTrend = true;
    }
  } else if (trend === 'down' && swingLows.length) {
    const ref = swingLows[swingLows.length - 1].price;
    if (last < ref && prev2 >= ref) {
      lastBos = ref;
      hasBosInTrend = true;
    }
    if (swingHighs.length && last > swingHighs[swingHighs.length - 1].price && prev2 <= swingHighs[swingHighs.length - 1].price) {
      bosAgainstTrend = true;
    }
  }

  // VWAP-cross refinement: if price has been holding above VWAP while trend=up,
  // confidence in the trend goes up. The caller reads vwap via factors.
  void vwap;

  return {
    trend,
    swingCount: swingHighs.length + swingLows.length,
    hasBosInTrend,
    bosAgainstTrend,
    lastBos,
    lastChoch: trend === 'up' ? lastBos : null,
  };
}

function detectFVG(candles: Candle[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 2; i < candles.length; i++) {
    const a = candles[i - 2];
    const c = candles[i];
    // Bullish FVG: a.h < c.l
    if (a.h < c.l) out.push([a.h, c.l]);
    // Bearish FVG: a.l > c.h
    else if (a.l > c.h) out.push([c.h, a.l]);
  }
  return out;
}
