// Recette de la voie tactile native de Chromium sur le bundle de qualification. Profil jetable.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  headless: true,
  executablePath:
    homedir() +
    '/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-features=WebGPU'],
});
try {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(
    new URL('?example=clean-girl&step=makeup', process.argv[2] ?? process.env.PROOF_URL ?? 'http://127.0.0.1:5194/')
      .href,
  );
  const ready = () =>
    page.waitForFunction(() => window.__makeupLab?.canMutate() && window.__makeupLab.snapshot.canUndo, null, {
      timeout: 240000,
    });
  await ready();
  const ids = () => page.evaluate(() => window.__makeupLab.exportLook().strokes.map(stroke => stroke.id));
  const original = await ids();
  assert.ok(original.length > 2);
  // Relu avant chaque geste, à 28 px de tout bouton : Chrome attribue un contact de doigt au bouton le plus proche.
  const free = () =>
    page
      .locator('.stage canvas')
      .first()
      .evaluate(canvas => {
        const rect = canvas.getBoundingClientRect();
        for (const fy of [0.48, 0.35, 0.6, 0.25, 0.7])
          for (const fx of [0.4, 0.25, 0.55, 0.15, 0.65]) {
            const contacts = Array.from({ length: 3 }, (_, i) => ({
              id: i + 1,
              x: Math.round(rect.x + rect.width * fx) + i * 15,
              y: Math.round(rect.y + rect.height * fy),
            }));
            if (
              contacts.every(p =>
                [
                  [0, 0],
                  [-28, 0],
                  [28, 0],
                  [0, -28],
                  [0, 28],
                ].every(([dx, dy]) => document.elementFromPoint(p.x + dx, p.y + dy) === canvas),
              )
            )
              return contacts;
          }
        throw new Error('Aucune zone du canevas accessible aux trois contacts.');
      });
  const cdp = await context.newCDPSession(page);
  const dispatch = (type, touchPoints, timestamp) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp });
  async function gesture(count, move = false) {
    const contacts = (await free()).slice(0, count),
      start = Date.now() / 1000;
    await dispatch('touchStart', contacts, start);
    if (move)
      await dispatch(
        'touchMove',
        contacts.map(p => ({ ...p, x: p.x + 30 })),
        start + 0.04,
      );
    await dispatch('touchEnd', [], start + 0.1);
  }
  await gesture(2);
  await page.waitForFunction(() => window.__makeupLab.snapshot.canRedo, null, { timeout: 120000 });
  await ready();
  const undone = await ids();
  assert.ok(undone.length < original.length);
  assert.deepEqual(undone, original.slice(0, undone.length));
  await gesture(3);
  await page.waitForFunction(
    length => window.__makeupLab.canMutate() && window.__makeupLab.exportLook().strokes.length === length,
    original.length,
    { timeout: 120000 },
  );
  assert.deepEqual(await ids(), original);
  await gesture(2, true);
  await ready();
  assert.deepEqual(await ids(), original);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      initial: original.length,
      undone: undone.length,
      restored: original.length,
      orbitPreservesHistory: true,
    }),
  );
} finally {
  await browser.close();
}
