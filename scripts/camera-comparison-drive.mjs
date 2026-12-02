// Recette bureau du build local ou du Site. Fournir une vidéo synthétique .y4m créée par camera-tryon-video.mjs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const [base, videoFile] = process.argv.slice(2);
const video = resolve(videoFile);
await access(video);
const url = new URL(base);
url.searchParams.set('step', 'styles');
url.searchParams.set('example', 'soft-glam');
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: [
    '--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist',
    '--use-angle=metal',
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-video-capture=' + video,
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(120000);
  await page.context().grantPermissions(['camera'], { origin: url.origin });
  const externalWrites = [];
  await page.context().route('**/*', route => {
    const target = new URL(route.request().url());
    if (['http:', 'https:'].includes(target.protocol) && target.origin !== url.origin) {
      externalWrites.push(target.origin + target.pathname);
      return route.abort();
    }
    return route.continue();
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  if (process.env.EXPECT_TRACKER === 'main') {
    await page.addInitScript(() => {
      window.Worker = new Proxy(Worker, {
        construct(target, args) {
          if (String(args[0]).startsWith('blob:')) throw new DOMException('Worker indisponible', 'SecurityError');
          return Reflect.construct(target, args);
        },
      });
    });
  }
  if (process.env.EXPECT_COMPOSER) {
    await page.addInitScript(expected => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        const isCamera = kind === 'webgl2' && this.classList.contains('camera-tryon-webgl');
        if (isCamera && expected === 'cpu') return null;
        const context = getContext.call(this, kind, ...args);
        if (isCamera) window.cameraGL = context;
        return context;
      };
    }, process.env.EXPECT_COMPOSER);
  }
  // Garder dans le banc une copie indépendante de la trame brute avant la détection et la composition.
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    const captured = new WeakMap();
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      draw.apply(this, args);
      if (args[0] instanceof HTMLVideoElement && this.canvas.matches('.camera-tryon-input, .camera-tryon-canvas')) {
        const previous = captured.get(this.canvas);
        const ref = !previous || previous === window.rawFrame ? document.createElement('canvas') : previous;
        if (ref.width !== this.canvas.width || ref.height !== this.canvas.height) {
          ref.width = this.canvas.width;
          ref.height = this.canvas.height;
        }
        draw.call(ref.getContext('2d'), this.canvas, 0, 0);
        captured.set(this.canvas, ref);
        if (this.canvas.matches('.camera-tryon-canvas')) window.rawFrame = ref;
      }
      if (this.canvas.closest('.comparison-before') && captured.has(args[0])) {
        window.rawFrame = captured.get(args[0]);
      }
    };
    const read = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      // Figer depuis Avant ou Après lit la trame d'entrée sans l'afficher dans le rideau.
      if (this.canvas.matches('.camera-tryon-input')) window.rawFrame = captured.get(this.canvas);
      return read.apply(this, args);
    };
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const length = JSON.parse(
    await readFile(
      new URL('../apps/web-studio/src/assets/style-examples/soft-glam.look.json', import.meta.url),
      'utf8',
    ),
  ).strokes.length;
  await page
    .locator('.status-details')
    .getByText(length + ' gestes', { exact: true })
    .waitFor();
  if (await page.getByRole('button', { name: 'Essayer', exact: true }).isVisible())
    await page.getByRole('button', { name: 'Essayer', exact: true }).click();
  await page.getByRole('button', { name: 'Caméra', exact: true }).click();
  const dialog = page.locator('dialog.camera-tryon');
  const activate = dialog.getByRole('button', { name: 'Activer la caméra' });
  await activate.click();
  const compare = dialog.getByRole('button', { name: 'Comparer', exact: true });
  const slider = dialog.getByRole('slider', { name: 'Position du rideau' });
  const saveComparison = dialog.getByRole('button', { name: 'Enregistrer la comparaison' });
  const savePair = dialog.getByRole('button', { name: 'Enregistrer côte à côte' });
  const intensity = dialog.getByRole('slider', { name: 'Intensité du maquillage' });
  const exportMenu = dialog.getByRole('button', { name: 'Exporter', exact: true });
  await compare.waitFor();
  const activeTracker = await dialog.getAttribute('data-tracker');
  if (process.env.EXPECT_TRACKER) {
    await page.waitForFunction(
      expected => document.querySelector('.camera-tryon')?.dataset.tracker === expected,
      process.env.EXPECT_TRACKER,
    );
  }
  if (process.env.EXPECT_COMPOSER) {
    await page.waitForFunction(
      expected => document.querySelector('.camera-tryon')?.dataset.composer === expected,
      process.env.EXPECT_COMPOSER,
    );
  }
  const activeComposer = await dialog.getAttribute('data-composer');
  assert.equal(await intensity.inputValue(), '100');
  assert.equal(await exportMenu.count(), 0);
  assert.equal(await saveComparison.count(), 0);
  assert.equal(await savePair.count(), 0);
  await compare.click();
  await page.waitForFunction(
    () =>
      Number(document.querySelector('.camera-tryon')?.dataset.changed) > 0 &&
      document.querySelector('.camera-tryon .comparison-before canvas')?.width === window.rawFrame?.width,
  );
  assert.ok(await slider.evaluate(input => input === document.activeElement));
  await slider.press('Home');
  assert.equal(await slider.inputValue(), '0');
  await slider.press('End');
  assert.equal(await slider.inputValue(), '100');
  const bounds = await slider.boundingBox();
  assert.ok(bounds.height >= 44);
  await slider.click({ position: { x: bounds.width / 4, y: bounds.height / 2 } });
  const split = await slider.inputValue();
  assert.ok(Number(split) > 0 && Number(split) < 50);
  await compare.click();
  await slider.waitFor({ state: 'detached' });
  await dialog.getByRole('button', { name: 'Avant', exact: true }).click();
  await compare.press('Enter');
  assert.equal(await slider.inputValue(), split);

  const verifyPortraitPng = async (mirror, comparison = true) => {
    const save = dialog.getByRole('button', {
      name: comparison ? 'Enregistrer le maquillage' : 'Enregistrer l’image',
      exact: true,
    });
    if (comparison) await exportMenu.click();
    await save.evaluate((button, mirror) => {
      button.addEventListener(
        'click',
        () => {
          const c = document.querySelector('.camera-tryon-canvas'),
            expected = document.createElement('canvas');
          expected.width = c.width;
          expected.height = c.height;
          const ctx = expected.getContext('2d');
          if (mirror) ctx.setTransform(-1, 0, 0, 1, c.width, 0);
          ctx.drawImage(c, 0, 0);
          window.expectedPng = expected.toDataURL('image/png').split(',')[1];
        },
        { capture: true, once: true },
      );
    }, mirror);
    const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
    assert.equal(download.suggestedFilename(), 'makeup-lab-camera.png');
    if (comparison) {
      await dialog.getByRole('group', { name: 'Formats PNG' }).waitFor({ state: 'hidden' });
      assert.ok(await exportMenu.evaluate(button => button === document.activeElement));
    }
    assert.deepEqual(
      await readFile(await download.path()),
      Buffer.from(await page.evaluate(() => window.expectedPng), 'base64'),
    );
  };
  const verifyComparisonPng = async (key, mirror, pair = false) => {
    if (key === 'Milieu') await slider.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
    else await slider.press(key);
    await dialog.getByLabel('Effet miroir').setChecked(mirror);
    const save = pair ? savePair : saveComparison;
    await exportMenu.click();
    await save.evaluate((button, pair) => {
      button.addEventListener(
        'click',
        () => {
          const host = button.closest('dialog');
          const before = host.querySelector('.comparison-before canvas');
          const after = host.querySelector('.camera-tryon-canvas');
          const { width, height } = after;
          const pixels = canvas => canvas.getContext('2d').getImageData(0, 0, width, height).data;
          const bounds = after.getBoundingClientRect();
          const line = host.querySelector('.comparison-divider')?.getBoundingClientRect();
          const range = host.querySelector('.comparison-slider');
          const left = pair
            ? width
            : line
              ? Math.round(((line.x + line.width / 2 - bounds.x) * width) / bounds.width)
              : Math.round((range.valueAsNumber / 100) * width);
          window.comparisonAtClick = {
            width,
            height,
            left,
            before: pixels(before),
            after: pixels(after),
            raw: pixels(window.rawFrame),
          };
        },
        { capture: true, once: true },
      );
    }, pair);
    await save.focus();
    const [download] = await Promise.all([page.waitForEvent('download'), save.press('Enter')]);
    assert.equal(
      download.suggestedFilename(),
      pair ? 'makeup-lab-camera-avant-apres.png' : 'makeup-lab-camera-comparaison.png',
    );
    const png = await readFile(await download.path());
    const correct = await page.evaluate(
      async ({ mirror, pair, png }) => {
        const { width, height, left, before, after, raw } = window.comparisonAtClick;
        if (!before.every((value, i) => value === raw[i])) return false;
        const bitmap = await createImageBitmap(
          new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }),
        );
        const outputWidth = pair ? 2 * width : width;
        if (bitmap.width !== outputWidth || bitmap.height !== height) {
          bitmap.close();
          return false;
        }
        const decoded = new OffscreenCanvas(outputWidth, height);
        decoded.getContext('2d').drawImage(bitmap, 0, 0);
        bitmap.close();
        const output = decoded.getContext('2d').getImageData(0, 0, outputWidth, height).data;
        return output.every((value, i) => {
          const pixel = i >> 2;
          const x = pixel % outputWidth;
          const column = x % width;
          const sourceColumn = mirror ? width - 1 - column : column;
          const from = (Math.floor(pixel / outputWidth) * width + sourceColumn) * 4 + (i % 4);
          return value === (x < left ? before : after)[from];
        });
      },
      { mirror, pair, png: png.toString('base64') },
    );
    assert.equal(correct, true, 'Le PNG doit reproduire les deux vues dans la disposition et l’orientation choisies');
  };
  await dialog.getByLabel('Adapter à la lumière de la pièce').uncheck();
  const freeze = dialog.getByRole('button', { name: 'Figer l’image' });
  const frozenPixels = () => dialog.locator('.camera-tryon-canvas').evaluate(c => c.toDataURL());
  const bare = () => dialog.locator('.comparison-before canvas').evaluate(c => c.toDataURL());
  const intensityBounds = await intensity.boundingBox();
  assert.ok(intensityBounds.height >= 44);
  await intensity.press('Home');
  await page.waitForFunction(() => {
    const host = document.querySelector('.camera-tryon');
    return (
      host.querySelector('.camera-tryon-canvas').toDataURL() ===
      host.querySelector('.comparison-before canvas').toDataURL()
    );
  });
  assert.equal(await intensity.getAttribute('aria-valuetext'), '0 %');
  await intensity.click({ position: { x: intensityBounds.width / 2, y: intensityBounds.height / 2 } });
  assert.equal(await intensity.inputValue(), '50');
  assert.equal(await slider.inputValue(), split);
  await verifyPortraitPng(true);
  const frames = await dialog.getAttribute('data-frames');
  await verifyComparisonPng('Milieu', false);
  await verifyComparisonPng('Home', true, true);
  await page.waitForFunction(
    count => Number(document.querySelector('.camera-tryon')?.dataset.frames) > Number(count),
    frames,
  );
  assert.equal(
    await page.evaluate(() => document.querySelector('.camera-tryon-video').srcObject.getVideoTracks()[0].readyState),
    'live',
  );
  await slider.click({ position: { x: bounds.width / 4, y: bounds.height / 2 } });
  assert.equal(await slider.inputValue(), split);
  await freeze.evaluate(button => {
    window.cameraTrack = document.querySelector('.camera-tryon-video').srcObject.getVideoTracks()[0];
    button.addEventListener(
      'click',
      () => {
        window.frameBeforeFreeze = document.querySelector('.camera-tryon-canvas').toDataURL();
      },
      { capture: true, once: true },
    );
  });
  await freeze.click();
  const frozen = await frozenPixels();
  assert.equal(frozen, await page.evaluate(() => window.frameBeforeFreeze));
  assert.equal(await page.evaluate(() => window.cameraTrack.readyState), 'ended');
  assert.equal(await intensity.inputValue(), '50');
  await intensity.press('End');
  const full = await frozenPixels();
  assert.notEqual(frozen, full);
  await intensity.press('Home');
  assert.equal(await frozenPixels(), await bare());
  await intensity.click({ position: { x: intensityBounds.width / 2, y: intensityBounds.height / 2 } });
  assert.equal(await frozenPixels(), frozen);
  const midpoint = await dialog.evaluate(async (host, png) => {
    const raw = host.querySelector('.comparison-before canvas');
    const frame = host.querySelector('.camera-tryon-canvas');
    const bitmap = await createImageBitmap(await (await fetch(png)).blob());
    const full = new OffscreenCanvas(frame.width, frame.height);
    full.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close();
    const read = canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const before = read(raw),
      after = read(full),
      actual = read(frame);
    const expected = new Uint8ClampedArray(before.length);
    for (let i = 0; i < before.length; i++) expected[i] = (before[i] + after[i]) / 2;
    return actual.every((value, i) => value === expected[i]);
  }, full);
  assert.ok(midpoint, 'Le dosage à 50 % doit mélanger les deux images figées');
  assert.notEqual(frozen, await bare());
  await dialog.getByRole('button', { name: 'Avant', exact: true }).press('Enter');
  assert.equal(await slider.count(), 0);
  assert.equal(await exportMenu.count(), 0);
  assert.equal(await frozenPixels(), await bare());
  await verifyPortraitPng(true, false);
  await dialog.getByRole('button', { name: 'Voir le maquillage' }).press('Enter');
  assert.equal(await frozenPixels(), frozen);
  assert.equal(await intensity.inputValue(), '50');
  await compare.press('Enter');
  assert.ok(await slider.evaluate(input => input === document.activeElement));
  assert.equal(await slider.inputValue(), split);
  assert.equal(await frozenPixels(), frozen);
  assert.equal(await page.evaluate(() => window.cameraTrack.readyState), 'ended');
  await slider.press('ArrowRight');
  await slider.press('ArrowLeft');
  for (const mirror of [true, false]) {
    await dialog.getByLabel('Effet miroir').setChecked(mirror);
    assert.equal(await slider.inputValue(), split);
    const match = await dialog.evaluate((host, mirror) => {
      const raw = host.querySelector('.comparison-before canvas'),
        painted = host.querySelector('.camera-tryon-canvas'),
        ref = window.rawFrame;
      const bytes = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const a = bytes(raw),
        b = bytes(painted),
        r = bytes(ref);
      const box = raw.getBoundingClientRect(),
        main = painted.getBoundingClientRect();
      return (
        a.length === b.length &&
        a.length === r.length &&
        a.every((v, i) => v === r[i]) &&
        a.some((v, i) => v !== b[i]) &&
        Math.abs(box.width - main.width) < 1 &&
        Math.abs(box.height - main.height) < 1 &&
        Math.abs(box.left - main.left) < 1 &&
        [raw, painted].every(c => (getComputedStyle(c).transform !== 'none') === mirror)
      );
    }, mirror);
    assert.ok(match, 'Les deux vues doivent correspondre à la même trame dans la même orientation');
    await verifyPortraitPng(mirror);
  }
  assert.equal(await frozenPixels(), frozen);
  for (const [key, mirror, pair] of [
    ['Home', false],
    ['End', true],
    ['Milieu', true],
    ['Home', true, true],
    ['End', false, true],
  ]) {
    await verifyComparisonPng(key, mirror, pair);
  }
  await slider.press('Home');
  await slider.press('ArrowRight');
  const frozenSplit = await slider.inputValue();
  const resume = dialog.getByRole('button', { name: 'Reprendre le direct' });
  for (const before of [false, true]) {
    await resume.click();
    await compare.waitFor();
    if (before) await dialog.getByRole('button', { name: 'Avant', exact: true }).click();
    assert.equal(await slider.count(), 0);
    await page.evaluate(() => {
      window.cameraTrack = document.querySelector('.camera-tryon-video').srcObject.getVideoTracks()[0];
    });
    await freeze.click();
    await resume.waitFor();
    assert.equal(await page.evaluate(() => window.cameraTrack.readyState), 'ended');
    assert.ok(await resume.evaluate(button => button === document.activeElement));
    assert.equal(await slider.count(), 0);
    assert.equal(await intensity.inputValue(), '50');
    const original = await bare();
    assert.ok(
      original === (await page.evaluate(() => window.rawFrame.toDataURL())),
      'la trame figée correspond à la trame source',
    );
    const selected = await frozenPixels();
    assert.equal(selected === original, before);
    await compare.click();
    assert.equal(await slider.inputValue(), frozenSplit);
    assert.equal(await bare(), original);
    if (before) {
      assert.notEqual(await frozenPixels(), original);
      await verifyComparisonPng('Milieu', false, true);
    } else {
      assert.equal(await frozenPixels(), selected);
    }
  }
  const splitBeforeResuming = await slider.inputValue();
  await resume.click();
  assert.equal(await intensity.count(), 0);
  await dialog.getByRole('button', { name: 'Avant', exact: true }).click();
  assert.equal(await intensity.inputValue(), '50');
  assert.equal(await saveComparison.count(), 0);
  assert.equal(await savePair.count(), 0);
  assert.equal(await exportMenu.count(), 0);
  await slider.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.camera-tryon')?.dataset.changed === '0');
  await compare.click();
  assert.equal(await slider.inputValue(), splitBeforeResuming);
  await page.evaluate(() => {
    window.cameraTrack = document.querySelector('.camera-tryon-video').srcObject.getVideoTracks()[0];
  });
  await dialog.getByRole('button', { name: 'Arrêter la caméra' }).click();
  await slider.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.cameraTrack.readyState), 'ended');
  await activate.click();
  await dialog.getByRole('button', { name: 'Comparer', exact: true }).waitFor();
  assert.equal(await slider.count(), 0);
  if (process.env.EXPECT_COMPOSER === 'webgl2') {
    await compare.click();
    await intensity.press('Home');
    await page.waitForFunction(() => {
      const host = document.querySelector('.camera-tryon');
      return (
        host.querySelector('.camera-tryon-canvas')?.toDataURL() ===
        host.querySelector('.comparison-before canvas')?.toDataURL()
      );
    });
    await freeze.click();
    assert.ok((await frozenPixels()) === (await bare()), 'aucun changement de pixel au gel à 0 %');
    await intensity.press('End');
    assert.ok((await frozenPixels()) !== (await bare()), 'le maquillage complet reste disponible après le gel à 0 %');
    await resume.click();
    await compare.waitFor();
    await page.waitForFunction(() => document.querySelector('.camera-tryon')?.dataset.composer === 'webgl2');
    await page.evaluate(() => window.cameraGL.getExtension('WEBGL_lose_context').loseContext());
    await page.waitForFunction(() => {
      const host = document.querySelector('.camera-tryon');
      return host?.dataset.composer === 'cpu' && Number(host.dataset.changed) > 0;
    });
  }
  await page.evaluate(() => {
    window.cameraTrack = document.querySelector('.camera-tryon-video').srcObject.getVideoTracks()[0];
  });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.cameraTrack.readyState), 'ended');
  assert.deepEqual(errors, []);
  assert.deepEqual(externalWrites, []);
  console.log('Suivi et composition :', activeTracker, activeComposer);
  console.log(
    'Caméra synthétique · Dosage continu entre direct et image figée, douze PNG conformes, dont trois en direct. Capture depuis les trois vues et position du rideau à la reprise vérifiées.',
  );
} finally {
  await browser.close();
}
