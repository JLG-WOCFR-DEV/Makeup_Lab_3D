import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const dir = 'output/fiber-contact-kernel';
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
    'packages/fiber-contact-kernel/lib.rs',
    '-o',
    `${dir}/kernel.wasm`,
  ],
  { stdio: 'inherit' },
);
const wasm = readFileSync(`${dir}/kernel.wasm`),
  hash = createHash('sha256').update(readFileSync('packages/fiber-contact-kernel/lib.rs')).digest('hex');
writeFileSync(
  'apps/web-studio/src/fiber-contact-kernel.generated.ts',
  `// Généré par scripts/build-fiber-contact-kernel.mjs ; source SHA-256 ${hash}\nexport const FIBER_CONTACT_WASM = '${wasm.toString('base64')}';\n`,
);
console.log({ bytes: wasm.length, sourceSha256: hash });
