/**
 * Agent 1 — Option Chain & Institutional Positioning.
 *
 *  1. Always run the deterministic rule-based core.
 *  2. If an OpenRouter key is configured, send the rule-based factors +
 *     raw option-chain context to the LLM and ask it to SYNTHESIZE —
 *     never to recompute raw numbers from scratch.
 */
import { credentials } from '../credentials.js';
import type { Agent1Output, SymbolSnapshot } from '@trading-intel/shared';
import { openrouter } from '../services/OpenRouterClient.js';
import { runAgent1Rule } from './ruleBased.js';
import { AGENT1_SYSTEM } from './prompts.js';
import { credentials as credStore } from '../credentials.js';

const MODEL_AGENT1_3 = () => credStore.getModels().agent1_3;

export async function runAgent1(snap: SymbolSnapshot): Promise<Agent1Output> {
  const rule = runAgent1Rule(snap);
  if (!credentials.aiEnabled()) return rule;

  try {
    const user = JSON.stringify(
      {
        symbol: snap.symbol,
        ltp: snap.ltp,
        priceChangePct: snap.priceChangePct,
        oiChangePct: snap.oiChangePct,
        optionChain: snap.optionChain
          ? {
              atmStrike: snap.optionChain.atmStrike,
              ce: snap.optionChain.ce.map((l) => ({
                strike: l.strike,
                oi: l.oi,
                oiChangePct: l.oiChangePct,
                iv: l.iv,
              })),
              pe: snap.optionChain.pe.map((l) => ({
                strike: l.strike,
                oi: l.oi,
                oiChangePct: l.oiChangePct,
                iv: l.iv,
              })),
            }
          : null,
        bulkDeals: snap.bulkDeals ?? [],
        rule_based_output: rule,
      },
      null,
      2
    );
    const refined = await openrouter.chatJSON<Agent1Output>({
      model: MODEL_AGENT1_3(),
      messages: [
        { role: 'system', content: AGENT1_SYSTEM },
        { role: 'user', content: user },
      ],
      temperature: 0.2,
      max_tokens: 700,
    });
    // Sanitize + audit
    return {
      ...refined,
      symbol: snap.symbol,
      factors: { ...rule.factors, ...refined.factors },
      mode: 'ai',
    };
  } catch (err) {
    // Fail-soft: fall back to rule-based. Never block the cycle on AI errors.
    return { ...rule, factors: { ...rule.factors, ai_error: 'fell back to rule-based' } };
  }
}
