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
execFileSync('sh', ['build-wasm.sh'], {
  cwd: crate,
  stdio: 'inherit',
  env: { ...process.env, SIZE_LATER: '1' },
});
const target = JSON.parse(
  execFileSync('cargo', ['metadata', '--format-version', '1', '--no-deps'], { cwd: crate }),
).target_directory;
const native = join(target, 'release/examples/parity');
const wasm = await import(pathToFileURL(join(target, 'web/makeup_core.js')));
await wasm.default({ module_or_path: readFileSync(join(target, 'web/makeup_core_bg.wasm')) });
// Dans le dépôt, pour que Node y trouve `node_modules` : `target` peut être un lien vers un cache partagé.
mkdirSync('output', { recursive: true });
const tmp = mkdtempSync(resolve('output/parite-'));
const path = name => join(tmp, name);
const put = (name, data) => (writeFileSync(path(name), data), path(name));
const putJSON = (name, value) => put(name, JSON.stringify(value));
const bytes = data => Buffer.from(data.buffer, data.byteOffset, data.byteLength);
const hash = data => createHash('sha256').update(data).digest('hex');
const run = (...args) => execFileSync(native, args, { encoding: 'utf8' }).trim();
const styles = ['clean-girl', 'latte', 'smoky', 'douyin', 'old-hollywood', 'soft-glam'];
const report = { versions: 0, rejetes: 0, archives: {}, flux: {}, scores: {}, paint: {}, geometry: {} };
try {
  const bundle = await rolldown({
    input: join(crate, 'tests/reference.ts'),
    platform: 'node',
    external: [/^ajv\//, 'fflate', /^three(\/|$)/],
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
  // Une étude représentative par schéma. Les formats v0.8, v0.24 et v0.25 acceptent aussi un autre masque.
  const maskVersions = [1, 1, 1, 1, 1, 2, 2, 2, 3, 4, 4, 4, 4, 5, 5, 5, 5, 5, 6, 7, 8, 8, 8, 9, 9, 9];
  const densityByMask = [null, null, 1, 2, 3, 4, 4, 4, 4, 4];
  for (let minor = 1; minor <= 26; minor++) {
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
    if (minor >= 24) look.paintMapping = { model: 'skin-uv1-repair-v1' };
    if (minor >= 25) look.faceGems = [];
    validate(look);
    looks.push(look);
    report.versions++;
    validate({ ...look, ...(minor < 24 ? { paintMapping: { model: 'inconnu' } } : { shadeSwaps: null }) }, false);
  }
  const v24 = looks[23];
  const latest = looks.at(-1);
  validate({ ...v24, atlas: { ...v24.atlas, regionMaskVersion: 'p1-regions-v8' } });
  const v25 = looks[24];
  const v25NoMapping = structuredClone(v25);
  delete v25NoMapping.paintMapping;
  validate({ ...v25NoMapping, atlas: { ...v25NoMapping.atlas, regionMaskVersion: 'p1-regions-v8' } });
  validate({ ...v25NoMapping, atlas: { ...v25NoMapping.atlas, regionMaskVersion: 'p1-regions-v9' } }, false);
  const v26NoMapping = structuredClone(latest);
  delete v26NoMapping.paintMapping;
  validate(v26NoMapping, false);
  validate({ ...v26NoMapping, atlas: { ...v26NoMapping.atlas, regionMaskVersion: 'p1-regions-v8' } }, false);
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

  // Cas positifs et négatifs spécifiques v0.25 (Atelier FX : product.fx, faceGems, brush-contact-v3 / brush-stencil-v1)
  const fxLookValid = structuredClone(v25);
  fxLookValid.products[0] = {
    ...fxLookValid.products[0],
    fx: {
      model: 'makeup-fx-v1',
      duochrome: { shiftHue: 150, shiftStrength: 0.85, fresnelPower: 2.2 },
      glitter: { model: 'glitter-brdf-v2', density: 0.6, sizeMm: 0.35 },
      fluorescence: { emission: [0.86, 0.33, 0.58], strength: 0.85 },
    },
  };
  const v25Stroke = {
    id: 'fx-s1',
    layerId: fxLookValid.layers[0].id,
    mode: 'deposit',
    radiusUV: 0.02,
    load: 0.7,
    seed: 17,
    applicator: 'soft-brush',
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v1', flow: 1 },
    contact: {
      model: 'brush-contact-v3',
      brush: 'shader',
      target: 'all',
      stencil: { model: 'brush-stencil-v1', shape: 'star', flip: false },
    },
    samples: [{ uv: { u: 0.35, v: 0.55 }, pressure: 0.8, angleRad: 0, tMs: 0, simulationTick: 0 }],
  };
  fxLookValid.strokes = [v25Stroke];
  const oldFx = structuredClone(fxLookValid.products[0]);
  oldFx.id = 'ancienne-fx';
  const swapAfterStroke = {
    model: 'shade-swap-v1',
    id: 'sw-after',
    afterStrokeId: 'fx-s1',
    cleanCount: 0,
    from: oldFx,
    to: fxLookValid.products[0],
  };
  fxLookValid.shadeSwaps = [swapAfterStroke];
  fxLookValid.faceGems = [
    {
      model: 'face-gems-v1',
      id: 'g-1',
      kind: 'crystal',
      size: 'M',
      uv: { u: 0.35, v: 0.55 },
      twist: 0.2,
      group: 1,
      afterStrokeId: 'fx-s1',
      cleanCount: 0,
      swapCount: 0,
    },
    {
      model: 'face-gems-v1',
      id: 'g-2',
      kind: 'crystal',
      size: 'M',
      uv: { u: 0.65, v: 0.55 },
      twist: -0.2,
      group: 1,
      afterStrokeId: 'fx-s1',
      cleanCount: 0,
      swapCount: 0,
    },
    {
      model: 'face-gems-v1',
      id: 'g-3',
      kind: 'star',
      size: 'S',
      uv: { u: 0.5, v: 0.5 },
      twist: 0,
      group: 2,
      afterStrokeId: 'fx-s1',
      cleanCount: 0,
      swapCount: 1,
    },
  ];
  validate(fxLookValid);
  // Contre-exemples v0.25
  validate({ ...v24, products: [fxLookValid.products[0], ...v24.products.slice(1)] }, false);
  const smudgeWithStencil = structuredClone(fxLookValid);
  smudgeWithStencil.shadeSwaps = [];
  smudgeWithStencil.faceGems = [];
  delete smudgeWithStencil.strokes[0].transfer;
  smudgeWithStencil.strokes[0].mode = 'smudge';
  smudgeWithStencil.strokes[0].pickup = { model: 'brush-pickup-v1' };
  validate(smudgeWithStencil, false);
  const v3NoStencil = structuredClone(fxLookValid);
  delete v3NoStencil.strokes[0].contact.stencil;
  validate(v3NoStencil, false);
  const v2WithStencil = structuredClone(fxLookValid);
  v2WithStencil.strokes[0].contact.model = 'brush-contact-v2';
  validate(v2WithStencil, false);
  const gemBadAnchor = structuredClone(fxLookValid);
  gemBadAnchor.faceGems[0].afterStrokeId = 'inexistant';
  validate(gemBadAnchor, false);
  const gemAheadSwap = structuredClone(fxLookValid);
  gemAheadSwap.faceGems = [{ ...fxLookValid.faceGems[2], afterStrokeId: null, swapCount: 1 }];
  validate(gemAheadSwap, false);
  const gemSplitGroup = structuredClone(fxLookValid);
  gemSplitGroup.faceGems[1].swapCount = 1;
  validate(gemSplitGroup, false);
  const gemDecreasingGroup = structuredClone(fxLookValid);
  gemDecreasingGroup.faceGems[2].group = 0;
  validate(gemDecreasingGroup, false);
  const gemDupId = structuredClone(fxLookValid);
  gemDupId.faceGems[0].id = 'fx-s1';
  validate(gemDupId, false);
  // v0.26 (brush-contact-v4) : l'ovale lu sur la peau, ses bornes et ses conditions
  const skinLook = structuredClone({ ...fxLookValid, schemaVersion: '0.26.0' });
  validate(skinLook);
  const skinStroke = {
    ...structuredClone(v25Stroke),
    contact: { model: 'brush-contact-v4', brush: 'shader', target: 'all' },
    surface: {
      model: 'continuous-skin-v1',
      layerIds: [v25Stroke.layerId],
      response: 'cosmetic-surface-v1',
    },
  };
  const onSkin = (change, sample = {}) => ({
    ...skinLook,
    strokes: [{ ...skinStroke, ...change, samples: [{ ...skinStroke.samples[0], ...sample }] }],
  });
  validate(onSkin({}, { footprint: [0.6, 0.1, 1.2] }));
  validate(onSkin({}));
  validate(
    onSkin({ contact: { ...skinStroke.contact, stencil: v25Stroke.contact.stencil } }, { footprint: [1, 0, 1] }),
  );
  for (const footprint of [[0.1, 0, 1], [1, 0, 1.9], [0.5, 0.5, 0.5], [1, 1], [1, 0, 1, 0], ['1', 0, 1], null])
    validate(onSkin({}, { footprint }), false);
  validate(onSkin({ contact: { ...skinStroke.contact, model: 'brush-contact-v2' } }, { footprint: [1, 0, 1] }), false);
  validate(onSkin({ surface: undefined }), false);
  validate({ ...onSkin({}, { footprint: [1, 0, 1] }), schemaVersion: '0.25.0' }, false);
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

  // --- Lot 37b : parité complète & benchmark du moteur de peinture (rejeu + composition CPU) ---
  function packGrids(look) {
    const metas = [];
    const chunks = [];
    const seen = new Set();
    if ('atlasDensity' in look && look.atlasDensity) {
      const source = regions.gridsFor(look);
      for (const layer of look.layers) {
        const res = ts.densityResolution(look, 1024, layer.region);
        if (res === 1024) continue;
        const key = `${layer.region}|${res}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const g = source(layer.region, res);
        metas.push({ region: layer.region, resolution: res, x0: g.x0, y0: g.y0, width: g.width, height: g.height });
        chunks.push(Buffer.from(g.mask.buffer, g.mask.byteOffset, g.mask.byteLength));
      }
    }
    return { metas, blob: Buffer.concat(chunks) };
  }
  function maxF32Diff(a, b) {
    assert.equal(a.length, b.length, 'taille Float32');
    let max = 0;
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d > max) max = d;
    }
    return max;
  }
  function maxByteDiff(a, b) {
    assert.equal(a.length, b.length, 'taille RGBA8');
    let max = 0;
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d > max) max = d;
    }
    return max;
  }
  function readF32File(file) {
    const buf = readFileSync(file);
    return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  }
  function insideRegion(code, mask) {
    const size = 1024;
    let sx = 0,
      sy = 0,
      n = 0;
    for (let i = 0; i < mask.length; i++)
      if (mask[i] === code) {
        sx += i % size;
        sy += Math.floor(i / size);
        n++;
      }
    let best = 0,
      bestDist = Infinity;
    for (let i = 0; i < mask.length; i++)
      if (mask[i] === code) {
        const d = ((i % size) - sx / n) ** 2 + (Math.floor(i / size) - sy / n) ** 2;
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
    return { u: ((best % size) + 0.5) / size, v: 1 - (Math.floor(best / size) + 0.5) / size };
  }
  function buildCompleteV25Look() {
    const duo = ts.skinApplicationProduct(ts.creativeEntry('fard-duochrome-emeraude').product);
    const glitter = ts.skinApplicationProduct(ts.creativeEntry('paillettes-galaxie').product);
    const neon = ts.skinApplicationProduct(ts.creativeEntry('eyeliner-neon-uv').product);
    const lip = ts.skinApplicationProduct(ts.catalogEntry('lipstick-carmin').product);
    const products = [duo, glitter, neon, lip];
    let look = ts.makeupFxLook(ts.wideBrowsLook(ts.deferredLayersLook(ts.createStudyLook(products))));
    look = ts.withProductLayers(look, duo, ['rightEyelid', 'faceSkin']);
    look = ts.withProductLayers(look, glitter, ['leftEyelid']);
    look = ts.withProductLayers(look, neon, ['rightEyelid']);
    look = ts.withProductLayers(look, lip, ['upperLip']);
    const mask = regions.mask(look);
    const rightLid = insideRegion(ts.regionCode('rightEyelid'), mask);
    const leftLid = insideRegion(ts.regionCode('leftEyelid'), mask);
    const lipCenter = insideRegion(ts.regionCode('upperLip'), mask);
    const layerOf = (pid, reg) => look.layers.find(l => l.productId === pid && l.region === reg);
    const lDuoEye = layerOf(duo.id, 'rightEyelid');
    const lDuoSkin = layerOf(duo.id, 'faceSkin');
    const lGlit = layerOf(glitter.id, 'leftEyelid');
    const lNeon = layerOf(neon.id, 'rightEyelid');
    const lLip = layerOf(lip.id, 'upperLip');
    look.strokes = [
      {
        id: 'v25-duo-stencil',
        layerId: lDuoEye.id,
        mode: 'deposit',
        radiusUV: 0.018,
        load: 0.85,
        seed: 101,
        applicator: 'soft-brush',
        material: { model: 'surface-film-v1' },
        transfer: { model: 'finite-brush-v2', flow: 1 },
        contact: {
          model: 'brush-contact-v3',
          brush: 'shader',
          target: 'all',
          stencil: { model: 'brush-stencil-v1', shape: 'star', flip: false },
        },
        surface: { model: 'continuous-skin-v1', layerIds: [lDuoEye.id, lDuoSkin.id], response: 'cosmetic-surface-v1' },
        samples: [
          { uv: { u: rightLid.u - 0.004, v: rightLid.v }, pressure: 0.85, angleRad: 0.1, tMs: 0, simulationTick: 0 },
          { uv: { u: rightLid.u + 0.004, v: rightLid.v }, pressure: 0.85, angleRad: 0.1, tMs: 32, simulationTick: 1 },
        ],
      },
      {
        id: 'v25-duo-pickup',
        layerId: lDuoEye.id,
        mode: 'smudge',
        radiusUV: 0.015,
        load: 0.5,
        seed: 102,
        applicator: 'soft-brush',
        material: { model: 'surface-film-v1' },
        pickup: { model: 'brush-pickup-v2' },
        contact: { model: 'brush-contact-v2', brush: 'blending', target: 'all' },
        surface: { model: 'continuous-skin-v1', layerIds: [lDuoEye.id, lDuoSkin.id], response: 'cosmetic-surface-v1' },
        samples: [
          { uv: { u: rightLid.u - 0.002, v: rightLid.v }, pressure: 0.75, angleRad: 0, tMs: 0, simulationTick: 4 },
          {
            uv: { u: rightLid.u + 0.006, v: rightLid.v + 0.003 },
            pressure: 0.75,
            angleRad: 0,
            tMs: 36,
            simulationTick: 5,
          },
        ],
      },
      {
        id: 'v25-glitter-wing',
        layerId: lGlit.id,
        mode: 'deposit',
        radiusUV: 0.016,
        load: 0.8,
        seed: 103,
        applicator: 'soft-brush',
        material: { model: 'surface-film-v1' },
        transfer: { model: 'finite-brush-v1', flow: 1 },
        contact: {
          model: 'brush-contact-v3',
          brush: 'liner',
          target: 'all',
          stencil: { model: 'brush-stencil-v1', shape: 'wing', flip: true },
        },
        samples: [{ uv: leftLid, pressure: 0.9, angleRad: 0, tMs: 0, simulationTick: 8 }],
      },
      {
        id: 'v25-neon-cream',
        layerId: lNeon.id,
        mode: 'deposit',
        radiusUV: 0.012,
        load: 0.9,
        seed: 104,
        applicator: 'precision-tip',
        material: { model: 'surface-film-v1' },
        transfer: { model: 'finite-brush-v1', flow: 1 },
        samples: [
          { uv: { u: rightLid.u, v: rightLid.v - 0.002 }, pressure: 0.9, angleRad: 0, tMs: 0, simulationTick: 10 },
          {
            uv: { u: rightLid.u + 0.005, v: rightLid.v + 0.002 },
            pressure: 0.9,
            angleRad: 0,
            tMs: 32,
            simulationTick: 11,
          },
        ],
      },
      {
        id: 'v25-lip-deposit',
        layerId: lLip.id,
        mode: 'deposit',
        radiusUV: 0.018,
        load: 0.85,
        seed: 105,
        applicator: 'precision-tip',
        material: { model: 'surface-film-v1' },
        transfer: { model: 'finite-brush-v1', flow: 1 },
        samples: [
          { uv: { u: lipCenter.u - 0.008, v: lipCenter.v }, pressure: 0.85, angleRad: 0, tMs: 0, simulationTick: 14 },
          { uv: { u: lipCenter.u + 0.008, v: lipCenter.v }, pressure: 0.85, angleRad: 0, tMs: 40, simulationTick: 15 },
        ],
      },
      {
        id: 'v25-lip-pickup-v1',
        layerId: lLip.id,
        mode: 'smudge',
        radiusUV: 0.015,
        load: 0.5,
        seed: 106,
        applicator: 'soft-brush',
        material: { model: 'surface-film-v1' },
        pickup: { model: 'brush-pickup-v1' },
        samples: [
          { uv: { u: lipCenter.u - 0.004, v: lipCenter.v }, pressure: 0.7, angleRad: 0, tMs: 0, simulationTick: 18 },
          { uv: { u: lipCenter.u + 0.006, v: lipCenter.v }, pressure: 0.7, angleRad: 0, tMs: 32, simulationTick: 19 },
        ],
      },
      {
        id: 'v25-lip-erase',
        layerId: lLip.id,
        mode: 'erase',
        radiusUV: 0.012,
        load: 0.5,
        seed: 107,
        applicator: 'soft-brush',
        material: { model: 'surface-film-v1' },
        samples: [{ uv: lipCenter, pressure: 0.6, angleRad: 0, tMs: 0, simulationTick: 24 }],
      },
    ];
    look.toolCleanEvents = [{ id: 'v25-clean', productId: duo.id, afterStrokeId: 'v25-duo-pickup', tick: 6 }];
    look.simulation = {
      model: 'surface-flow-v1',
      tick: 32,
      flowEvents: [
        { tick: 0, enabled: true },
        { tick: 22, enabled: false },
        { tick: 28, enabled: true },
      ],
    };
    look.faceGems = [
      {
        model: 'face-gems-v1',
        id: 'v25-gem-1',
        kind: 'crystal',
        size: 'M',
        uv: rightLid,
        twist: 0.2,
        group: 1,
        afterStrokeId: 'v25-lip-erase',
        cleanCount: 1,
        swapCount: 0,
      },
    ];
    return ts.parseLook(JSON.stringify(look));
  }
  function comparePaint(name, look, { overlay = true, model = 'pigment-km-v1', checkWasm = false, reps = 5 } = {}) {
    const mask = regions.mask(look);
    const { metas, blob } = packGrids(look);
    const atlas = new ts.PaintAtlas(1024, mask, regions.gridsFor(look));
    const tsReplayTimes = [],
      tsComposeTimes = [],
      tsTotalTimes = [];
    let tsComposed;
    for (let rep = 0; rep <= reps; rep++) {
      const t0 = performance.now();
      atlas.replay(look);
      const t1 = performance.now();
      tsComposed = atlas.compose(look, undefined, undefined, overlay, model);
      const t2 = performance.now();
      if (rep > 0) {
        tsReplayTimes.push(t1 - t0);
        tsComposeTimes.push(t2 - t1);
        tsTotalTimes.push(t2 - t0);
      }
    }
    const med = arr => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length / 2)];
    const tsReplayMs = med(tsReplayTimes),
      tsComposeMs = med(tsComposeTimes),
      tsTotalMs = med(tsTotalTimes);
    const tsCp = atlas.checkpoint(look);
    const lookText = JSON.stringify(look);
    const prefix = path(`paint-${name}`);
    const rustMeta = JSON.parse(
      run(
        'paint',
        put(`paint-${name}.look.json`, lookText),
        '1024',
        put(`paint-${name}.mask.bin`, mask),
        putJSON(`paint-${name}.grids.json`, metas),
        put(`paint-${name}.grids.bin`, blob),
        overlay ? '1' : '0',
        model,
        prefix,
        String(reps),
      ),
    );
    const rustScalar = readF32File(`${prefix}.scalar.bin`);
    const rustMaterial = readF32File(`${prefix}.material.bin`);
    const rustTools = readF32File(`${prefix}.tools.bin`);
    const tsTools = tsCp.brush ? tsCp.brush.values : new Float32Array(0);
    const maxScalar = maxF32Diff(rustScalar, tsCp.scalar);
    const maxMaterial = maxF32Diff(rustMaterial, tsCp.material);
    const maxTools = maxF32Diff(rustTools, tsTools);
    const exactFieldBits =
      hash(bytes(rustScalar)) === hash(bytes(tsCp.scalar)) &&
      hash(bytes(rustMaterial)) === hash(bytes(tsCp.material)) &&
      hash(bytes(rustTools)) === hash(bytes(tsTools));
    assert.ok(maxScalar <= 1e-6, `${name}: écart scalar ${maxScalar}`);
    assert.ok(maxMaterial <= 1e-6, `${name}: écart material ${maxMaterial}`);
    assert.ok(maxTools <= 1e-6, `${name}: écart tools ${maxTools}`);
    const texKeys = ['color', 'surface', 'transmit', 'brows', 'fuzz', 'finish'];
    let maxPixel = 0;
    let exactPixelBits = true;
    for (const key of texKeys) {
      const rustTex = readFileSync(`${prefix}.${key}.bin`);
      maxPixel = Math.max(maxPixel, maxByteDiff(rustTex, tsComposed[key]));
      if (hash(rustTex) !== hash(bytes(tsComposed[key]))) exactPixelBits = false;
    }
    const tsHasFx = Boolean(tsComposed.fx);
    assert.equal(rustMeta.hasFx, tsHasFx, `${name}: présence FX`);
    if (tsHasFx) {
      for (const fxKey of ['duo', 'glow', 'params', 'tint']) {
        const rustFx = readFileSync(`${prefix}.fx.${fxKey}.bin`);
        maxPixel = Math.max(maxPixel, maxByteDiff(rustFx, tsComposed.fx[fxKey]));
        if (hash(rustFx) !== hash(bytes(tsComposed.fx[fxKey]))) exactPixelBits = false;
      }
    }
    assert.ok(maxPixel <= 1, `${name}: écart pixel ${maxPixel}/255`);
    let wasmExactBits = null;
    if (checkWasm) {
      const metasText = JSON.stringify(metas);
      const wasmCpBytes = wasm.replay_look_checkpoint(lookText, 1024, mask, metasText, blob);
      const expectedBin = Buffer.concat([
        readFileSync(`${prefix}.scalar.bin`),
        readFileSync(`${prefix}.material.bin`),
        readFileSync(`${prefix}.tools.bin`),
      ]);
      assert.equal(wasmCpBytes.byteLength, expectedBin.byteLength, `${name}: taille checkpoint WASM`);
      const wasmF32 = new Float32Array(wasmCpBytes.buffer, wasmCpBytes.byteOffset, wasmCpBytes.byteLength / 4);
      const rustF32 = new Float32Array(expectedBin.buffer, expectedBin.byteOffset, expectedBin.byteLength / 4);
      assert.ok(maxF32Diff(wasmF32, rustF32) <= 1e-6, `${name}: divergence WASM vs Rust checkpoint`);
      const wasmTex = wasm.replay_and_compose(
        lookText,
        1024,
        mask,
        metasText,
        blob,
        overlay,
        model === 'pigment-km-v1',
      );
      const expectedTex = Buffer.concat([
        ...texKeys.map(k => readFileSync(`${prefix}.${k}.bin`)),
        ...(tsHasFx ? ['duo', 'glow', 'params', 'tint'].map(k => readFileSync(`${prefix}.fx.${k}.bin`)) : []),
      ]);
      assert.equal(wasmTex.byteLength, expectedTex.byteLength, `${name}: taille textures WASM`);
      assert.ok(maxByteDiff(wasmTex, expectedTex) <= 1, `${name}: divergence WASM vs Rust textures`);
      wasmExactBits = hash(bytes(wasmCpBytes)) === hash(expectedBin) && hash(bytes(wasmTex)) === hash(expectedTex);
    }
    report.paint[name] = {
      strokes: look.strokes.length,
      cells: rustMeta.cells,
      hasFx: tsHasFx,
      maxFloat32: Math.max(maxScalar, maxMaterial, maxTools),
      maxPixel255: maxPixel,
      exactFieldBits,
      exactPixelBits,
      ...(wasmExactBits !== null ? { wasmExactBits } : {}),
      tsReplayMs,
      rustReplayMs: rustMeta.replayMs,
      gainReplay: tsReplayMs / rustMeta.replayMs,
      tsComposeMs,
      rustComposeMs: rustMeta.composeMs,
      gainCompose: tsComposeMs / rustMeta.composeMs,
      tsTotalMs,
      rustTotalMs: rustMeta.totalMs,
      gainTotal: tsTotalMs / rustMeta.totalMs,
    };
  }
  comparePaint(
    'clean-girl',
    JSON.parse(readFileSync('apps/web-studio/src/assets/style-examples/clean-girl.look.json', 'utf8')),
    { overlay: true, model: 'pigment-km-v1', checkWasm: true, reps: 5 },
  );
  comparePaint('latte', JSON.parse(readFileSync('apps/web-studio/src/assets/style-examples/latte.look.json', 'utf8')), {
    overlay: true,
    model: 'pigment-km-v1',
    checkWasm: false,
    reps: 5,
  });
  comparePaint(
    'smoky-alpha',
    JSON.parse(readFileSync('apps/web-studio/src/assets/style-examples/smoky.look.json', 'utf8')),
    { overlay: false, model: 'alpha', checkWasm: false, reps: 5 },
  );
  const v25Complete = buildCompleteV25Look();
  validate(v25Complete);
  comparePaint('complet-v025', v25Complete, { overlay: true, model: 'pigment-km-v1', checkWasm: true, reps: 5 });
  // Les mêmes gestes, à la largeur de la peau : ovale changeant d'un échantillon à l'autre, pochoir, estompage, gomme.
  const v26Complete = structuredClone({
    ...v25Complete,
    schemaVersion: '0.26.0',
    paintMapping: { model: 'skin-uv1-repair-v1' },
    atlas: { ...v25Complete.atlas, regionMaskVersion: 'p1-regions-v9' },
  });
  const widths = [
    [0.55, 0.12, 0.9],
    [0.7, -0.2, 1.3],
  ];
  for (const stroke of v26Complete.strokes) {
    const layers = stroke.surface?.layerIds ?? [stroke.layerId];
    stroke.surface = { model: 'continuous-skin-v1', layerIds: layers, response: 'cosmetic-surface-v1' };
    if (stroke.transfer) stroke.transfer.model = 'finite-brush-v2';
    if (stroke.pickup) stroke.pickup.model = 'brush-pickup-v2';
    stroke.contact = { brush: 'shader', target: 'all', ...stroke.contact, model: 'brush-contact-v4' };
    stroke.samples.forEach((sample, i) => (sample.footprint = widths[i % 2]));
  }
  validate(v26Complete);
  comparePaint('peau-v026', v26Complete, { overlay: true, model: 'pigment-km-v1', checkWasm: true, reps: 5 });

  // --- Lot 37c : parité croisée & benchmarks des noyaux géométriques (zone_outlines, hair_skull, bvh, face_shape) ---
  function readF64File(file) {
    const buf = readFileSync(file);
    return new Float64Array(buf.buffer, buf.byteOffset, buf.byteLength / 8);
  }
  function readI16File(file) {
    const buf = readFileSync(file);
    return new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  }
  function maxDiff(a, b) {
    assert.equal(a.length, b.length, 'taille tableau');
    let max = 0;
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d > max) max = d;
    }
    return max;
  }
  function benchMedian(fn, reps = 7) {
    const times = [];
    for (let rep = 0; rep <= reps; rep++) {
      const t0 = performance.now();
      fn();
      if (rep > 0) times.push(performance.now() - t0);
    }
    return times.sort((a, b) => a - b)[Math.floor(times.length / 2)];
  }
  function prng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // 1. zone_outlines : synthétique 128² + canonique 1024² (mode 'all' et mode 'product')
  {
    const geoZones = {};
    const synthSize = 128;
    const synthClasses = new Int8Array(synthSize * synthSize).fill(-1);
    for (let y = 10; y < synthSize - 10; y++) {
      for (let x = 10; x < synthSize - 10; x++) {
        const dx = x - 64,
          dy = y - 64;
        const r = Math.hypot(dx, dy);
        if (r < 22) synthClasses[y * synthSize + x] = 3;
        else if (r < 42) synthClasses[y * synthSize + x] = dx < 0 ? 1 : 2;
        else if (r < 54) synthClasses[y * synthSize + x] = 0;
      }
    }
    const cleanLook = JSON.parse(
      readFileSync('apps/web-studio/src/assets/style-examples/clean-girl.look.json', 'utf8'),
    );
    const canonMask = regions.mask(cleanLook);
    const canonAllClasses = ts.zoneClasses(canonMask, 1024, 'all');
    const canonProdClasses = ts.zoneClasses(canonMask, 1024, 'product', cleanLook.products[0]);

    for (const [label, classes, size, reach, reps] of [
      ['synthetique-128', synthClasses, synthSize, 8, 9],
      ['canonique-all-1024', canonAllClasses, 1024, 8, 7],
      ['canonique-product-1024', canonProdClasses, 1024, 8, 7],
    ]) {
      let tsField;
      const tsMs = benchMedian(() => {
        tsField = ts.signedZoneField(classes, size, reach);
      }, reps);
      const outPath = path(`zone-${label}.bin`);
      const rustMeta = JSON.parse(
        run('zone', put(`zone-${label}.cls`, bytes(classes)), String(size), String(reach), outPath, String(reps)),
      );
      const rustField = readF32File(outPath);
      const maxRust = maxDiff(rustField, tsField);
      const exactBits = hash(bytes(rustField)) === hash(bytes(tsField));
      assert.equal(maxRust, 0, `zone_outlines ${label}: écart Rust ${maxRust}`);
      assert.ok(exactBits, `zone_outlines ${label}: SHA-256 Rust différent`);

      const wasmField = wasm.signed_zone_field(classes, size, reach);
      const maxWasm = maxDiff(wasmField, tsField);
      const wasmExactBits = hash(bytes(wasmField)) === hash(bytes(tsField));
      assert.equal(maxWasm, 0, `zone_outlines ${label}: écart WASM ${maxWasm}`);
      assert.ok(wasmExactBits, `zone_outlines ${label}: SHA-256 WASM différent`);

      geoZones[label] = {
        size,
        maxFloat32: maxRust,
        exactBits,
        wasmExactBits,
        sha256: hash(bytes(tsField)),
        tsMs,
        rustMs: rustMeta.ms,
        gain: tsMs / rustMeta.ms,
      };
    }
    report.geometry.zoneOutlines = geoZones;
  }

  // 2. hair_skull : resolveSkullExclusion (256 points dont centre/interne/plafond) + fitFibreBuffers (10 000 sections F32 + 256 sections Int16)
  {
    const rng = prng(20261204);
    const columns = 48,
      rows = 24,
      maxPolar = 1.85;
    const nodes = columns * (rows + 1);
    const envelope = new Float64Array(nodes);
    const offsets = new Float64Array(nodes * 3);
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c < columns; c++) {
        const i = r * columns + c;
        envelope[i] = 0.088 + 0.008 * Math.sin((c / columns) * Math.PI * 2) * Math.cos((r / rows) * 1.4);
        offsets[i * 3] = (rng() - 0.5) * 0.004;
        offsets[i * 3 + 1] = (rng() - 0.5) * 0.004;
        offsets[i * 3 + 2] = (rng() - 0.5) * 0.004;
      }
    }
    // 4 ellipsoïdes (oreilles G/D + pommettes G/D)
    const exclusions = Float64Array.from([
      0.082, -0.015, -0.01, 0.018, 0.032, 0.016, 1, -0.082, -0.015, -0.01, 0.018, 0.032, 0.016, -1, 0.056, -0.025,
      0.055, 0.022, 0.02, 0.018, 1, -0.056, -0.025, 0.055, 0.022, 0.02, 0.018, -1,
    ]);
    const centre = [0, 0.01, -0.015];
    const toRoot = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.002, -0.003, 0.001, 1];
    const fromRootLinear = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const guard = {
      centre,
      columns,
      rows,
      maxPolar,
      envelope,
      offsets,
      exclusions,
      exclusionCount: 4,
      toRoot,
      fromRootLinear,
      clearance: 0.0012,
      maximumPush: 0.012,
    };

    // Points de test : cas critiques d'ellipsoïde + 248 points aléatoires autour du crâne
    const criticalPoints = [
      // Centre exact oreille droite (d2 = 0 < 1e-12, side = +1)
      [0.082, -0.015, -0.01],
      // Centre exact oreille gauche (d2 = 0 < 1e-12, side = -1)
      [-0.082, -0.015, -0.01],
      // Quasi-centre (d2 < 1e-12)
      [0.082 + 1e-9, -0.015, -0.01],
      // Interne oreille droite côté crâne (redirection hors tête + intersection exacte)
      [0.072, -0.01, -0.008],
      // Interne oreille gauche côté crâne
      [-0.072, -0.01, -0.008],
      // Cumul crâne + pommette dépassant maximumPush
      [0.052, -0.024, 0.05],
      // Zone de fondu polaire (1.72..2.05)
      [0.03, -0.06, 0.02],
      // Hors enveloppe (aucune poussée)
      [0.2, 0.2, 0.2],
    ];
    const pointCount = 256;
    const points = new Float64Array(pointCount * 3);
    for (let i = 0; i < criticalPoints.length; i++) points.set(criticalPoints[i], i * 3);
    for (let i = criticalPoints.length; i < pointCount; i++) {
      points[i * 3] = (rng() - 0.5) * 0.22;
      points[i * 3 + 1] = (rng() - 0.5) * 0.22;
      points[i * 3 + 2] = (rng() - 0.5) * 0.22;
    }

    const sourceVerts = 256;
    const sourceRest = new Float32Array(sourceVerts * 3);
    const source = new Float32Array(sourceVerts * 3);
    const rotations = new Float32Array(sourceVerts * 4);
    for (let i = 0; i < sourceVerts; i++) {
      sourceRest[i * 3] = (rng() - 0.5) * 0.16;
      sourceRest[i * 3 + 1] = (rng() - 0.5) * 0.16;
      sourceRest[i * 3 + 2] = (rng() - 0.5) * 0.16;
      source[i * 3] = sourceRest[i * 3] + (rng() - 0.5) * 0.01;
      source[i * 3 + 1] = sourceRest[i * 3 + 1] + (rng() - 0.5) * 0.01;
      source[i * 3 + 2] = sourceRest[i * 3 + 2] + (rng() - 0.5) * 0.01;
      const ax = rng() - 0.5,
        ay = rng() - 0.5,
        az = rng() - 0.5,
        aw = 1 + rng();
      const l = Math.hypot(ax, ay, az, aw);
      rotations[i * 4] = ax / l;
      rotations[i * 4 + 1] = ay / l;
      rotations[i * 4 + 2] = az / l;
      rotations[i * 4 + 3] = aw / l;
    }

    function runHairSkullCase(label, sections, packedTangents, reps) {
      const bIndices = new Uint32Array(sections * 3);
      const bWeights = new Float32Array(sections * 3);
      const rest = new Float32Array(sections * 9);
      const normals = new Float32Array(sections * 9);
      const tangents = new Float32Array(sections * 12);
      for (let s = 0; s < sections; s++) {
        const w0 = rng(),
          w1 = rng(),
          w2 = rng(),
          ws = w0 + w1 + w2;
        bIndices[s * 3] = Math.floor(rng() * sourceVerts);
        bIndices[s * 3 + 1] = Math.floor(rng() * sourceVerts);
        bIndices[s * 3 + 2] = Math.floor(rng() * sourceVerts);
        bWeights[s * 3] = w0 / ws;
        bWeights[s * 3 + 1] = w1 / ws;
        bWeights[s * 3 + 2] = w2 / ws;
        const cx = (rng() - 0.5) * 0.19,
          cy = (rng() - 0.5) * 0.19,
          cz = (rng() - 0.5) * 0.19;
        for (let k = 0; k < 3; k++) {
          const p = (s * 3 + k) * 3;
          const q = (s * 3 + k) * 4;
          rest[p] = cx + (k - 1) * 0.0005;
          rest[p + 1] = cy + (k === 1 ? 0.0005 : 0);
          rest[p + 2] = cz;
          const nx = rng() - 0.5,
            ny = rng() - 0.5,
            nz = rng() - 0.5,
            nl = Math.hypot(nx, ny, nz) || 1;
          normals[p] = nx / nl;
          normals[p + 1] = ny / nl;
          normals[p + 2] = nz / nl;
          const tx = rng() - 0.5,
            ty = rng() - 0.5,
            tz = rng() - 0.5,
            tl = Math.hypot(tx, ty, tz) || 1;
          tangents[q] = tx / tl;
          tangents[q + 1] = ty / tl;
          tangents[q + 2] = tz / tl;
          tangents[q + 3] = 1;
        }
      }
      const tsExcl = new Float64Array(pointCount * 4);
      const tsExclMs = benchMedian(() => {
        const out = [0, 0, 0];
        for (let p = 0; p < pointCount; p++) {
          const ok = ts.resolveSkullExclusion(points[p * 3], points[p * 3 + 1], points[p * 3 + 2], guard, out);
          tsExcl[p * 4] = ok ? 1 : 0;
          tsExcl[p * 4 + 1] = out[0];
          tsExcl[p * 4 + 2] = out[1];
          tsExcl[p * 4 + 3] = out[2];
        }
      }, reps);
      const tsOutPos = new Float32Array(rest.length);
      const tsOutNorm = new Float32Array(normals.length);
      const tsOutTan = packedTangents ? new Int16Array(tangents.length) : new Float32Array(tangents.length);
      let tsPushed = 0;
      const tsFitMs = benchMedian(() => {
        tsPushed = ts.fitFibreBuffers(
          { indices: bIndices, weights: bWeights },
          source,
          sourceRest,
          rotations,
          rest,
          normals,
          tangents,
          tsOutPos,
          tsOutNorm,
          tsOutTan,
          guard,
        );
      }, reps);

      const prefix = path(`hs-${label}`);
      const outPrefix = path(`hs-out-${label}`);
      put(`hs-${label}.envelope.bin`, bytes(envelope));
      put(`hs-${label}.offsets.bin`, bytes(offsets));
      put(`hs-${label}.exclusions.bin`, bytes(exclusions));
      put(`hs-${label}.points.bin`, bytes(points));
      put(`hs-${label}.indices.bin`, bytes(bIndices));
      put(`hs-${label}.weights.bin`, bytes(bWeights));
      put(`hs-${label}.source.bin`, bytes(source));
      put(`hs-${label}.source_rest.bin`, bytes(sourceRest));
      put(`hs-${label}.rotations.bin`, bytes(rotations));
      put(`hs-${label}.rest.bin`, bytes(rest));
      put(`hs-${label}.normals.bin`, bytes(normals));
      put(`hs-${label}.tangents.bin`, bytes(tangents));
      const metaPath = putJSON(`hs-${label}.json`, {
        centre,
        columns,
        rows,
        maxPolar,
        exclusionCount: 4,
        toRoot,
        fromRootLinear,
        clearance: guard.clearance,
        maximumPush: guard.maximumPush,
        packedTangents,
      });
      const rustMeta = JSON.parse(run('hair-skull', metaPath, prefix, outPrefix, String(reps)));
      const rustExcl = readF64File(`${outPrefix}.excl.bin`);
      const rustPos = readF32File(`${outPrefix}.pos.bin`);
      const rustNorm = readF32File(`${outPrefix}.norm.bin`);
      const rustTan = packedTangents ? readI16File(`${outPrefix}.tan.bin`) : readF32File(`${outPrefix}.tan.bin`);

      const maxExclF64 = maxDiff(rustExcl, tsExcl);
      const maxPosF32 = maxDiff(rustPos, tsOutPos);
      const maxNormF32 = maxDiff(rustNorm, tsOutNorm);
      const maxTan = maxDiff(rustTan, tsOutTan);
      assert.equal(rustMeta.pushedSections, tsPushed, `hair_skull ${label}: pushedSections`);
      assert.ok(maxExclF64 <= 1e-12, `hair_skull ${label}: écart resolveSkullExclusion ${maxExclF64}`);
      assert.ok(maxPosF32 <= 1e-6, `hair_skull ${label}: écart positions ${maxPosF32}`);
      assert.ok(maxNormF32 <= 1e-6, `hair_skull ${label}: écart normales ${maxNormF32}`);
      assert.ok(maxTan <= (packedTangents ? 0 : 1e-6), `hair_skull ${label}: écart tangentes ${maxTan}`);

      let wasmMaxExclF64 = null,
        wasmMaxPosF32 = null;
      if (!packedTangents) {
        const exclCfg = Float64Array.from([...centre, columns, rows, maxPolar, 4, guard.clearance, guard.maximumPush]);
        const wasmExcl = new Float64Array(pointCount * 4);
        for (let p = 0; p < pointCount; p++) {
          const r = wasm.resolve_skull_exclusion(
            points[p * 3],
            points[p * 3 + 1],
            points[p * 3 + 2],
            exclCfg,
            envelope,
            offsets,
            exclusions,
          );
          wasmExcl.set(r, p * 4);
        }
        wasmMaxExclF64 = maxDiff(wasmExcl, tsExcl);
        assert.ok(wasmMaxExclF64 <= 1e-12, `hair_skull ${label}: WASM resolveSkullExclusion ${wasmMaxExclF64}`);

        const fullCfg = Float64Array.from([...exclCfg, ...toRoot, ...fromRootLinear]);
        const wPos = new Float32Array(rest.length);
        const wNorm = new Float32Array(normals.length);
        const wTan = new Float32Array(tangents.length);
        const wPushed = wasm.fit_fibre_buffers(
          bIndices,
          bWeights,
          source,
          sourceRest,
          rotations,
          rest,
          normals,
          tangents,
          wPos,
          wNorm,
          wTan,
          fullCfg,
          envelope,
          offsets,
          exclusions,
        );
        assert.equal(wPushed, tsPushed, `hair_skull ${label}: WASM pushedSections`);
        wasmMaxPosF32 = Math.max(maxDiff(wPos, tsOutPos), maxDiff(wNorm, tsOutNorm), maxDiff(wTan, tsOutTan));
        assert.ok(wasmMaxPosF32 <= 1e-6, `hair_skull ${label}: WASM fitFibreBuffers ${wasmMaxPosF32}`);
      }

      return {
        sections,
        pushedSections: tsPushed,
        maxExclF64,
        maxPosF32,
        maxNormF32,
        maxTan,
        ...(wasmMaxExclF64 !== null ? { wasmMaxExclF64, wasmMaxPosF32 } : {}),
        tsExclMs,
        rustExclMs: rustMeta.exclMs,
        gainExcl: tsExclMs / rustMeta.exclMs,
        tsFitMs,
        rustFitMs: rustMeta.fitMs,
        gainFit: tsFitMs / rustMeta.fitMs,
      };
    }

    report.geometry.hairSkull = {
      fibres10kF32: runHairSkullCase('10k-f32', 10000, false, 7),
      fibres256I16: runHairSkullCase('256-i16', 256, true, 7),
    };
  }

  // 3. bvh : comparaison HairPicker (Three.js Raycaster) vs Rust Bvh vs WASM GeometryBvh sur 20 000 triangles et 512 rayons
  {
    const { THREE } = ts;
    const grid = 100;
    const verts = (grid + 1) * (grid + 1);
    const positions = new Float32Array(verts * 3);
    for (let y = 0; y <= grid; y++) {
      for (let x = 0; x <= grid; x++) {
        const i = (y * (grid + 1) + x) * 3;
        const fx = x / grid - 0.5;
        const fy = y / grid - 0.5;
        positions[i] = fx;
        positions[i + 1] = fy;
        positions[i + 2] = 0.08 * Math.sin(fx * 9) * Math.cos(fy * 7) + 0.02 * Math.cos((fx + fy) * 14);
      }
    }
    const indices = new Uint32Array(grid * grid * 6);
    let idxCursor = 0;
    for (let y = 0; y < grid; y++) {
      for (let x = 0; x < grid; x++) {
        const i0 = y * (grid + 1) + x;
        const i1 = i0 + 1;
        const i2 = i0 + grid + 1;
        const i3 = i2 + 1;
        indices[idxCursor++] = i0;
        indices[idxCursor++] = i1;
        indices[idxCursor++] = i3;
        indices[idxCursor++] = i0;
        indices[idxCursor++] = i3;
        indices[idxCursor++] = i2;
      }
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setIndex(new THREE.BufferAttribute(indices, 1));
    const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.updateMatrixWorld(true);

    const rng = prng(37003);
    const rayCount = 512;
    const rays = new Float64Array(rayCount * 8);
    for (let r = 0; r < rayCount; r++) {
      const o = r * 8;
      // 85 % sur la grille, 15 % hors grille pour tester aussi les rayons manqués
      const spread = r % 7 === 0 ? 1.4 : 0.96;
      const ox = (rng() - 0.5) * spread;
      const oy = (rng() - 0.5) * spread;
      const fromBack = r % 5 === 0;
      const oz = fromBack ? -1.2 : 1.2;
      const dx = (rng() - 0.5) * 0.14;
      const dy = (rng() - 0.5) * 0.14;
      const dz = fromBack ? 1 : -1;
      const l = Math.hypot(dx, dy, dz);
      rays[o] = ox;
      rays[o + 1] = oy;
      rays[o + 2] = oz;
      rays[o + 3] = dx / l;
      rays[o + 4] = dy / l;
      rays[o + 5] = dz / l;
      rays[o + 6] = 0;
      rays[o + 7] = 10;
    }

    let picker;
    const tsBuildMs = benchMedian(() => {
      picker = new ts.HairPicker(geom);
    }, 5);

    const raycaster = new THREE.Raycaster();
    const v0 = new THREE.Vector3(),
      v1 = new THREE.Vector3(),
      v2 = new THREE.Vector3(),
      bary = new THREE.Vector3();
    const tsResults = new Array(rayCount);
    let tsHits = 0;
    const tsRaycastMs = benchMedian(() => {
      tsHits = 0;
      for (let r = 0; r < rayCount; r++) {
        const o = r * 8;
        raycaster.ray.origin.set(rays[o], rays[o + 1], rays[o + 2]);
        raycaster.ray.direction.set(rays[o + 3], rays[o + 4], rays[o + 5]);
        raycaster.near = rays[o + 6];
        raycaster.far = rays[o + 7];
        const hits = [];
        picker.raycast(mesh, raycaster, hits);
        if (hits.length) {
          hits.sort((a, b) => a.distance - b.distance);
          const h = hits[0];
          const t = h.faceIndex;
          v0.fromArray(positions, indices[t * 3] * 3);
          v1.fromArray(positions, indices[t * 3 + 1] * 3);
          v2.fromArray(positions, indices[t * 3 + 2] * 3);
          THREE.Triangle.getBarycoord(h.point, v0, v1, v2, bary);
          tsResults[r] = {
            hit: true,
            tri: t,
            dist: h.distance,
            point: [h.point.x, h.point.y, h.point.z],
            bary: [bary.x, bary.y, bary.z],
          };
          tsHits++;
        } else {
          tsResults[r] = { hit: false };
        }
      }
    }, 5);

    const bvhOutPath = path('bvh-out.bin');
    const rustMeta = JSON.parse(
      run(
        'bvh',
        put('bvh-pos.bin', bytes(positions)),
        put('bvh-idx.bin', bytes(indices)),
        put('bvh-rays.bin', bytes(rays)),
        'double',
        '1e-7',
        bvhOutPath,
        '5',
      ),
    );
    const rustRaw = readF64File(bvhOutPath);
    let maxDistDiff = 0,
      maxPointDiff = 0,
      maxBaryDiff = 0;
    assert.equal(rustMeta.hits, tsHits, 'bvh: nombre de hits');
    for (let r = 0; r < rayCount; r++) {
      const d = r * 10;
      const rHit = rustRaw[d] > 0.5;
      assert.equal(rHit, tsResults[r].hit, `bvh rayon ${r}: hit/miss`);
      if (!rHit) continue;
      assert.equal(rustRaw[d + 1], tsResults[r].tri, `bvh rayon ${r}: triangle`);
      maxDistDiff = Math.max(maxDistDiff, Math.abs(rustRaw[d + 2] - tsResults[r].dist));
      for (let a = 0; a < 3; a++) {
        maxPointDiff = Math.max(maxPointDiff, Math.abs(rustRaw[d + 3 + a] - tsResults[r].point[a]));
        maxBaryDiff = Math.max(maxBaryDiff, Math.abs(rustRaw[d + 6 + a] - tsResults[r].bary[a]));
      }
    }
    assert.ok(maxDistDiff <= 1e-6, `bvh: écart distance ${maxDistDiff}`);
    assert.ok(maxPointDiff <= 1e-6, `bvh: écart point ${maxPointDiff}`);
    assert.ok(maxBaryDiff <= 1e-6, `bvh: écart barycentriques ${maxBaryDiff}`);

    // Contrôle WASM GeometryBvh sur les 64 premiers rayons
    const wasmBvh = new wasm.GeometryBvh(positions, indices, 1e-7);
    let wasmMaxDiff = 0;
    for (let r = 0; r < 64; r++) {
      const res = wasmBvh.raycast(positions, indices, rays.subarray(r * 8, r * 8 + 8), 2, false);
      assert.equal(res.length > 0, tsResults[r].hit, `bvh WASM rayon ${r}`);
      if (res.length > 0) {
        assert.equal(res[0], tsResults[r].tri, `bvh WASM triangle ${r}`);
        wasmMaxDiff = Math.max(wasmMaxDiff, Math.abs(res[1] - tsResults[r].dist));
        for (let a = 0; a < 3; a++) wasmMaxDiff = Math.max(wasmMaxDiff, Math.abs(res[5 + a] - tsResults[r].bary[a]));
      }
    }
    wasmBvh.free();
    assert.ok(wasmMaxDiff <= 1e-6, `bvh WASM: écart ${wasmMaxDiff}`);

    report.geometry.bvh = {
      triangles: indices.length / 3,
      rays: rayCount,
      hits: tsHits,
      nodes: rustMeta.nodes,
      maxDistDiff,
      maxPointDiff,
      maxBaryDiff,
      wasmMaxDiff,
      tsBuildMs,
      rustBuildMs: rustMeta.buildMs,
      gainBuild: tsBuildMs / rustMeta.buildMs,
      tsRaycastMs,
      rustRaycastMs: rustMeta.raycastMs,
      gainRaycast: tsRaycastMs / rustMeta.raycastMs,
    };

    // 4. face_shape : deformFaceBuffers (10 201 sommets × 6 champs) + recompute_smooth_normals (20 000 triangles)
    const rngFs = prng(37004);
    const activeCount = 6;
    const baseNormals = new Float32Array(verts * 3);
    const baseTangents = new Float32Array(verts * 4);
    for (let i = 0; i < verts; i++) {
      baseNormals[i * 3] = 0;
      baseNormals[i * 3 + 1] = 0;
      baseNormals[i * 3 + 2] = 1;
      baseTangents[i * 4] = 1;
      baseTangents[i * 4 + 1] = 0;
      baseTangents[i * 4 + 2] = 0;
      baseTangents[i * 4 + 3] = i % 2 === 0 ? 1 : -1;
    }
    const fields = [];
    const packedFields = new Float32Array(activeCount * verts * 12);
    for (let f = 0; f < activeCount; f++) {
      const arr = new Float32Array(verts * 12);
      for (let i = 0; i < verts; i++) {
        const o = i * 12;
        arr[o] = (rngFs() - 0.5) * 0.02;
        arr[o + 1] = (rngFs() - 0.5) * 0.02;
        arr[o + 2] = (rngFs() - 0.5) * 0.02;
        for (let j = 0; j < 9; j++) arr[o + 3 + j] = (rngFs() - 0.5) * 0.15;
      }
      fields.push(arr);
      packedFields.set(arr, f * verts * 12);
    }
    const weights = [0.6, -0.45, 0.8, 0.3, -0.25, 0.5];
    const active = weights.map((weight, index) => ({ index, weight }));
    const m4 = new THREE.Matrix4().compose(
      new THREE.Vector3(0.01, -0.02, 0.005),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, -0.12, 0.04)),
      new THREE.Vector3(1.03, 0.98, 1.01),
    );
    const nm3 = new THREE.Matrix3().getNormalMatrix(m4);
    const toLocal = Array.from(m4.elements);
    const normalToLocal = Array.from(nm3.elements);

    const tsDefPos = new Float32Array(positions.length);
    const tsDefNorm = new Float32Array(baseNormals.length);
    const tsDefTan = new Float32Array(baseTangents.length);
    const tsDeformMs = benchMedian(() => {
      ts.deformFaceBuffers(
        tsDefPos,
        tsDefNorm,
        tsDefTan,
        { position: positions, normal: baseNormals, tangent: baseTangents, fields },
        active,
        toLocal,
        normalToLocal,
      );
    }, 7);

    const smoothGeom = new THREE.BufferGeometry();
    smoothGeom.setAttribute('position', new THREE.BufferAttribute(tsDefPos, 3));
    smoothGeom.setIndex(new THREE.BufferAttribute(indices, 1));
    const tsNormalsMs = benchMedian(() => {
      smoothGeom.computeVertexNormals();
    }, 7);
    const tsSmoothNormals = smoothGeom.getAttribute('normal').array;

    const fsPrefix = path('fs-in');
    const fsOut = path('fs-out');
    put('fs-in.pos.bin', bytes(positions));
    put('fs-in.norm.bin', bytes(baseNormals));
    put('fs-in.tan.bin', bytes(baseTangents));
    put('fs-in.fields.bin', bytes(packedFields));
    put('fs-in.indices.bin', bytes(indices));
    const fsMeta = JSON.parse(
      run('face-shape', putJSON('fs-meta.json', { weights, toLocal, normalToLocal }), fsPrefix, fsOut, '7'),
    );
    const rPos = readF32File(`${fsOut}.pos.bin`);
    const rNorm = readF32File(`${fsOut}.norm.bin`);
    const rTan = readF32File(`${fsOut}.tan.bin`);
    const rSmooth = readF32File(`${fsOut}.smooth.bin`);
    const maxDefPos = maxDiff(rPos, tsDefPos);
    const maxDefNorm = maxDiff(rNorm, tsDefNorm);
    const maxDefTan = maxDiff(rTan, tsDefTan);
    const maxSmooth = maxDiff(rSmooth, tsSmoothNormals);
    assert.ok(maxDefPos <= 1e-6, `face_shape: écart positions ${maxDefPos}`);
    assert.ok(maxDefNorm <= 1e-6, `face_shape: écart normales ${maxDefNorm}`);
    assert.ok(maxDefTan <= 1e-6, `face_shape: écart tangentes ${maxDefTan}`);
    assert.ok(maxSmooth <= 1e-6, `face_shape: écart normales lisses ${maxSmooth}`);

    // Contrôle WASM deform_face_buffers + recompute_smooth_normals
    const wDefPos = new Float32Array(positions.length);
    const wDefNorm = new Float32Array(baseNormals.length);
    const wDefTan = new Float32Array(baseTangents.length);
    const params = Float64Array.from([...toLocal, ...normalToLocal, ...weights]);
    wasm.deform_face_buffers(wDefPos, wDefNorm, wDefTan, positions, baseNormals, baseTangents, packedFields, params);
    const wSmooth = new Float32Array(positions.length);
    wasm.recompute_smooth_normals(wDefPos, indices, wSmooth);
    const wasmMaxDeform = Math.max(
      maxDiff(wDefPos, tsDefPos),
      maxDiff(wDefNorm, tsDefNorm),
      maxDiff(wDefTan, tsDefTan),
    );
    const wasmMaxSmooth = maxDiff(wSmooth, tsSmoothNormals);
    assert.ok(wasmMaxDeform <= 1e-6, `face_shape WASM deform: ${wasmMaxDeform}`);
    assert.ok(wasmMaxSmooth <= 1e-6, `face_shape WASM smooth: ${wasmMaxSmooth}`);

    report.geometry.faceShape = {
      vertices: verts,
      activeFields: activeCount,
      triangles: indices.length / 3,
      maxDefPos,
      maxDefNorm,
      maxDefTan,
      maxSmooth,
      wasmMaxDeform,
      wasmMaxSmooth,
      tsDeformMs,
      rustDeformMs: fsMeta.deformMs,
      gainDeform: tsDeformMs / fsMeta.deformMs,
      tsNormalsMs,
      rustNormalsMs: fsMeta.normalsMs,
      gainNormals: tsNormalsMs / fsMeta.normalsMs,
    };
  }

  // Taille en dernier : un module trop lourd échoue, mais après avoir dit si les résultats sont justes.
  report.gzipBytes = execFileSync('gzip', ['-9nc', join(target, 'web/makeup_core_bg.wasm')]).length;
  console.log(JSON.stringify(report, null, 2));
  assert.ok(report.gzipBytes < 250_000, `makeup_core_bg.wasm : ${report.gzipBytes} octets gzip, plafond 250 000`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
