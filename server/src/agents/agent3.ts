/**
 * Agent 3 — Deep Technical / Continuation-Reversal.
 *
 * Runs ONLY on the Agent-2 shortlist (cost control).
 */
import { credentials } from '../credentials.js';
import type { Agent3Output, SymbolSnapshot } from '@trading-intel/shared';
import { openrouter } from '../services/OpenRouterClient.js';
import { runAgent3Rule } from './ruleBased.js';
import { AGENT3_SYSTEM } from './prompts.js';
import { credentials as credStore } from '../credentials.js';

const MODEL_AGENT1_3 = () => credStore.getModels().agent1_3;

export async function runAgent3(snap: SymbolSnapshot): Promise<Agent3Output> {
  const rule = runAgent3Rule(snap);
  if (!credentials.aiEnabled()) return rule;

  try {
    const user = JSON.stringify(
      {
        symbol: snap.symbol,
        ltp: snap.ltp,
        vwap: snap.vwap,
        candles3m: snap.candles3m.slice(-30),
        candles5m: snap.candles5m.slice(-30),
        rule_based_output: rule,
      },
      null,
      2
    );
    const refined = await openrouter.chatJSON<Agent3Output>({
      model: MODEL_AGENT1_3(),
      messages: [
        { role: 'system', content: AGENT3_SYSTEM },
        { role: 'user', content: user },
      ],
      temperature: 0.25,
      max_tokens: 700,
    });
    return {
      ...refined,
      symbol: snap.symbol,
      factors: { ...rule.factors, ...refined.factors },
      mode: 'ai',
    };
  } catch {
    return { ...rule, factors: { ...rule.factors, ai_error: 'fell back to rule-based' } };
  }
}
