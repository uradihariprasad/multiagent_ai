/**
 * @trading-intel/shared — shared domain types.
 * Imported by both the backend (server) and frontend (web) so the contract
 * for the agent outputs and TradeSetup is identical end to end.
 */

// ─── Candle / quote primitives ──────────────────────────────────────────────
export interface Candle {
  /** epoch ms */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface OptionLeg {
  strike: number;
  oi: number;
  oiChangePct: number;
  iv: number;
  ltp: number;
  delta?: number;
  gamma?: number;
  theta?: number;
  vega?: number;
}

export interface OptionChainSlice {
  atmStrike: number;
  ce: OptionLeg[];
  pe: OptionLeg[];
}

export interface BulkDeal {
  symbol: string;
  side: 'buy' | 'sell';
  qty: number;
  price: number;
  client: string;
  ts: number;
}

export interface SymbolSnapshot {
  symbol: string;
  ltp: number;
  volume: number;
  avgVolume20d: number;
  oi: number;
  oiChangePct: number;
  priceChangePct: number;
  prevDayHigh: number;
  prevDayLow: number;
  prevDayClose: number;
  openingRangeHigh: number;
  openingRangeLow: number;
  vwap: number;
  candles3m: Candle[];
  candles5m: Candle[];
  optionChain?: OptionChainSlice;
  bulkDeals?: BulkDeal[];
}

// ─── Agent outputs ──────────────────────────────────────────────────────────
export type InstitutionalBias = 'accumulation' | 'distribution' | 'neutral';
export type OIPriceSignal =
  | 'LongBuildup'
  | 'ShortBuildup'
  | 'ShortCovering'
  | 'LongUnwinding';

export interface Agent1Output {
  symbol: string;
  institutionalBias: InstitutionalBias;
  oiPriceSignal: OIPriceSignal;
  dynamicSupport: number[];
  dynamicResistance: number[];
  maxPain: number;
  confidence: number; // 0–1
  factors: Record<string, string>;
  mode: 'ai' | 'rule-based';
}

export type SetupType =
  | 'breakout_pending'
  | 'breakdown_pending'
  | 'breaking_out'
  | 'breaking_down';

export interface Agent2ShortlistItem {
  symbol: string;
  setupType: SetupType;
  volumeSurgeX: number;
  oiChangePct: number;
  rsRank: number;
  factors: Record<string, string>;
}

export interface Agent2Output {
  shortlist: Agent2ShortlistItem[];
  scannedCount: number;
  ts: string;
  mode: 'ai' | 'rule-based';
}

export type StructureCall =
  | 'continuation'
  | 'reversal'
  | 'choppy_no_trade';
export type MtfAlignment = 'aligned' | 'conflicting';

export interface Agent3Output {
  symbol: string;
  structureCall: StructureCall;
  mtfAlignment: MtfAlignment;
  keyStructureLevels: {
    lastBos: number | null;
    lastChoch: number | null;
    fvgZones: [number, number][];
  };
  confidence: number;
  factors: Record<string, string>;
  mode: 'ai' | 'rule-based';
}

// ─── Master agent / TradeSetup ─────────────────────────────────────────────
export interface AgentAlignment {
  institutional: InstitutionalBias;
  momentum: SetupType;
  structure: StructureCall;
  agreementCount: number; // 0–3
}

export interface TradeSetup {
  rank: 1 | 2 | 3;
  symbol: string;
  direction: 'long' | 'short';
  entry: number;
  stoploss: number;
  target1: number;
  target2: number;
  riskReward: number;
  dynamicSupport: number[];
  dynamicResistance: number[];
  confidenceScore: number; // 0–1
  agentAlignment: AgentAlignment;
  /** Built deterministically from factor breakdowns — never free-form. */
  reasoningSummary: string;
  /** Per-agent contribution strings, preserves the explainability chain. */
  factorTrace: {
    agent1: Record<string, string>;
    agent2: Record<string, string>;
    agent3: Record<string, string>;
  };
  timestamp: string;
}

export interface MasterOutput {
  setups: TradeSetup[];
  ts: string;
  mode: 'ai' | 'rule-based';
}

// ─── Server → client envelope ──────────────────────────────────────────────
export type ConnectionStatus =
  | 'disconnected'
  | 'awaiting_upstox'
  | 'ready'
  | 'error';

export interface ServerState {
  status: ConnectionStatus;
  aiEnabled: boolean;
  shortlistSize: number;
  lastCycleTs: string | null;
  cycleCount: number;
  modelChoices: {
    agent2: string;
    agent1_3: string;
    master: string;
  };
}
