import { defineConfig } from 'vite';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    // Proxy API and WebSocket requests to the backend service so the
    // full stack (auth, database, hacker event, badges, etc.) works in
    // the preview. When the backend is unreachable the frontend falls
    // back to its localStorage data layer automatically.
    proxy: {
      '/api': {
        target: 'http://api:3001',
        ws: true,
      },
    },
  },
});
