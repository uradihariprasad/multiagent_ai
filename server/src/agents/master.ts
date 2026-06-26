/**
 * Master Agent — Coordinator.
 *
 * Pure aggregator / ranker. NEVER overrides what sub-agents found.
 *  - Computes cross-agent agreement (named constant MIN_AGENT_AGREEMENT).
 *  - Builds the trade plan (entry / SL / targets) using the rule-based
 *    trade-plan rules + dynamic S/R overrides.
 *  - Constructs reasoningSummary by stitching factor strings — never
 *    free-form generation. The LLM (when present) may POLISH the prose
 *    but must preserve every factor key from the sub-agents.
 */
import { CONFIG } from '@trading-intel/shared';
import type {
  Agent1Output,
  Agent2ShortlistItem,
  Agent3Output,
  AgentAlignment,
  MasterOutput,
  SetupType,
  SymbolSnapshot,
  TradeSetup,
} from '@trading-intel/shared';
import { openrouter } from '../services/OpenRouterClient.js';
import { atr14, clamp01 } from './ruleBased.js';
import { credentials } from '../credentials.js';
import { MASTER_SYSTEM } from './prompts.js';
import { credentials as credStore } from '../credentials.js';

const MODEL_MASTER = () => credStore.getModels().master;

export interface MasterInput {
  a1: Agent1Output;
  a2: Agent2ShortlistItem;
  a3: Agent3Output;
  snap: SymbolSnapshot;
}

// ─── Direction inference per agent ─────────────────────────────────────────
function a1Direction(a1: Agent1Output): 'long' | 'short' | 'none' {
  if (a1.institutionalBias === 'accumulation') return 'long';
  if (a1.institutionalBias === 'distribution') return 'short';
  return 'none';
}

function a2Direction(a2: Agent2ShortlistItem): 'long' | 'short' | 'none' {
  const bullish: SetupType[] = ['breakout_pending', 'breaking_out'];
  const bearish: SetupType[] = ['breakdown_pending', 'breaking_down'];
  if (bullish.includes(a2.setupType)) return 'long';
  if (bearish.includes(a2.setupType)) return 'short';
  return 'none';
}

function a3Direction(a3: Agent3Output): 'long' | 'short' | 'none' {
  if (a3.structureCall === 'choppy_no_trade') return 'none';
  // Use VWAP/lastBos sign as the actual direction.
  if (a3.keyStructureLevels.lastBos != null) {
    return a3.keyStructureLevels.lastBos >= 0 ? 'long' : 'short';
  }
  // Fallback: mtfAlignment with bullish-vs-bearish implicit.
  if (a3.mtfAlignment === 'aligned' && a3.structureCall === 'continuation') {
    return 'long';
  }
  if (a3.structureCall === 'reversal') return 'short';
  return 'none';
}

// ─── Trade-plan construction ──────────────────────────────────────────────
export function buildTradePlan(
  input: MasterInput,
  direction: 'long' | 'short'
): Pick<TradeSetup, 'entry' | 'stoploss' | 'target1' | 'target2' | 'riskReward'> {
  const { snap } = input;
  const atr = atr14(snap.candles5m);
  const entry = snap.ltp;
  const risk = Math.max(atr * CONFIG.SL_ATR_MULTIPLE, entry * 0.003);
  const stoploss =
    direction === 'long' ? entry - risk : entry + risk;
  const target1 = direction === 'long' ? entry + risk * CONFIG.TARGET1_RR : entry - risk * CONFIG.TARGET1_RR;
  const target2 = direction === 'long' ? entry + risk * CONFIG.TARGET2_RR : entry - risk * CONFIG.TARGET2_RR;
  // Clamp targets to nearest dynamic S/R if closer & within 1.5× risk.
  const support = input.a1.dynamicSupport;
  const resistance = input.a1.dynamicResistance;
  const clamp = (val: number, levels: number[]) => {
    if (!levels.length) return val;
    const nearest = levels.reduce((acc, l) =>
      Math.abs(l - entry) < Math.abs(acc - entry) ? l : acc
    );
    if (Math.abs(nearest - val) <= risk * 1.5) return nearest;
    return val;
  };
  const finalT1 =
    direction === 'long' ? clamp(target1, resistance) : clamp(target1, support);
  const finalT2 =
    direction === 'long' ? clamp(target2, resistance) : clamp(target2, support);
  const riskReward = Math.abs(finalT1 - entry) / Math.max(0.0001, Math.abs(entry - stoploss));
  return {
    entry,
    stoploss,
    target1: finalT1,
    target2: finalT2,
    riskReward: Number(riskReward.toFixed(2)),
  };
}

