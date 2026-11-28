import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@jackal/engine': resolve(here, '../engine/src/index.ts'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3013',
      '/games': 'http://127.0.0.1:3013',
      '/platform': 'http://127.0.0.1:3013',
      '/health': 'http://127.0.0.1:3013',
      '/ws': {
        target: 'ws://127.0.0.1:3013',
        ws: true,
      },
    },
  },
});
