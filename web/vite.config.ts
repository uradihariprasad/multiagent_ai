import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
  resolve: {
    alias: {
      '@trading-intel/shared': path.resolve(__dirname, '../shared/src/index.ts'),
      '@trading-intel/shared/types': path.resolve(__dirname, '../shared/src/types.ts'),
      '@trading-intel/shared/config': path.resolve(__dirname, '../shared/src/config.ts'),
      '@trading-intel/shared/events': path.resolve(__dirname, '../shared/src/events.ts'),
    },
  },
});
