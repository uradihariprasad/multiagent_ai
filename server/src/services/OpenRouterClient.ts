/**
 * Minimal OpenRouter chat-completion client.
 * Server-side only; never logs the key.
 */
import axios, { type AxiosInstance } from 'axios';
import { SERVER_CONFIG } from '../config.js';
import { credentials } from '../credentials.js';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: 'json_object' };
}

export interface ChatResponse {
  content: string;
  raw: unknown;
}

export class OpenRouterClient {
  #http: AxiosInstance;

  constructor() {
    this.#http = axios.create({
      baseURL: SERVER_CONFIG.OPENROUTER_BASE,
      timeout: 25_000,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const key = credentials.getOpenrouterKey();
    if (!key) throw new Error('OpenRouter key not configured');
    const res = await this.#http.post('/chat/completions', req, {
      headers: {
        Authorization: `Bearer ${key}`,
        'HTTP-Referer': 'trading-intel-bot',
      },
    });
    const content = res.data?.choices?.[0]?.message?.content ?? '';
    return { content, raw: res.data };
  }

  /**
   * Chat that requires JSON output. Parses & returns the parsed object,
   * or throws if the model returns invalid JSON.
   */
  async chatJSON<T>(req: ChatRequest): Promise<T> {
    const res = await this.chat({
      ...req,
      response_format: { type: 'json_object' },
    });
    const trimmed = res.content.trim();
    // Some models wrap JSON in ```json fences — strip them.
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
    const body = fenced ? fenced[1].trim() : trimmed;
    return JSON.parse(body) as T;
  }
}

export const openrouter = new OpenRouterClient();
