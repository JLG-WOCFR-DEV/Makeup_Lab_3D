import { configDefaults, defineConfig } from 'vitest/config';

// Les suites géométriques les plus coûteuses passent après le reste, une à la fois.
const slowFiles = [
  'tests/anatomy.test.ts',
  'tests/avatar-surface.test.ts',
  'tests/brow-fit.test.ts',
  'tests/fiber-interactions-brows.test.ts',
  'tests/hair-fibres-dense.test.ts',
  'tests/jewelry-lip-fit.test.ts',
  'tests/jewelry-root-contact.test.ts',
  'tests/jewelry.test.ts',
];
const exclude = [...configDefaults.exclude, '.claude/**'];

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'rapides', exclude: [...exclude, ...slowFiles] } },
      { test: { name: 'lents', include: slowFiles, exclude, fileParallelism: false, sequence: { groupOrder: 1 } } },
    ],
  },
});