// ─── Templated reasoningSummary (preserves explainability chain) ──────────
export function buildReasoningSummary(
  input: MasterInput,
  direction: 'long' | 'short',
  agreement: number
): string {
  const { a1, a2, a3 } = input;
  const lines: string[] = [];
  lines.push(
    `[Master] ${direction.toUpperCase()} bias with ${agreement}-of-3 agent agreement.`
  );
  lines.push(
    `[Agent 1 — Institutional] bias=${a1.institutionalBias}, signal=${a1.oiPriceSignal}, maxPain=${a1.maxPain.toFixed(2)}, conf=${(a1.confidence * 100).toFixed(0)}%.`
  );
  for (const [k, v] of Object.entries(a1.factors)) {
    lines.push(`  - A1.${k}: ${v}`);
  }
  lines.push(
    `[Agent 2 — Momentum] setup=${a2.setupType}, volSurge=${a2.volumeSurgeX.toFixed(2)}×, ΔOI=${a2.oiChangePct.toFixed(1)}%.`
  );
  for (const [k, v] of Object.entries(a2.factors)) {
    lines.push(`  - A2.${k}: ${v}`);
  }
  lines.push(
    `[Agent 3 — Structure] call=${a3.structureCall}, mtf=${a3.mtfAlignment}, conf=${(a3.confidence * 100).toFixed(0)}%.`
  );
  for (const [k, v] of Object.entries(a3.factors)) {
    lines.push(`  - A3.${k}: ${v}`);
  }
  return lines.join('\n');
}

// ─── Master ranking ───────────────────────────────────────────────────────
export function runMasterRule(inputs: MasterInput[]): MasterOutput {
  const candidates: TradeSetup[] = [];

  for (const input of inputs) {
    const directions = [
      a1Direction(input.a1),
      a2Direction(input.a2),
      a3Direction(input.a3),
    ].filter((d) => d !== 'none') as ('long' | 'short')[];

    if (!directions.length) continue;
    const counts = { long: 0, short: 0 };
    for (const d of directions) counts[d]++;
    const dominant =
      counts.long >= counts.short ? 'long' : 'short';
    const agreement =
      directions.length === 0 ? 0 : directions.filter((d) => d === dominant).length;

    if (agreement < CONFIG.MIN_AGENT_AGREEMENT) continue;

    const plan = buildTradePlan(input, dominant);
    const confidence = clamp01(
      CONFIG.CONFIDENCE_WEIGHTS.institutional * input.a1.confidence +
        CONFIG.CONFIDENCE_WEIGHTS.momentum * Math.min(1, input.a2.volumeSurgeX / 3) +
        CONFIG.CONFIDENCE_WEIGHTS.structure * input.a3.confidence +
        (agreement - 1) * 0.05
    );

    const alignment: AgentAlignment = {
      institutional: input.a1.institutionalBias,
      momentum: input.a2.setupType,
      structure: input.a3.structureCall,
      agreementCount: agreement,
    };

    candidates.push({
      rank: 3, // assigned after sort
      symbol: input.snap.symbol,
      direction: dominant,
      ...plan,
      dynamicSupport: input.a1.dynamicSupport,
      dynamicResistance: input.a1.dynamicResistance,
      confidenceScore: Number(confidence.toFixed(2)),
      agentAlignment: alignment,
      reasoningSummary: buildReasoningSummary(input, dominant, agreement),
      factorTrace: {
        agent1: input.a1.factors,
        agent2: input.a2.factors,
        agent3: input.a3.factors,
      },
      timestamp: new Date().toISOString(),
    });
  }

  candidates.sort((a, b) => b.confidenceScore - a.confidenceScore);
  const top = candidates.slice(0, 3);
  top.forEach((t, i) => (t.rank = (i + 1) as 1 | 2 | 3));

  return {
    setups: top,
    ts: new Date().toISOString(),
    mode: 'rule-based',
  };
}

// ─── Optional LLM polish — preserve factor trace verbatim ──────────────────
export async function runMaster(inputs: MasterInput[]): Promise<MasterOutput> {
  const rule = runMasterRule(inputs);
  if (!credentials.aiEnabled()) return rule;

  try {
    const user = JSON.stringify(
      {
        shortlistSize: inputs.length,
        rule_based_setups: rule.setups.map((s) => ({
          symbol: s.symbol,
          direction: s.direction,
          entry: s.entry,
          stoploss: s.stoploss,
          target1: s.target1,
          target2: s.target2,
          confidenceScore: s.confidenceScore,
          agentAlignment: s.agentAlignment,
          factorTrace: s.factorTrace,
        })),
      },
      null,
      2
    );
    const refined = await openrouter.chatJSON<MasterOutput>({
      model: MODEL_MASTER(),
      messages: [
        { role: 'system', content: MASTER_SYSTEM },
        { role: 'user', content: user },
      ],
      temperature: 0.15,
      max_tokens: 1500,
    });
    // Validate: every refined setup must reference a symbol that exists
    // in our rule-based output, and must NOT alter entry/SL/target numbers
    // beyond a 1% safety margin (this prevents the LLM from hallucinating
    // wildly different prices).
    const safe = refined.setups.filter((s) => {
      const r = rule.setups.find((rr) => rr.symbol === s.symbol);
      if (!r) return false;
      const ok =
        Math.abs(s.entry - r.entry) / r.entry < 0.01 &&
        Math.abs(s.stoploss - r.stoploss) / r.stoploss < 0.01 &&
        Math.abs(s.target1 - r.target1) / r.target1 < 0.01;
      return ok;
    });
    return {
      ...refined,
      setups: safe.length ? safe.slice(0, 3) : rule.setups,
      ts: new Date().toISOString(),
      mode: 'ai',
    };
  } catch {
    return rule;
  }
}
