import { build } from 'vite';
await build({
  configFile: false,
  publicDir: false,
  build: {
    ssr: 'scripts/export-portrait-fit.ts',
    outDir: 'output/sydney-reference/basis',
    target: 'node22',
    minify: false,
  },
});
