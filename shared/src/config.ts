/**
 * Single source of truth for all tunable constants.
 * Never hardcode numbers inline — pull them from here.
 *
 * Changing these is the only place that adjusts scan cadence, shortlist
 * size, or AI tiering without a code change.
 */

export const CONFIG = {
  // ─── Scan cadence ──────────────────────────────────────────────────────
  /** Full universe snapshot every N seconds. */
  FULL_UNIVERSE_INTERVAL_MS: 75_000,
  /** Shortlist refresh cadence (option chain + candles). */
  SHORTLIST_INTERVAL_MS: 60_000,
  /** Per-agent hard timeout — beyond this we drop the symbol from ranking. */
  AGENT_TIMEOUT_MS: 12_000,

  // ─── Shortlist sizing ──────────────────────────────────────────────────
  /** Top N symbols retained after Agent 2. Named, exported. */
  SHORTLIST_SIZE: 20,
  /** Minimum relative-volume surge to be eligible for shortlist. */
  MIN_VOLUME_SURGE_X: 1.6,
  /** Minimum |priceChangePct| to be eligible. */
  MIN_PRICE_CHANGE_PCT: 0.4,

  // ─── Cross-agent agreement threshold ───────────────────────────────────
  /** Minimum number of agents that must agree before a setup is eligible. */
  MIN_AGENT_AGREEMENT: 2, // 2-of-3 by default; tune here, not inline.

  // ─── Confidence scoring weights (rule-based mode) ───────────────────────
  CONFIDENCE_WEIGHTS: {
    institutional: 0.30,
    momentum: 0.30,
    structure: 0.40,
  },

  // ─── Upstox fetch tiering ──────────────────────────────────────────────
  /** Cache option-chain snapshots for this many seconds within a cycle. */
  OPTION_CHAIN_TTL_MS: 35_000,
  /** Symbols per batch when calling /market-quote/quotes. */
  UPSTOX_BATCH_SIZE: 50,

  // ─── Notification thresholds ───────────────────────────────────────────
  /** Notify when a Top-3 confidence crosses this floor. */
  HIGH_CONFIDENCE_FLOOR: 0.72,
  /** Notify when SL or target1 was hit (invalidated). */
  NOTIFY_ON_INVALIDATION: true,

  // ─── AI model defaults (overridable by user dropdown) ──────────────────
  DEFAULT_MODELS: {
    /** Cheap / fast — Agent 2 runs on full universe. */
    agent2: 'meta-llama/llama-3.1-8b-instruct',
    /** Stronger — Agents 1 & 3 run on shortlist only. */
    agent1_3: 'anthropic/claude-3.5-sonnet',
    /** Strongest — Master Agent runs once per cycle on ≤25 candidates. */
    master: 'anthropic/claude-3.5-sonnet',
  } as { agent2: string; agent1_3: string; master: string },

  // ─── Trade plan construction ───────────────────────────────────────────
  /** ATR multiple for stoploss from a 14-period ATR on 5-min candles. */
  SL_ATR_MULTIPLE: 1.2,
  /** Target1 = 1.0 × risk, Target2 = 2.0 × risk unless structural S/R overrides. */
  TARGET1_RR: 1.0,
  TARGET2_RR: 2.0,
} as const;

export type AppConfig = typeof CONFIG;
