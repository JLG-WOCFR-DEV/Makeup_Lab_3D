// Comparaison de l’ajout d’une teinte sur une étude déjà peinte, dans un profil navigateur isolé.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const baseline = process.argv.includes('--baseline');
const origin = process.env.PROOF_URL ?? 'http://127.0.0.1:5194';
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ??
    homedir() +
      '/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('?step=lips&example=clean-girl', origin).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => {
      const s = window.__makeupLab;
      return s?.canMutate() && s.gpu && !s.needsShaderPreparation && s.look.strokes.length === 48;
    },
    undefined,
    { timeout: 300000 },
  );
  const result = await page.evaluate(async () => {
    const s = window.__makeupLab;
    const { applicationKit } = await import('/src/kit.ts');
    const target = applicationKit(['rouge-nude'])[0];
    const check = (condition, label) => {
      if (!condition) throw Error(label);
    };
    const digest = async values =>
      Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', values)), byte =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
    const fingerprint = async cp => ({
      scalar: await digest(cp.scalar),
      material: await digest(cp.material),
      tools: await digest(cp.brush.values),
      toolsCount: cp.brush.values.length,
      cells: cp.layout.count,
      strokes: cp.strokeCount,
    });
    const settle = async () => {
      for (let n = 0; n < 600; n++) {
        if (s.snapshot.error) throw Error(s.snapshot.error);
        if (s.canMutate() && !s.needsShaderPreparation) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw Error('Studio occupé');
    };
    await settle();
    const before = (await s.captureProject()).checkpoint,
      first = await fingerprint(before);
    check(
      before.brush.values.some(value => value !== 0),
      'Réserve de l’estompeur vide avant la mesure',
    );
    const gpu = s.gpu;
    let checkpoints = 0;
    const checkpoint = gpu.checkpoint;
    gpu.checkpoint = function (...args) {
      checkpoints++;
      return checkpoint.apply(this, args);
    };
    const start = performance.now();
    await s.addProduct(target);
    const elapsedMs = performance.now() - start,
      sameEngine = s.gpu === gpu,
      addCheckpoints = checkpoints;
    gpu.checkpoint = checkpoint;
    const after = (await s.captureProject()).checkpoint;
    check(
      after.scalar.length === before.scalar.length &&
        (await digest(after.scalar)) === first.scalar &&
        (await digest(after.material)) === first.material,
      'Champs modifiés à la sélection',
    );
    const previousTools = before.brush.values.length;
    check(
      after.brush.values.length === previousTools + 8 && after.brush.productIds.at(-1) === target.id,
      'Taille ou ordre des outils invalide',
    );
    check(
      (await digest(after.brush.values.subarray(0, previousTools))) === first.tools &&
        after.brush.values.subarray(previousTools).every(value => value === 0),
      'Réserves altérées à la sélection',
    );
    await s.addProduct(target);
    check(s.getProducts().filter(p => p.id === target.id).length === 1, 'Produit dupliqué');
    return {
      target: target.id,
      before: first,
      elapsedMs,
      sameEngine,
      addCheckpoints,
      avatar: s.surface.id,
      hairTriangles: s.surface.hairTriangles,
    };
  });
  console.log('Ajout mesuré', JSON.stringify(result));
  const point = await page.evaluate(async target => {
    const s = window.__makeupLab;
    s.setOptions({ ...s.options, productId: target, brush: 'lip', tool: 'deposit', view: 'material', before: false });
    s.view('lips');
    await new Promise(resolve => setTimeout(resolve, 300));
    const stroke = s.look.strokes.find(stroke => stroke.mode === 'deposit' && stroke.layerId.includes('lowerLip'));
    if (!stroke) throw Error('Le style doit comporter un dépôt sur la lèvre inférieure');
    return s.screenPoint(stroke.samples[Math.floor(stroke.samples.length / 2)].uv);
  }, result.target);
  assert.ok(point);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 2, point.y, { steps: 3 });
  await page.mouse.up();
  await page.waitForFunction(
    id => {
      const s = window.__makeupLab;
      return (
        s.canMutate() &&
        !s.layerJob &&
        s.look.strokes.some(stroke => s.look.layers.find(layer => layer.id === stroke.layerId)?.productId === id)
      );
    },
    result.target,
    { timeout: 90000 },
  );
  const history = await page.evaluate(async () => {
    const s = window.__makeupLab,
      { encodeProject, decodeProject } =
        await import('/@fs/Volumes/Dev/Code/Makeup_Lab_3D/packages/project-io/src/archive.ts');
    const painted = await s.captureProject(),
      reloaded = await decodeProject(await encodeProject(painted));
    const equal = (a, b) => {
      if (a.byteLength !== b.byteLength) return false;
      const left = new Uint32Array(a.buffer, a.byteOffset, a.length),
        right = new Uint32Array(b.buffer, b.byteOffset, b.length);
      for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
      return true;
    };
    const check = (condition, message) => {
      if (!condition) throw Error(message);
    };
    check(
      equal(reloaded.checkpoint.scalar, painted.checkpoint.scalar) &&
        equal(reloaded.checkpoint.material, painted.checkpoint.material) &&
        equal(reloaded.checkpoint.brush.values, painted.checkpoint.brush.values),
      'Archive .makeup altérée',
    );
    await s.undo();
    const undone = s.exportLook().strokes.length;
    await s.redo();
    const redone = s.exportLook().strokes.length;
    check(redone === painted.look.strokes.length && undone === 48, 'Historique du premier dépôt incorrect');
    s.clear();
    const cleared = await s.captureProject();
    check(
      cleared.checkpoint.brush.values.length === painted.checkpoint.brush.values.length &&
        cleared.checkpoint.brush.values.every(x => x === 0),
      'Remise à zéro des réserves incomplète',
    );
    return {
      undo: undone,
      redo: redone,
      archiveBytesVerified:
        painted.checkpoint.scalar.byteLength +
        painted.checkpoint.material.byteLength +
        painted.checkpoint.brush.values.byteLength,
    };
  });
  if (!baseline) {
    await page.waitForFunction(
      () => window.__makeupLab.canMutate() && !window.__makeupLab.needsShaderPreparation,
      null,
      { timeout: 90000 },
    );
    result.capacity = await page.evaluate(async () => {
      const studio = window.__makeupLab;
      const { CATALOG, MAX_STUDY_PRODUCTS, skinApplicationProduct } =
        await import('/@fs/Volumes/Dev/Code/Makeup_Lab_3D/packages/domain/src/index.ts');
      const candidates = CATALOG.entries
        .map(entry => skinApplicationProduct(entry.product))
        .filter(product => !studio.look.products.some(p => p.id === product.id));
      const needed = MAX_STUDY_PRODUCTS - studio.look.products.length;
      if (candidates.length <= needed) throw Error('Nombre de candidats insuffisant pour tester le plafond');
      const gpu = studio.gpu;
      for (const product of candidates.slice(0, needed)) await studio.addProduct(product);
      let refusal;
      try {
        await studio.addProduct(candidates[needed]);
      } catch (error) {
        refusal = error.message;
      }
      const cp = (await studio.captureProject()).checkpoint;
      if (
        !refusal?.includes(String(MAX_STUDY_PRODUCTS)) ||
        cp.brush.values.length !== MAX_STUDY_PRODUCTS * 8 ||
        studio.look.products.length !== MAX_STUDY_PRODUCTS ||
        !cp.brush.values.every(value => value === 0) ||
        studio.gpu !== gpu
      )
        throw Error('Limite ou réserves GPU à pleine capacité inattendues.');
      return { products: MAX_STUDY_PRODUCTS, brushValues: cp.brush.values.length, refusal };
    });
  }
  assert.deepEqual(errors, []);
  await mkdir('output/gpu-shade-add', { recursive: true });
  const report = { ...result, ...history, errors };
  console.log(JSON.stringify(report));
  await writeFile(
    'output/gpu-shade-add/' + (baseline ? 'before' : 'after') + '.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  assert.equal(result.sameEngine, !baseline);
  assert.equal(result.addCheckpoints, baseline ? 1 : 0);
} finally {
  await browser.close();
}
