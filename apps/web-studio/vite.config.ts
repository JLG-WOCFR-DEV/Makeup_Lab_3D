import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: Number(process.env.PORT || 5194) },
  // Pre-bundled at startup: a late discovery re-optimizes React and leaves open tabs with two copies.
  optimizeDeps: { include: ['dialkit'] },
  build: { target: 'es2022' },
});
