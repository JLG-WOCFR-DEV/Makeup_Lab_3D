// Depuis la racine, dans un travail Portly. Toutes les sorties sont temporaires.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { unzipSync, zipSync } from 'fflate';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const crate = resolve('crates/makeup-core');
const cargo = (...args) => execFileSync('cargo', args, { cwd: crate, stdio: ['ignore', 'inherit', 'inherit'] });
cargo('build', '--locked', '--release', '--example', 'parity');
execFileSync('sh', ['build-wasm.sh'], { cwd: crate, stdio: 'inherit' });
const target = JSON.parse(
  execFileSync('cargo', ['metadata', '--format-version', '1', '--no-deps'], { cwd: crate }),
).target_directory;
const native = join(target, 'release/examples/parity');
const wasm = await import(pathToFileURL(join(target, 'web/makeup_core.js')));
await wasm.default({ module_or_path: readFileSync(join(target, 'web/makeup_core_bg.wasm')) });
mkdirSync(join(crate, 'target'), { recursive: true });
const tmp = mkdtempSync(join(crate, 'target', 'parite-'));
const path = name => join(tmp, name);
const put = (name, data) => (writeFileSync(path(name), data), path(name));
const putJSON = (name, value) => put(name, JSON.stringify(value));
const bytes = data => Buffer.from(data.buffer, data.byteOffset, data.byteLength);
const hash = data => createHash('sha256').update(data).digest('hex');
const run = (...args) => execFileSync(native, args, { encoding: 'utf8' }).trim();
const styles = ['clean-girl', 'latte', 'smoky', 'douyin', 'old-hollywood', 'soft-glam'];
const report = { versions: 0, rejetes: 0, archives: {}, flux: {}, scores: {} };
try {
  const bundle = await rolldown({
    input: join(crate, 'tests/reference.ts'),
    platform: 'node',
    external: [/^ajv\//, 'fflate'],
  });
  const reference = path('reference.mjs');
  await bundle.write({ file: reference, format: 'esm' });
  await bundle.close();
  const ts = await import(pathToFileURL(reference));
  function validate(look, valid = true) {
    const text = JSON.stringify(look);
    const file = put('test.look.json', text);
    if (valid) {
      assert.equal(ts.parseLook(text).schemaVersion, look.schemaVersion);
      assert.equal(wasm.validate_look_json(text), look.schemaVersion);
      assert.equal(run('look', file), look.schemaVersion);
    } else {
      assert.throws(() => ts.parseLook(text));
      assert.throws(() => wasm.validate_look_json(text));
      assert.equal(spawnSync(native, ['look', file]).status, 1);
      report.rejetes++;
    }
  }
  const legacy = ts.createLook();
  legacy.id = 'parite-37a';
  legacy.createdAt = '2026-12-03T00:00:00Z';
  const looks = [];
  // Une étude représentative par schéma. Les formats v0.8 et v0.24 acceptent aussi un autre masque.
  const maskVersions = [1, 1, 1, 1, 1, 2, 2, 2, 3, 4, 4, 4, 4, 5, 5, 5, 5, 5, 6, 7, 8, 8, 8, 9];
  const densityByMask = [null, null, 1, 2, 3, 4, 4, 4, 4, 4];
  for (let minor = 1; minor <= 24; minor++) {
    const look = structuredClone(legacy);
    look.schemaVersion = `0.${minor}.0`;
    if (minor >= 2) look.brushReserves = Object.fromEntries(look.products.map(p => [p.id, 1]));
    if (minor >= 3)
      look.simulation =
        minor === 3
          ? { model: 'surface-film-v1', tick: 0 }
          : { model: 'surface-flow-v1', tick: 0, flowEvents: [{ tick: 0, enabled: true }] };
    if (minor >= 5) look.toolCleanEvents = [];
    const mask = maskVersions[minor - 1];
    if (mask > 1) look.atlas.regionMaskVersion = `p1-regions-v${mask}`;
    if (minor >= 7) look.atlasDensity = { model: `atlas-density-v${densityByMask[mask]}` };
    if (minor >= 23) look.shadeSwaps = [];
    if (minor === 24) look.paintMapping = { model: 'skin-uv1-repair-v1' };
    validate(look);
    looks.push(look);
    report.versions++;
    validate({ ...look, ...(minor < 24 ? { paintMapping: { model: 'inconnu' } } : { shadeSwaps: null }) }, false);
  }
  const latest = looks.at(-1);
  validate({ ...latest, atlas: { ...latest.atlas, regionMaskVersion: 'p1-regions-v8' } });
  validate({ ...looks[4], schemaVersion: '0.8.0' });
  for (const change of [
    { brushReserves: {} },
    { atlas: { ...latest.atlas, width: 2048 } },
    {
      layers: Array(65)
        .fill(latest.layers[0])
        .map((l, i) => ({ ...l, id: 'l' + i })),
    },
    { toolCleanEvents: [{ id: 'clean', afterStrokeId: 'inconnu', productId: latest.products[0].id, tick: 0 }] },
    { simulation: { ...latest.simulation, flowEvents: [{ tick: 1, enabled: true }] } },
    { products: [latest.products[0], latest.products[0]] },
    { paintMapping: { model: 'skin-uv1-repair-v2' } },
  ])
    validate({ ...latest, ...change }, false);
  const old = structuredClone(latest.products[0]);
  old.id = 'ancienne-teinte';
  const swap = {
    model: 'shade-swap-v1',
    id: 'teinte',
    afterStrokeId: null,
    cleanCount: 0,
    from: old,
    to: latest.products[0],
  };
  validate({ ...latest, shadeSwaps: [swap] });
  for (const change of [
    { afterStrokeId: 'absent' },
    { cleanCount: 1 },
    { from: latest.products[0] },
    { to: { ...latest.products[0], label: 'autre' } },
  ])
    validate({ ...latest, shadeSwaps: [{ ...swap, ...change }] }, false);
  const regions = new ts.RegionMasks(
    ts.parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
  );
  function replay(look) {
    const mask = regions.mask(look);
    const atlas = new ts.PaintAtlas(1024, mask, regions.gridsFor(look));
    atlas.replay(look);
    return atlas;
  }
  async function archive(name, look, atlas, withFace) {
    const mask = regions.mask(look),
      cp = atlas.checkpoint(look);
    // Le v1 teste aussi le bit de signe de zéro. Les réserves réelles de ces looks sont vides.
    if (!withFace) cp.scalar[0] = -0;
    else if (name === 'reserve-v2') cp.brush.values.set([0.0001, 0.0002, 0.0003, 0.0004, 1, 2, 3, 4]);
    const src = await ts.encodeProject({
      look,
      checkpoint: cp,
      maskSha256: hash(mask),
      ...(withFace ? { faceProfile: ts.neutralFaceProfile() } : {}),
    });
    const input = put('input.makeup', src),
      maskFile = put('mask.bin', mask);
    const summary = JSON.parse(run('project', input, maskFile, path('output.makeup')));
    assert.deepEqual(JSON.parse(wasm.decode_project_summary(src, mask)), summary);
    const dst = await ts.decodeProject(readFileSync(path('output.makeup')));
    assert.deepEqual(dst.look, look);
    assert.deepEqual(dst.faceProfile, withFace ? ts.neutralFaceProfile() : undefined);
    assert.equal(dst.maskSha256, hash(mask));
    assert.deepEqual(dst.checkpoint.layout, cp.layout);
    const fields = c => [c.scalar, c.material, ...(c.brush ? [c.brush.values] : [])].map(bytes);
    const expected = fields(cp),
      actual = fields(dst.checkpoint);
    assert.deepEqual(actual.map(hash), expected.map(hash));
    report.archives[name] = { cells: summary.cells, fields: actual.map(hash), sha256: hash(Buffer.concat(actual)) };
    if (!withFace) {
      const compressed = zipSync(unzipSync(src), { level: 6 });
      assert.deepEqual(JSON.parse(wasm.decode_project_summary(compressed, mask)), summary);
      const other = mask.slice();
      other[0] ^= 1;
      assert.throws(() => wasm.decode_project_summary(src, other));
      for (const file of ['look.json', 'paint.json', 'paint.bin']) {
        const entries = unzipSync(src);
        entries[file][0] ^= 1;
        assert.throws(() => wasm.decode_project_summary(zipSync(entries, { level: 0 }), mask));
      }
    }
  }
  await archive('historique-v1', legacy, replay(legacy), false);
  await archive('reserve-v2', looks[4], replay(looks[4]), true);
  let currentReal, targetReal;
  function sample(look, atlas) {
    const { color, transmit, surface } = atlas.compose(look, undefined, undefined, true, 'pigment-km-v1');
    const mask = regions.mask(look);
    const grid = ts.challengeGrid({ size: 1024, mask, color, transmit, surface });
    run(
      'grid',
      '1024',
      put('mask.bin', mask),
      put('color', color),
      put('transmit', transmit),
      put('surface', surface),
      String(grid.size),
      path('rust-grid'),
    );
    const rust = JSON.parse(readFileSync(path('rust-grid')));
    for (const key of ['group', 'coverage', 'linear', 'weighted', 'weight']) {
      const copy = grid[key].constructor.from(rust[key]);
      assert.equal(hash(bytes(copy)), hash(bytes(grid[key])), key);
    }
    return grid;
  }
  for (const style of styles) {
    const look = JSON.parse(readFileSync(`apps/web-studio/src/assets/style-examples/${style}.look.json`));
    validate(look);
    const atlas = replay(look);
    await archive(style, look, atlas, true);
    if (style === 'clean-girl') {
      targetReal = sample(look, atlas);
      const half = ts.lookPrefix(look, Math.floor(look.strokes.length / 2));
      currentReal = sample(half, replay(half));
    }
  }
  function median(fn, reset = () => {}) {
    const times = [];
    for (let i = 0; i < 8; i++) {
      reset();
      const start = performance.now();
      fn();
      if (i) times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[3];
  }
  const n = 128,
    steps = 12;
  const mask = Uint8Array.from({ length: n * n }, (_, i) => (i % 17 === 0 ? 2 : 1));
  const src = Float32Array.from({ length: n * n * 4 }, (_, i) => ((i * 37 + 11) % 997) / 997);
  const types = Object.fromEntries(legacy.products.map(p => [p.family, p]));
  for (const family of ['powder', 'cream', 'gloss']) {
    const product = types[family];
    assert.ok(product);
    const patch = { width: n, height: n, left: 0, top: 2, right: n - 1, bottom: n, region: 1 };
    const tile = {
      x: patch.left,
      y: patch.top,
      width: patch.right - patch.left,
      height: patch.bottom - patch.top,
      regionCode: 1,
    };
    const field = src.slice(),
      scratch = new Float32Array(src.length);
    const ms = median(
      () => {
        for (let k = 0; k < steps; k++) ts.flowLayer(field, scratch, tile, n, mask, product);
      },
      () => field.set(src),
    );
    const expected = hash(bytes(field));
    const coeff = ts.flowCoefficients(product, n);
    const result = JSON.parse(
      run(
        'flow',
        putJSON('patch', patch),
        putJSON('product', product),
        put('mask', mask),
        put('field', bytes(src)),
        path('flow.bin'),
        String(steps),
      ),
    );
    for (const k of Object.keys(coeff)) assert.ok(Math.abs(result.coefficients[k] - coeff[k]) <= Number.EPSILON);
    assert.equal(hash(readFileSync(path('flow.bin'))), expected);
    field.set(src);
    assert.ok(
      ts.advanceFlowKernel(field, tile, ts.uniformGrid(n, mask), steps, coeff.k, coeff.decay, coeff.initialVehicle),
    );
    assert.equal(hash(bytes(field)), expected);
    field.set(src);
    wasm.flow_step(field, mask, JSON.stringify(patch), JSON.stringify(coeff), steps);
    assert.equal(hash(bytes(field)), expected);
    report.flux[family] = {
      sha256: expected,
      ts: ms,
      rust: result.ms,
      gain: family === 'powder' || result.ms === 0 ? null : ms / result.ms,
    };
  }
  function synthetic(size, maker) {
    const group = [],
      coverage = [],
      linear = [],
      weighted = [];
    for (let i = 0; i < size * size; i++) {
      const [g, c, r] = maker(i % size, Math.floor(i / size));
      group.push(g);
      coverage.push(c);
      linear.push(r, 0.2, 0.3);
      weighted.push(r * c, 0.2 * c, 0.3 * c);
    }
    return {
      model: 'challenge-score-v1',
      size,
      group: Int8Array.from(group),
      coverage: Float32Array.from(coverage),
      linear: Float32Array.from(linear),
      weighted: Float32Array.from(weighted),
      weight: Float32Array.from(coverage),
    };
  }
  const gridJSON = g => JSON.stringify(g, (_, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v));
  const normal = synthetic(16, (x, y) => [y % 5, Math.min(x + 1, 16 - x) / 10, 0.4]);
  const empty = synthetic(16, () => [1, 0, 0.4]);
  const light = synthetic(16, () => [1, 0.001, 0.4]);
  function compare(name, c, t) {
    const a = gridJSON(c),
      b = gridJSON(t);
    const result = JSON.parse(run('score', put('c', a), put('t', b), path('score')));
    const tsMs = median(() => ts.scoreChallenge(c, t));
    const expected = ts.scoreChallenge(c, t);
    const heat = s => hash(Buffer.concat([bytes(new Float32Array(s.heatmap.values)), Buffer.from(s.heatmap.active)]));
    let maxRatio = 0;
    function near(actual, expected) {
      if (typeof expected === 'number') {
        assert.ok(Math.abs(actual - expected) <= 1e-6, `${name}: ${actual} / ${expected}`);
        return;
      }
      if (expected && typeof expected === 'object') {
        assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
        for (const k of Object.keys(expected)) near(actual[k], expected[k]);
      } else assert.equal(actual, expected);
    }
    for (const s of [JSON.parse(readFileSync(path('score'))), JSON.parse(wasm.score_challenge(a, b))]) {
      assert.equal(s.total, expected.total);
      near(s.axes, JSON.parse(JSON.stringify(expected.axes)));
      for (const k of Object.keys(s.axes))
        maxRatio = Math.max(maxRatio, Math.abs(s.axes[k].ratio - expected.axes[k].ratio));
      assert.equal(heat(s), heat(expected));
    }
    report.scores[name] = {
      total: expected.total,
      maxRatio,
      sha256: heat(expected),
      ts: tsMs,
      rust: result.ms,
      gain: tsMs / result.ms,
    };
  }
  compare('identique', normal, normal);
  compare('vide', empty, normal);
  compare('voile', empty, light);
  compare('voile-identique', light, light);
  compare(
    'regions',
    synthetic(16, (x, y) => [(y + 1) % 5, 0.6, 0.25]),
    normal,
  );
  compare(
    'rayures',
    synthetic(16, (x, y) => [y % 5, x % 2, 0.1]),
    normal,
  );
  compare(
    'un-cote',
    synthetic(16, (x, y) => [y % 5, x < 8 ? 0.6 : 0, 0.7]),
    normal,
  );
  compare(
    'deux-cotes',
    synthetic(16, (x, y) => [y % 5, x < 8 ? 0.45 : 0.5, 0.4]),
    normal,
  );
  compare('clean-girl-moitie', currentReal, targetReal);
  const golden = JSON.parse(readFileSync(join(crate, 'tests/golden.json')));
  const hashes = cases => Object.fromEntries(Object.entries(cases).map(([name, value]) => [name, value.sha256]));
  assert.deepEqual({ flux: hashes(report.flux), scores: hashes(report.scores), archives: report.archives }, golden);
  console.log(JSON.stringify(report, null, 2));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
