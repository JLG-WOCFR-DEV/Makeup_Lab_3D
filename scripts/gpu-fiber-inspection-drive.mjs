// Vérifie que l'inspection Auto transmet toujours les dépôts de mascara et de gel aux fibres.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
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
  await page.goto(
    new URL('?step=brow-makeup&example=clean-girl', process.env.PROOF_URL ?? 'http://127.0.0.1:5194').href,
    { waitUntil: 'domcontentloaded' },
  );
  await page.waitForFunction(
    () => {
      const s = window.__makeupLab;
      return s?.canMutate() && s.gpu && !s.needsShaderPreparation && s.look.strokes.length === 48;
    },
    null,
    { timeout: 300000 },
  );
  const report = await page.evaluate(async () => {
    const studio = window.__makeupLab;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const waitFor = async (label, test) => {
      const until = performance.now() + 60000;
      while (!test()) {
        if (studio.snapshot.error || performance.now() > until) throw Error(studio.snapshot.error ?? label);
        await sleep(40);
      }
    };
    const ready = () => studio.canMutate() && !studio.needsShaderPreparation;
    const inspected = () => ready() && !studio.inspectionPending && studio.inspectedRevision === studio.gpuRevision;
    studio.setOptions({ ...studio.options, graphics: 'auto', brows: 'natural', brushUnlimited: false, before: false });
    studio.view('eyes');
    await waitFor('initialisation Auto', inspected);
    // Lire la pellicule effectivement reçue par chaque contrôleur, avec les UV de vrais gestes.
    const peak = (id, controller) => {
      const layer = studio.look.layers.find(layer => layer.id === id);
      const samples = studio.look.strokes.filter(stroke => stroke.layerId === id).flatMap(stroke => stroke.samples);
      return Math.max(0, ...samples.map(sample => controller.coating(sample.uv, layer.region).coverage));
    };
    const toggleCheck = async (id, controller) => {
      const shown = peak(id, controller);
      if (!(shown > 0)) throw Error('Aucun dépôt reçu par les fibres de ' + id);
      studio.toggleLayer(id);
      await waitFor('masquage de ' + id, inspected);
      const hidden = peak(id, controller);
      studio.toggleLayer(id);
      await waitFor('réaffichage de ' + id, inspected);
      const returned = peak(id, controller);
      if (hidden !== 0 || returned !== shown) throw Error('Pellicule non restaurée sur ' + id);
      return { id, shown, hidden, returned };
    };
    const mascaraLayer = studio.look.layers.find(
      layer => layer.id.includes('mascara') && layer.region === 'leftEyelashes',
    );
    const mascara = await toggleCheck(mascaraLayer.id, studio.surface.lashes);
    const { applicationKit } = await import('/src/kit.ts');
    const { browPath } = await import('/@fs/Volumes/Dev/Code/Makeup_Lab_3D/tests/brow-cosmetics-fixture.ts');
    const gel = applicationKit(['gel-sourcils-transparent'])[0];
    await studio.addProduct(gel);
    studio.setOptions({
      ...studio.options,
      productId: gel.id,
      tool: 'deposit',
      brush: 'spoolie',
      before: false,
      view: 'material',
      radius: 0.024,
      pressure: 0.9,
    });
    const region = 'leftEyebrow';
    const reserveBefore = studio.look.brushReserves[gel.id];
    await waitFor('préparation du gel', ready);
    await studio.extendStudy(gel, [region]);
    await waitFor('préparation de la nouvelle zone sourcil', inspected);
    const root = studio.renderer.domElement;
    root.setPointerCapture = () => {};
    root.releasePointerCapture = () => {};
    const pointer = (type, at, buttons) =>
      root.dispatchEvent(
        new PointerEvent(type, {
          buttons,
          button: 0,
          pointerId: 22,
          pointerType: 'mouse',
          bubbles: true,
          clientX: at.x,
          clientY: at.y,
        }),
      );
    let appliedDuringDrag = 0;
    const apply = studio.surface.setGroomCoating.bind(studio.surface);
    studio.surface.setGroomCoating = coating => {
      if (studio.pointerId !== null) appliedDuringDrag++;
      apply(coating);
    };
    for (const uv of browPath(studio.face, region)) {
      const pt = studio.screenPoint(uv, 'skin');
      if (!pt) continue;
      pointer('pointermove', pt, 0);
      pointer('pointerdown', pt, 1);
      for (let i = 1; i <= 7; i++) {
        const next = studio.screenPoint({ u: uv.u, v: uv.v + 0.0009 * i }, 'skin');
        if (next) pointer('pointermove', next, 1);
        await sleep(35);
      }
      await sleep(400);
      pointer('pointerup', pt, 0);
      await waitFor('inspection du nouveau gel', inspected);
      if (studio.look.strokes.some(stroke => stroke.layerId === gel.id + '-' + region) && appliedDuringDrag > 0) break;
    }
    const gelCoating = await toggleCheck(gel.id + '-' + region, studio.surface.brows);
    const reserveAfter = studio.look.brushReserves[gel.id];
    if (!(reserveAfter < reserveBefore && appliedDuringDrag > 0 && studio.surface.groomedGuides.brows > 0))
      throw Error('Le gel doit consommer sa réserve et actualiser les fibres pendant le glisser');
    const gelUpdates = appliedDuringDrag;
    const productId = mascaraLayer.productId;
    studio.setOptions({ ...studio.options, productId, brush: 'spoolie' });
    studio.pinFaceMotion(new Float32Array(16));
    await waitFor('préparation du mascara', inspected);
    const { EYELASH_FIBRES } = await import('/src/eyelash-fibres.ts');
    let lashes;
    studio.surface.root.traverse(mesh => {
      if (mesh.material?.userData.makeupSurface === 'eyelashes') lashes = mesh;
    });
    const sides = EYELASH_FIBRES.sides;
    const stride = (EYELASH_FIBRES.sections + 1) * sides;
    const ringCenter = (fiber, ring) => {
      const vertex = studio.camera.position.clone(),
        center = vertex.clone().set(0, 0, 0);
      for (let s = 0; s < sides; s++) center.add(lashes.getVertexPosition(fiber * stride + ring * sides + s, vertex));
      center.divideScalar(sides).applyMatrix4(lashes.matrixWorld).project(studio.camera);
      const rect = root.getBoundingClientRect();
      return { x: rect.left + ((center.x + 1) * rect.width) / 2 + 1, y: rect.top + ((1 - center.y) * rect.height) / 2 };
    };
    const mascaraReserveBefore = studio.look.brushReserves[productId];
    const strokesBefore = studio.look.strokes.length;
    for (let f = 0; f < lashes.geometry.userData.eyelashes.count; f += 3) {
      const start = ringCenter(f, 3);
      if (studio.hit(start.x, start.y)?.object.material.userData.makeupSurface !== 'eyelashes') continue;
      pointer('pointermove', start, 0);
      pointer('pointerdown', start, 1);
      for (let ring = 3; ring <= 14; ring++) {
        await sleep(28);
        pointer('pointermove', ringCenter(f, ring), 1);
      }
      await sleep(400);
      pointer('pointerup', ringCenter(f, 14), 0);
      await waitFor('inspection des cils', inspected);
      if (studio.look.strokes.length > strokesBefore && appliedDuringDrag > gelUpdates) break;
    }
    const mascaraReserveAfter = studio.look.brushReserves[productId];
    const additions = studio.look.strokes.slice(strokesBefore);
    const mascaraUpdates = appliedDuringDrag - gelUpdates;
    if (!(
      additions.length &&
      additions.every(
        stroke =>
          stroke.grooming && studio.look.layers.find(layer => layer.id === stroke.layerId)?.productId === productId,
      ) &&
      mascaraReserveAfter < mascaraReserveBefore &&
      mascaraUpdates > 0
    ))
      throw Error('Le mascara doit déposer, coiffer les cils et consommer sa réserve pendant le glisser');
    return {
      mascara: {
        ...mascara,
        reserveBefore: mascaraReserveBefore,
        reserveAfter: mascaraReserveAfter,
        appliedDuringDrag: mascaraUpdates,
        strokes: additions.length,
      },
      gel: gelCoating,
      reserveBefore,
      reserveAfter,
      appliedDuringDrag: gelUpdates,
      guides: studio.surface.groomedGuides,
      graphics: studio.options.graphics,
      backend: studio.snapshot.backend,
    };
  });
  assert.deepEqual(errors, []);
  await mkdir('output/gpu-shade-add', { recursive: true });
  await writeFile('output/gpu-shade-add/auto-fibres.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  await browser.close();
}
