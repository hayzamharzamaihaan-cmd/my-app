import { defineConfig } from 'vite';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    // The Lootlet app uses a browser-local data layer (src/local-api.js) when no
    // backend is reachable. In production the standalone server (server/index.mjs)
    // serves both static files and /api on a single origin, so no dev proxy is
    // needed here — it would only produce ECONNREFUSED errors in the preview.
  },
});
