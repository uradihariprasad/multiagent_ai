/**
 * Socket.IO client wiring. All events are narrow + typed via
 * @trading-intel/shared EVENTS constants.
 */
import { io, type Socket } from 'socket.io-client';
import { EVENTS } from '@trading-intel/shared';
import type {
  Agent1Output,
  Agent2Output,
  Agent3Output,
  MasterOutput,
  NotifyPayload,
  ServerState,
  SetModelsPayload,
} from '@trading-intel/shared';
import { store } from './state.js';

let socket: Socket | null = null;

export function connect(): void {
  if (socket?.connected) return;
  socket = io({
    autoConnect: true,
    transports: ['websocket', 'polling'],
  });

  socket.on(EVENTS.STATE, (s: ServerState) => store.setServerState(s));
  socket.on(EVENTS.AGENT1, (out: Agent1Output) => store.setAgent1(out));
  socket.on(EVENTS.AGENT2, (out: Agent2Output) => store.setUniverse(out));
  socket.on(EVENTS.AGENT3, (out: Agent3Output) => store.setAgent3(out));
  socket.on(EVENTS.MASTER, (out: MasterOutput) => store.setTop3(out));
  socket.on(EVENTS.NOTIFY, (n: NotifyPayload) => {
    store.pushNotification(n);
    // Browser Web Notifications API for high-priority events.
    if (
      'Notification' in window &&
      Notification.permission === 'granted' &&
      (n.kind === 'new_top3' || n.kind === 'confidence_spike' || n.kind === 'setup_invalidated_sl')
    ) {
      try {
        new Notification(n.message, { tag: n.kind + ':' + (n.symbol ?? '') });
      } catch {
        // Some browsers throw if not user-gesture-initiated; ignore.
      }
    }
  });
  socket.on(EVENTS.ERROR, (msg) => {
    // eslint-disable-next-line no-console
    console.warn('[trading-intel] server error:', msg.message);
  });
}

export function submitCreds(upstox: string, openrouter: string): Promise<{ ok: boolean; message?: string }> {
  return new Promise((resolve) => {
    if (!socket) return resolve({ ok: false, message: 'socket not connected' });
    socket.emit(EVENTS.SUBMIT_CREDS, { upstoxToken: upstox, openrouterKey: openrouter }, (resp: { ok: boolean; message?: string }) => {
      resolve(resp);
    });
  });
}

export function setModels(agent2: string, agent1_3: string, master: string): void {
  socket?.emit(EVENTS.SET_MODELS, { agent2, agent1_3, master } as SetModelsPayload);
}

/** Update ONLY the OpenRouter key (keeps existing Upstox token). */
export function setOpenrouterKey(key: string): Promise<{ ok: boolean; message?: string }> {
  return new Promise((resolve) => {
    if (!socket) return resolve({ ok: false, message: 'socket not connected' });
    socket.emit(EVENTS.SET_OPENROUTER, key, (resp: { ok: boolean; message?: string }) => resolve(resp));
  });
}

export function requestNotificationPermission(): void {
  if ('Notification' in window && Notification.permission === 'default') {
    void Notification.requestPermission();
  }
}
