import { configDefaults, defineConfig } from 'vitest/config';

// Les suites géométriques les plus coûteuses passent après le reste, une à la fois.
const slowFiles = [
  'tests/anatomy.test.ts',
  'tests/avatar-surface.test.ts',
  'tests/brow-fit.test.ts',
  'tests/fiber-interactions-brows.test.ts',
  'tests/hair-fibres-dense.test.ts',
  'tests/hair-groom.test.ts',
  'tests/jewelry-lip-fit.test.ts',
  'tests/jewelry-root-contact.test.ts',
  'tests/jewelry.test.ts',
  'tests/op07-face-fidelity.test.ts',
];
// Mac très chargé : la recette reprend les seuls fichiers en échec avec des délais longs, pour distinguer une attente
// d'une vraie erreur. Sans PATIENT, les délais de Vitest restent ceux d'origine.
const delays = process.env.PATIENT ? { testTimeout: 90_000, hookTimeout: 180_000 } : {};
const exclude = [...configDefaults.exclude, '.claude/**'];

export default defineConfig({
  test: {
    projects: [
      { test: { ...delays, name: 'rapides', exclude: [...exclude, ...slowFiles] } },
      {
        test: {
          ...delays,
          name: 'lents',
          include: slowFiles,
          exclude,
          fileParallelism: false,
          sequence: { groupOrder: 1 },
          // Générateurs de coupes chargés par Node tels quels : réécrits par Vite, ils coûtent cinq fois plus cher.
          server: { deps: { external: [/\/scripts\/hair-groom\//] } },
        },
      },
    ],
  },
});
