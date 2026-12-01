import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'studio-local-connections',
      apply: 'build',
      transformIndexHtml: (_html, context) =>
        context.path === '/index.html'
          ? [
              {
                tag: 'meta',
                attrs: { 'http-equiv': 'Content-Security-Policy', content: "connect-src 'self' blob: data:" },
                injectTo: 'head-prepend',
              },
            ]
          : [],
    },
  ],
  server: { port: Number(process.env.PORT || 5194) },
  // Pre-bundled at startup: a late discovery re-optimizes React and leaves open tabs with two copies.
  optimizeDeps: { include: ['dialkit'] },
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        timelapse: fileURLToPath(new URL('./timelapse.html', import.meta.url)),
        recette: fileURLToPath(new URL('./mobile-lot4.html', import.meta.url)),
      },
    },
  },
});
