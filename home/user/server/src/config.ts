/**
 * Server-only configuration. Reads .env if present, otherwise sane defaults.
 * No secrets are logged; no secrets are written to disk.
 *
 * NOTE: The server fetches data exclusively from the live Upstox API. There
 * is no synthetic / simulated / mock data path. Without an Upstox access
 * token, the scan cycle will not run and the dashboard will not display any
 * fabricated values.
 */
import 'dotenv/config';

export const SERVER_CONFIG = {
  PORT: Number(process.env.PORT ?? 4000),
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  /** Upstox v2 base. */
  UPSTOX_BASE: 'https://api.upstox.com/v2',
  /** OpenRouter base. */
  OPENROUTER_BASE: 'https://openrouter.ai/api/v1',
} as const;
