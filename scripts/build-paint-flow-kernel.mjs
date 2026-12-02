import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const source = 'packages/paint-flow-kernel/lib.rs';
const dir = 'output/paint-flow-kernel';
const target = 'packages/paint-engine/src/flow-kernel.generated.ts';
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
    '-C',
    'link-arg=--export=__heap_base',
    source,
    '-o',
    `${dir}/kernel.wasm`,
  ],
  { stdio: 'inherit' },
);
const wasm = readFileSync(`${dir}/kernel.wasm`);
const hash = createHash('sha256').update(readFileSync(source)).digest('hex');
writeFileSync(
  target,
  `// Généré par scripts/build-paint-flow-kernel.mjs ; source SHA-256 ${hash}\nexport const PAINT_FLOW_WASM = '${wasm.toString('base64')}';\n`,
);
console.log({ bytes: wasm.length, sourceSha256: hash });
