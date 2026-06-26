/**
 * Narrow, typed Socket.IO event names + payload contracts.
 * One event per logical update channel — never one monolithic payload.
 */

import type {
  Agent1Output,
  Agent2Output,
  Agent3Output,
  MasterOutput,
  ServerState,
} from './types.js';

export const EVENTS = {
  // server → client
  STATE: 'state:update',
  AGENT1: 'agent1:update',
  AGENT2: 'agent2:update',
  AGENT3: 'agent3:update',
  MASTER: 'master:setups',
  NOTIFY: 'notify',
  ERROR: 'error:auth',
  // client → server
  SUBMIT_CREDS: 'creds:submit',
  SET_OPENROUTER: 'creds:set-openrouter',
  SET_MODELS: 'config:set-models',
  ACK_NOTIFY: 'notify:ack',
} as const;

export interface NotifyPayload {
  kind:
    | 'new_top3'
    | 'confidence_spike'
    | 'setup_invalidated_sl'
    | 'setup_invalidated_t1'
    | 'cycle_failed';
  symbol?: string;
  message: string;
  setup?: import('./types.js').TradeSetup;
  ts: string;
}

export interface SubmitCredsPayload {
  upstoxToken: string;
  openrouterKey?: string;
}

export interface SetModelsPayload {
  agent2: string;
  agent1_3: string;
  master: string;
}

export type ServerToClientEvents = {
  [EVENTS.STATE]: (s: ServerState) => void;
  [EVENTS.AGENT1]: (out: Agent1Output) => void;
  [EVENTS.AGENT2]: (out: Agent2Output) => void;
  [EVENTS.AGENT3]: (out: Agent3Output) => void;
  [EVENTS.MASTER]: (out: MasterOutput) => void;
  [EVENTS.NOTIFY]: (n: NotifyPayload) => void;
  [EVENTS.ERROR]: (msg: { message: string }) => void;
};

export type ClientToServerEvents = {
  [EVENTS.SUBMIT_CREDS]: (
    payload: SubmitCredsPayload,
    ack: (resp: { ok: boolean; message?: string }) => void
  ) => void;
  [EVENTS.SET_OPENROUTER]: (
    key: string,
    ack: (resp: { ok: boolean; message?: string }) => void
  ) => void;
  [EVENTS.SET_MODELS]: (payload: SetModelsPayload) => void;
  [EVENTS.ACK_NOTIFY]: (id: string) => void;
};
