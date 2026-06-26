/**
 * In-memory only credential store.
 *
 * HARD RULES:
 *  - Never persisted (no fs write of any kind).
 *  - Never logged.
 *  - Never sent back to the client (not even masked).
 *  - Cleared on server restart.
 *
 * The server keeps these in closures; the client only sees the derived
 * booleans: `hasUpstox`, `hasOpenrouter`, `aiEnabled`.
 */

import type { AppConfig } from '@trading-intel/shared';

export class CredentialStore {
  #upstox: string | null = null;
  #openrouter: string | null = null;
  #models: { agent2: string; agent1_3: string; master: string } = {
    agent2: 'meta-llama/llama-3.1-8b-instruct',
    agent1_3: 'anthropic/claude-3.5-sonnet',
    master: 'anthropic/claude-3.5-sonnet',
  };

  set(upstox: string, openrouter: string | undefined): void {
    this.#upstox = upstox?.trim() || null;
    this.#openrouter = openrouter?.trim() || null;
  }

  clear(): void {
    this.#upstox = null;
    this.#openrouter = null;
  }

  hasUpstox(): boolean {
    return Boolean(this.#upstox);
  }

  hasOpenrouter(): boolean {
    return Boolean(this.#openrouter);
  }

  /** Used only by the server-side Upstox HTTP client. */
  getUpstoxToken(): string {
    if (!this.#upstox) throw new Error('Upstox token not set');
    return this.#upstox;
  }

  /** Used only by the server-side OpenRouter HTTP client. */
  getOpenrouterKey(): string | null {
    return this.#openrouter;
  }

  aiEnabled(): boolean {
    return Boolean(this.#openrouter);
  }

  getModels(): { agent2: string; agent1_3: string; master: string } {
    return { ...this.#models };
  }

  setModels(m: Partial<{ agent2: string; agent1_3: string; master: string }>): void {
    this.#models = { ...this.#models, ...m };
  }
}

export const credentials = new CredentialStore();
