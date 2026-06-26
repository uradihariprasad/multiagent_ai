import { buildApp } from './app.js';
import { SERVER_CONFIG } from './config.js';

const { httpServer } = buildApp();

httpServer.listen(SERVER_CONFIG.PORT, () => {
  // Logging is intentionally minimal and contains no secrets.
  // eslint-disable-next-line no-console
  console.log(
    `[trading-intel] listening on http://localhost:${SERVER_CONFIG.PORT}  ` +
      `live-data-only (awaiting Upstox access token)`
  );
});

// Graceful shutdown — clears in-memory credentials.
process.on('SIGTERM', () => {
  // eslint-disable-next-line no-console
  console.log('[trading-intel] SIGTERM received, shutting down');
  httpServer.close(() => process.exit(0));
});
process.on('SIGINT', () => {
  // eslint-disable-next-line no-console
  console.log('[trading-intel] SIGINT received, shutting down');
  httpServer.close(() => process.exit(0));
});
