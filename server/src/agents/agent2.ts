/**
 * Agent 2 — Momentum / Breakout Scanner.
 *
 * Runs on the FULL universe every cycle (cheap). Cost-controlled: uses
 * the cheaper default model tier; rule-based output is always produced
 * first as ground truth, then optionally refined by the LLM.
 */
import { credentials } from '../credentials.js';
import { CONFIG } from '@trading-intel/shared';
import type { Agent2Output, SymbolSnapshot } from '@trading-intel/shared';
import { openrouter } from '../services/OpenRouterClient.js';
import { rankByRS, runAgent2Rule } from './ruleBased.js';
import { AGENT2_SYSTEM } from './prompts.js';
import { credentials as credStore } from '../credentials.js';

const MODEL_AGENT2 = () => credStore.getModels().agent2;

export async function runAgent2(universe: SymbolSnapshot[]): Promise<Agent2Output> {
  const rule = runAgent2Rule(universe);
  // Always rank by RS deterministically.
  rule.shortlist = rankByRS(rule.shortlist);
  if (!credentials.aiEnabled()) return rule;

  try {
    const user = JSON.stringify(
      {
        scannedCount: rule.scannedCount,
        shortlistSize: CONFIG.SHORTLIST_SIZE,
        candidates: rule.shortlist.map((s) => ({
          symbol: s.symbol,
          setupType: s.setupType,
          volumeSurgeX: s.volumeSurgeX,
          oiChangePct: s.oiChangePct,
          rsRank: s.rsRank,
          factors: s.factors,
        })),
      },
      null,
      2
    );
    const refined = await openrouter.chatJSON<Agent2Output>({
      model: MODEL_AGENT2(),
      messages: [
        { role: 'system', content: AGENT2_SYSTEM },
        { role: 'user', content: user },
      ],
      temperature: 0.2,
      max_tokens: 900,
    });
    return {
      ...refined,
      scannedCount: rule.scannedCount,
      mode: 'ai',
    };
  } catch {
    return { ...rule, shortlist: rule.shortlist };
  }
}
