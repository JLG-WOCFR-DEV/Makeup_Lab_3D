import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const source = 'packages/fiber-reconstruction-kernel/lib.rs';
const dir = 'output/fiber-reconstruction-kernel';
mkdirSync(dir, { recursive: true });
execFileSync(
  'rustc',
  [
    '--target',
    'wasm32-unknown-unknown',
    '--crate-type',
    'cdylib',
    '--edition',
    '2021',
    '-O',
    '-C',
    'panic=abort',
    '-C',
    'target-cpu=mvp',
    '-C',
    'link-arg=--strip-all',
    source,
    '-o',
    `${dir}/kernel.wasm`,
  ],
  { stdio: 'inherit' },
);
const wasm = readFileSync(`${dir}/kernel.wasm`),
  hash = createHash('sha256').update(readFileSync(source)).digest('hex');
writeFileSync(
  'apps/web-studio/src/fiber-reconstruction-kernel.generated.ts',
  `// Généré par scripts/build-fiber-reconstruction-kernel.mjs ; source SHA-256 ${hash}\nexport const FIBER_RECONSTRUCTION_WASM = '${wasm.toString('base64')}';\n`,
);
console.log({ bytes: wasm.length, sourceSha256: hash });
