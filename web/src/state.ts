/**
 * Tiny external store — avoids pulling in Redux/Zustand for v1.
 * Subscribes via a plain listener pattern + useSyncExternalStore.
 */
import { useSyncExternalStore } from 'react';
import type {
  Agent1Output,
  Agent2Output,
  Agent3Output,
  MasterOutput,
  NotifyPayload,
  ServerState,
  TradeSetup,
} from '@trading-intel/shared';

interface AppState {
  serverState: ServerState;
  top3: TradeSetup[];
  selectedSymbol: string | null;
  universe: Agent2Output | null;
  perSymbol: {
    agent1: Map<string, Agent1Output>;
    agent3: Map<string, Agent3Output>;
  };
  notifications: NotifyPayload[];
  toasts: NotifyPayload[];
}

const initial: AppState = {
  serverState: {
    status: 'disconnected',
    aiEnabled: false,
    shortlistSize: 0,
    lastCycleTs: null,
    cycleCount: 0,
    modelChoices: { agent2: '', agent1_3: '', master: '' },
  },
  top3: [],
  selectedSymbol: null,
  universe: null,
  perSymbol: { agent1: new Map(), agent3: new Map() },
  notifications: [],
  toasts: [],
};

let state: AppState = initial;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export const store = {
  get(): AppState {
    return state;
  },
  set(patch: Partial<AppState>) {
    state = { ...state, ...patch };
    emit();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** Replace a nested map (Map identity must change to trigger re-render). */
  setAgent1(out: Agent1Output) {
    const next = new Map(state.perSymbol.agent1);
    next.set(out.symbol, out);
    state = { ...state, perSymbol: { ...state.perSymbol, agent1: next } };
    emit();
  },
  setAgent3(out: Agent3Output) {
    const next = new Map(state.perSymbol.agent3);
    next.set(out.symbol, out);
    state = { ...state, perSymbol: { ...state.perSymbol, agent3: next } };
    emit();
  },
  pushNotification(n: NotifyPayload) {
    state = {
      ...state,
      notifications: [n, ...state.notifications].slice(0, 50),
      toasts: [n, ...state.toasts].slice(0, 5),
    };
    emit();
  },
  dismissToast(idx: number) {
    const toasts = state.toasts.filter((_, i) => i !== idx);
    state = { ...state, toasts };
    emit();
  },
  setTop3(out: MasterOutput) {
    const setups = out.setups.slice(0, 3);
    const top3 = setups;
    const selected =
      state.selectedSymbol ?? setups[0]?.symbol ?? null;
    state = { ...state, top3, selectedSymbol: selected };
    emit();
  },
  selectSymbol(sym: string) {
    state = { ...state, selectedSymbol: sym };
    emit();
  },
  setServerState(s: ServerState) {
    state = { ...state, serverState: s };
    emit();
  },
  setUniverse(u: Agent2Output) {
    state = { ...state, universe: u };
    emit();
  },
};

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.get()),
    () => selector(initial)
  );
}
