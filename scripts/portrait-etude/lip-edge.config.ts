import { defineConfig } from 'vitest/config';
// Configuration propre à la mesure du bord des lèvres : hors de la suite de tests.
export default defineConfig({ test: { include: ['scripts/portrait-etude/lip-edge-measure.ts'] } });
