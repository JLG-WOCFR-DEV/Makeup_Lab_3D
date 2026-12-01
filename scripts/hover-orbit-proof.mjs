// Survol et rotation (piste 1 du 8 novembre) : compte les lancers de rayon du studio réel pendant une rotation au clic
// droit, un cran de molette et des gestes de peinture. Profil Chrome vierge, sans Enregistrer ni IndexedDB de l'utilisateur.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve(process.env.PERF_OUTPUT ?? 'output/perf-studio'),
  url = process.env.PERF_URL ?? 'http://127.0.0.1:5194/?step=makeup';
const [width, height] = (process.argv[2] ?? '1440x900').split('x').map(Number);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = { viewport: `${width}x${height}`, checks: {} },
  failures = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok, ...detail };
  if (!ok) failures.push(name);
};
try {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('.product:not(:disabled)') && window.__makeupLab, null, {
    timeout: 180000,
  });
  await page.waitForTimeout(2500);
  // Compteur sur la méthode privée `hit` : chaque appel est un lancer de rayon sur la tête complète.
  await page.evaluate(() => {
    const s = window.__makeupLab,
      hit = s.hit.bind(s);
    window.__hits = 0;
    window.__moves = 0;
    s.hit = (x, y) => {
      window.__hits++;
      return hit(x, y);
    };
    s.renderer.domElement.addEventListener('pointermove', () => {
      window.__moves++;
    });
    window.__cursor = () => {
      const m = s.cursor.matrix.elements;
      return { visible: s.cursor.visible, x: m[12], y: m[13], z: m[14] };
    };
    // Point attendu : lancer de rayon frais au même endroit, sans passer par le compteur.
    window.__expected = (x, y) => {
      const h = hit(x, y);
      return h ? { x: h.point.x, y: h.point.y, z: h.point.z } : null;
    };
  });
  const reset = () =>
    page.evaluate(() => {
      window.__hits = 0;
      window.__moves = 0;
    });
  const counts = () => page.evaluate(() => ({ hits: window.__hits, moves: window.__moves }));
  const frames = n =>
    page.evaluate(
      n =>
        new Promise(r => {
          let k = 0;
          const f = () => (++k >= n ? r() : requestAnimationFrame(f));
          requestAnimationFrame(f);
        }),
      n,
    );
  const near = (cursor, expected) =>
    !!expected &&
    cursor.visible &&
    Math.hypot(cursor.x - expected.x, cursor.y - expected.y, cursor.z - expected.z) < 0.35;
  const stage = await page.locator('.stage').boundingBox(),
    cx = stage.x + stage.width / 2,
    cy = stage.y + stage.height / 2;
  await page.getByRole('button', { name: /^Face$/ }).click();
  await page.waitForTimeout(800);

  // 1. Survol simple : chaque vrai événement est traité, au plus un lancer de rayon par image.
  await page.mouse.move(cx - 40, cy + 40);
  await frames(3);
  await reset();
  const t0 = Date.now();
  let renderedFrames = 0;
  const framer = page.evaluate(
    () =>
      new Promise(r => {
        let n = 0;
        const t = performance.now();
        const f = () => {
          n++;
          if (performance.now() - t < 1200) requestAnimationFrame(f);
          else r(n);
        };
        requestAnimationFrame(f);
      }),
  );
  for (let i = 0; i < 60; i++) await page.mouse.move(cx - 40 - i, cy + 40 - i * 0.5);
  renderedFrames = await framer;
  await frames(2);
  const hover = await counts();
  check('survol', hover.hits <= Math.max(hover.moves, renderedFrames + 2) && hover.hits > 0, {
    ...hover,
    frames: renderedFrames,
    ms: Date.now() - t0,
  });

  // 2. Rotation au clic droit : aucun lancer de rayon pendant le glisser, un seul à la frame suivant le relâchement.
  await page.mouse.move(cx, cy);
  await frames(3);
  await reset();
  await page.mouse.down({ button: 'right' });
  const before = await page.evaluate(() => window.__cursor());
  for (let i = 0; i < 90; i++) await page.mouse.move(cx + Math.sin(i / 9) * 160, cy + Math.cos(i / 13) * 40);
  const during = { ...(await counts()), cursor: await page.evaluate(() => window.__cursor()) };
  const last = { x: cx + Math.sin(89 / 9) * 160, y: cy + Math.cos(89 / 13) * 40 };
  await page.mouse.up({ button: 'right' });
  await frames(3);
  const after = await counts(),
    cursor = await page.evaluate(() => window.__cursor()),
    expected = await page.evaluate(({ x, y }) => window.__expected(x, y), last);
  check('rotation sans lancer de rayon', during.hits === 0 && !during.cursor.visible && during.moves >= 90, {
    during,
    cursorBefore: before.visible,
  });
  check('curseur replacé après rotation', after.hits === 1 && (expected ? near(cursor, expected) : !cursor.visible), {
    hits: after.hits,
    cursor,
    expected,
  });

  // 3. Cran de molette sous un pointeur immobile : le contour suit la nouvelle vue à la frame suivante.
  await page.mouse.move(cx - 30, cy + 30);
  await frames(3);
  await reset();
  await page.mouse.wheel(0, -120);
  await frames(3);
  const wheel = await counts(),
    wheelCursor = await page.evaluate(() => window.__cursor()),
    wheelExpected = await page.evaluate(({ x, y }) => window.__expected(x, y), { x: cx - 30, y: cy + 30 });
  check('curseur replacé après molette', wheel.hits === 1 && near(wheelCursor, wheelExpected), {
    ...wheel,
    cursor: wheelCursor,
    expected: wheelExpected,
  });

  // 4. Peinture : chaque échantillon du geste reçoit son lancer de rayon et son dépôt. Un geste se découpe en plusieurs
  // strokes (calque réservé au premier contact, changement de région) : on compare le total des échantillons entre variantes.
  const gestures = [];
  for (let s = 0; s < 3; s++) {
    await page.mouse.move(cx - 30, cy + 40 + s * 30);
    await frames(2);
    await reset();
    const start = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
    await page.mouse.down();
    for (let i = 0; i < 45; i++) await page.mouse.move(cx - 30 - i * 3.2, cy + 40 + s * 30 - i * 1.2);
    await page.mouse.up();
    await frames(2);
    await page
      .waitForFunction(() => window.__makeupLab.snapshot?.interactive !== false, null, { timeout: 60000 })
      .catch(() => {});
    const c = await counts(),
      added = await page.evaluate(
        start =>
          window.__makeupLab
            .exportLook()
            .strokes.slice(start)
            .map(k => k.samples.length),
        start,
      );
    gestures.push({ ...c, strokes: added.length, samples: added.reduce((a, b) => a + b, 0) });
  }
  report.samples = gestures.map(g => g.samples);
  // pointerdown lance son propre rayon ; chaque pointermove du geste en lance exactement un.
  check(
    'peinture échantillon par échantillon',
    gestures.every(g => g.hits === g.moves + 1),
    { gestures },
  );
  check('aucune erreur de page', errors.length === 0, { errors });
} finally {
  report.failures = failures;
  await writeFile(resolve(out, `hover-orbit-${width}x${height}.json`), JSON.stringify(report, null, 1));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
process.exit(failures.length ? 1 : 0);
