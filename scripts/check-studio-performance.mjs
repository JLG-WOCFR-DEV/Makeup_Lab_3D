import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

const port = Number(process.env.STUDIO_PERF_PORT ?? 5528);
assert.ok(Number.isInteger(port) && port > 1024 && port < 65536, 'Port de qualification invalide.');
const url = `http://127.0.0.1:${port}/`;
const portly = process.env.PORTLY_CLI ?? '/Applications/Portly.app/Contents/Resources/portly-cli';
const portlyArgs = process.env.PORTLY_API_PORT ? ['--api-port', process.env.PORTLY_API_PORT] : [];
const reachable = async () =>
  fetch(url, { signal: AbortSignal.timeout(1000) }).then(
    () => true,
    () => false,
  );
assert.ok(!(await reachable()), `Le port ${port} est déjà utilisé.`);

await mkdir('output', { recursive: true });
const folder = await mkdtemp('output/studio-budget-');
function start(command, name) {
  const job = execFileSync(
    portly,
    ['temp', command, '--path', process.cwd(), '--name', name, '--timeout', '5m', ...portlyArgs],
    { encoding: 'utf8' },
  ).trim();
  assert.match(job, /^tmp_[a-f0-9]+$/);
  return job;
}

let server;
try {
  const build = start(
    `PERF_OUT=${folder} PERF_MINIFY=1 node_modules/.bin/vite build --manifest --config scripts/perf-qualification.vite.config.mjs`,
    'studio-budget-build',
  );
  execFileSync(portly, ['wait', build, ...portlyArgs], { stdio: 'inherit' });
  server = start(`node scripts/perf-static-serve.mjs ${port} ${folder} apps/web-studio/public`, 'studio-budget');
  for (let attempt = 0; attempt < 30 && !(await reachable()); attempt++) await delay(500);

  const manifest = JSON.parse(await readFile(join(folder, '.vite/manifest.json'), 'utf8'));
  const entry = manifest['index.html'];
  const response = await fetch(url);
  assert.ok(response.ok && (await response.text()).includes(entry.file), 'Bundle de qualification introuvable.');
  const startup = new Set();
  function visit(key) {
    if (startup.has(key)) return;
    startup.add(key);
    for (const dependency of manifest[key].imports ?? []) visit(dependency);
  }
  visit('index.html');
  const js = (await readdir(join(folder, 'assets'))).filter(name => name.endsWith('.js')).map(name => 'assets/' + name);
  const bytes = async files => {
    const buffers = await Promise.all(files.map(file => readFile(join(folder, file))));
    return {
      minified: buffers.reduce((sum, buffer) => sum + buffer.length, 0),
      gzip: buffers.reduce((sum, buffer) => sum + gzipSync(buffer).length, 0),
    };
  };
  const entryBytes = await bytes([...startup].map(key => manifest[key].file));
  const allBytes = await bytes(js);
  console.log(JSON.stringify({ initial: entryBytes, total: allBytes }));
  assert.ok(entryBytes.minified <= 2_700_000 && entryBytes.gzip <= 800_000, 'Budget du JS initial dépassé.');
  assert.ok(allBytes.gzip <= 1_940_000, 'Budget du JS total dépassé.');

  execFileSync(process.execPath, ['scripts/load-shaders-drive.mjs', 'budget=' + url], {
    stdio: 'inherit',
    env: {
      ...process.env,
      QUERY: '?step=makeup',
      CACHE: 'fresh',
      SCENARIOS: 'load',
      ROUNDS: '1',
      MAX_STARTUP_CODE_KIB: '3300',
      MAX_STARTUP_PIPELINES: '42',
      MAX_UNUSED_STARTUP_PIPELINES: '4',
    },
  });
} finally {
  if (server) execFileSync(portly, ['stop', server, ...portlyArgs], { stdio: 'inherit' });
  await rm(folder, { recursive: true, force: true });
}
