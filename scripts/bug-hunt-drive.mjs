// Recherche de bugs : sélection des teintes, attentes pendant la manipulation, erreurs de console. Profil vierge, sans Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve('output/bug-hunt');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const report = {};
const errors = [],
  consoleErrors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
  });
  await page.goto(process.env.PROOF_URL ?? 'http://127.0.0.1:5194/');
  const ready = () =>
    page.waitForFunction(() => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving, null, {
      timeout: 180000,
    });
  await ready();
  await page.waitForTimeout(3000);
  // Journal horodaté de tout ce qui s'affiche comme attente sur la scène ou sous le pointeur.
  await page.evaluate(() => {
    window.__waits = [];
    let last = '';
    const read = () =>
      [...document.querySelectorAll('.stage-message strong, .stage-progress, .zone-chip')]
        .map(node => node.textContent.trim())
        .filter(text => /Préparation|en cours/.test(text))
        .join(' | ');
    const tick = () => {
      const now = read();
      if (now !== last) {
        window.__waits.push({ t: Math.round(performance.now()), text: now });
        last = now;
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  const waits = async label => {
    const list = await page.evaluate(() => {
      const w = window.__waits;
      window.__waits = [];
      return w;
    });
    let blocked = 0,
      shown = 0;
    for (let i = 0; i < list.length; i++)
      if (list[i].text) {
        shown++;
        blocked += (list[i + 1]?.t ?? list[i].t) - list[i].t;
      }
    return { label, messages: [...new Set(list.map(e => e.text).filter(Boolean))], shown, blockedMs: blocked };
  };
  const go = async label => {
    await page.locator('.step-button', { hasText: label }).first().click();
    await page.waitForTimeout(800);
  };
  const box = await page.locator('.stage canvas').first().boundingBox();
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const drag = async (x0, y0, x1, y1, button = 'left') => {
    await page.mouse.move(x0, y0);
    await page.mouse.down({ button });
    for (let i = 1; i <= 50; i++) {
      await page.mouse.move(x0 + ((x1 - x0) * i) / 50, y0 + ((y1 - y0) * i) / 50);
      await page.waitForTimeout(16);
    }
    await page.mouse.up({ button });
    await page.waitForTimeout(600);
  };
  const lastProducts = n =>
    page.evaluate(n => {
      const l = window.__makeupLab.exportLook();
      return [
        ...new Set(
          l.strokes
            .slice(n)
            .map(s => l.products.find(p => p.id === l.layers.find(x => x.id === s.layerId).productId).label),
        ),
      ];
    }, n);
  const count = () => page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  const state = async () => ({
    left: await page
      .locator('.products-panel .product small')
      .allTextContents()
      .catch(() => []),
    leftSelected: await page
      .locator('.product.selected small')
      .first()
      .textContent()
      .catch(() => null),
    rightShown: await page
      .locator('.collection-product-name')
      .first()
      .textContent()
      .catch(() => null),
    rightButton: await page
      .locator('.collection-use')
      .first()
      .textContent()
      .catch(() => null),
  });
  report.timeline = [];

  await go('Teint');
  report.teint0 = await state();
  // 1. Première teinte : choisie et ajoutée.
  await page.locator('.collection-swatches button').nth(0).click();
  await page.waitForTimeout(200);
  await page
    .locator('.collection-use:not(:disabled)')
    .first()
    .click({ timeout: 1500 })
    .catch(() => {});
  await page.waitForTimeout(1500);
  await ready();
  report.teint1 = await state();
  await waits('ajout teinte 1');
  let n = await count();
  const t0 = Date.now();
  await drag(cx - 120, cy + 50, cx + 120, cy + 50);
  report.timeline.push({
    ...(await waits('1er glisser, zones neuves')),
    ms: Date.now() - t0,
    painted: await lastProducts(n),
  });
  n = await count();
  await drag(cx - 120, cy + 70, cx + 120, cy + 70);
  await ready();
  report.timeline.push({ ...(await waits('2e glisser, mêmes zones')), painted: await lastProducts(n) });
  // 2. Autre teinte, cliquée seulement dans les pastilles de droite.
  await page.locator('.collection-swatches button').nth(4).click();
  await page.waitForTimeout(400);
  report.teint2 = await state();
  n = await count();
  await drag(cx - 120, cy + 90, cx + 120, cy + 90);
  await ready();
  report.afterSwatchOnly = { painted: await lastProducts(n) };
  // 3. Puis validée par le bouton.
  await page
    .locator('.collection-use:not(:disabled)')
    .first()
    .click({ timeout: 1500 })
    .catch(() => {});
  await page.waitForTimeout(1500);
  await ready();
  report.teint3 = await state();
  await waits('ajout teinte 2');
  n = await count();
  await drag(cx - 120, cy + 110, cx + 120, cy + 110);
  await ready();
  report.timeline.push({ ...(await waits('glisser avec la 2e teinte')), painted: await lastProducts(n) });
  await page.mouse.move(box.x + 30, box.y + 300);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/1-teint.png` });
  // 4. Rotation au clic droit, puis nouveau geste : l'attente revient-elle ?
  await drag(cx - 40, cy - 40, cx + 60, cy - 30, 'right');
  await ready();
  report.timeline.push(await waits('rotation clic droit'));
  n = await count();
  await drag(cx - 100, cy + 40, cx + 100, cy + 40);
  await ready();
  report.timeline.push({ ...(await waits('glisser après rotation')), painted: await lastProducts(n) });
  // 5. Étape Sculpter : blush, puis autre blush.
  await go('Sculpter');
  report.sculpter0 = await state();
  await waits('changement d étape');
  n = await count();
  await drag(cx - 130, cy + 40, cx - 60, cy + 20);
  await ready();
  report.timeline.push({ ...(await waits('blush de la trousse')), painted: await lastProducts(n) });
  await page
    .locator('#product-collection')
    .selectOption({
      label: await page.locator('#product-collection option').filter({ hasText: 'Blush' }).first().textContent(),
    })
    .catch(() => {});
  await page.waitForTimeout(600);
  await page.locator('.collection-swatches button').nth(2).click();
  await page.waitForTimeout(300);
  report.sculpter1 = await state();
  n = await count();
  await drag(cx + 60, cy + 20, cx + 130, cy + 40);
  await ready();
  report.afterBlushSwatchOnly = { painted: await lastProducts(n) };
  // 6. Yeux : un fard, attentes à chaque nouvelle zone.
  await go('Yeux');
  await page.locator('.collection-swatches button').nth(0).click();
  await page.waitForTimeout(200);
  await page
    .locator('.collection-use:not(:disabled)')
    .first()
    .click({ timeout: 1500 })
    .catch(() => {});
  await page.waitForTimeout(1500);
  await ready();
  await waits('ajout fard');
  n = await count();
  await drag(cx - 95, cy - 40, cx - 40, cy - 42);
  await drag(cx + 40, cy - 42, cx + 95, cy - 40);
  await ready();
  report.timeline.push({ ...(await waits('fard, deux paupières')), painted: await lastProducts(n) });
  report.final = await page.evaluate(() => {
    const l = window.__makeupLab.exportLook(),
      s = window.__makeupLab.diagnostics();
    return {
      schema: l.schemaVersion,
      strokes: l.strokes.length,
      layers: l.layers.length,
      products: l.products.length,
      fps: Math.round(s.fps),
      p95: Math.round(s.p95FrameMs),
    };
  });
  await page.mouse.move(box.x + 30, box.y + 300);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/2-fin.png` });
} finally {
  report.errors = errors;
  report.consoleErrors = [...new Set(consoleErrors)].slice(0, 12);
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
