// OP-09 · Contrôles de géométrie et gestes CDP du lot 40, cibles du lot 6. Contexte jetable, aucune capture.
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://localhost:5194/';
const profile = process.env.PROFILE ?? 'mobile',
  mobile = profile === 'mobile';
const paint = process.env.PAINT === 'cpu' ? '&paint=cpu' : '';
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});

const context = await browser.newContext({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  ...(mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
  reducedMotion: 'reduce',
  acceptDownloads: true,
});

const page = await context.newPage(),
  errors = [];
page.on('pageerror', error => errors.push(String(error)));
// Le plein écran à îlots est la mise en page par défaut ; l'accueil est fermé pour aller droit au studio.
await page.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
await page.goto(`${url}?step=sculpt&layout=immersive${paint}`);
await page.waitForFunction(
  () => {
    const lab = window.__makeupLab;
    return lab?.snapshot?.error || (lab?.snapshot?.interactive && !lab.snapshot.completingStartup);
  },
  null,
  { timeout: 300_000 },
);
assert.equal(await page.evaluate(() => window.__makeupLab.snapshot.error), null);

page.setDefaultTimeout(7500);
const tap = async sel => page.locator(sel).first().tap();
const strokes = () => page.evaluate(() => window.__makeupLab.strokeCount);
const sleep = ms => page.waitForTimeout(ms);
const checkBar = async () => {
  const bar = await page.evaluate(() => {
    const capsule = document.querySelector('.tool-capsule');
    return [...capsule.querySelectorAll('button,[role=slider]')]
      .filter(el => el.offsetWidth)
      .map(el => {
        const { left, top, width, height, right, bottom } = el.getBoundingClientRect();
        return [
          el.className,
          Math.round(left),
          width,
          height,
          left >= 0 &&
            right <= innerWidth &&
            bottom <= innerHeight &&
            top >= 0 &&
            el.contains(document.elementFromPoint(left + width / 2, top + height / 2)),
        ];
      });
  });
  const bad = bar.filter(([, , w, h, visible]) => w < 44 || h < 44 || !visible);
  console.log('capsule', page.viewportSize(), bar.length, 'défauts', JSON.stringify(bad));
  assert.ok(bar.length >= 5);
  assert.deepEqual(bad, []);
  return bar;
};
try {
  if (!mobile) {
    await checkBar();
    assert.equal(await page.locator('.quick-brush,.touch-loupe').count(), 0);
  } else {
    const closeSheet = async () => {
      if (await page.locator('.mobile-panel-heading:visible').count())
        await tap('.mobile-panel-heading button[aria-label*="Fermer"]');
    };
    await closeSheet();
    await checkBar();
    const menu = '.more-toggle';
    await tap(menu);
    await tap('.mobile-more-group-trigger:has-text("Réglages")');
    const option = name => page.locator('.mobile-more-item:has-text("' + name + '")');
    for (const [i, name] of ['Accès direct', 'Main gauche', 'Loupe au doigt'].entries()) {
      const control = option(name);
      assert.equal(await control.getAttribute('aria-pressed'), 'false');
      await control.tap();
      assert.equal(await control.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('.tool-capsule[data-left]').count(), Number(i >= 1));
      assert.equal(await page.locator('.touch-loupe').count(), Number(i >= 2));
      assert.equal(await page.locator('.quick-brush').count(), 1);
    }
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('more-toggle')), true);
    const bar = await checkBar();
    assert.ok(bar.find(e => e[0] === 'quick-brush')[1] < bar[0][1]);
    await tap('.quick-brush');
    await tap('.brush-list button:has-text("Poudre")');
    await tap('.brush-dialog-footer button');
    await page.waitForFunction(() => document.activeElement?.classList.contains('quick-brush'));
    console.log('outil', await page.evaluate(() => window.__makeupLab.options.tool));
    assert.equal(await page.evaluate(() => window.__makeupLab.options.tool), 'deposit');
    await tap('.capsule-product');
    await tap('.sheet-grabber');
    const state = () => page.locator('.app-shell').getAttribute('data-sheet');
    const detent = await state();
    assert.notEqual(detent, 'half');
    const panel = page.locator('#studio-inspector');
    await panel.evaluate(el => {
      el.scrollTop = 100;
    });
    await sleep(120);
    const scrolled = await panel.evaluate(el => el.scrollTop);
    await closeSheet();
    await tap('.capsule-product');
    assert.equal(await state(), detent);
    console.log('défilement', scrolled, await panel.evaluate(el => el.scrollTop));
    assert.ok(scrolled > 0);
    assert.equal(await panel.evaluate(el => el.scrollTop), scrolled);
    await closeSheet();
    await sleep(900);
    const cdp = await context.newCDPSession(page);
    const touch = (type, points = []) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })),
      });
    const x = 156,
      y = 464;
    const start = await strokes();
    await touch('touchStart', [[x, y]]);
    await touch('touchMove', [[x - 15, y + 4]]);
    await page.waitForFunction(() => document.querySelector('.touch-loupe')?.hidden === false);
    const lens = await page.evaluate(() => {
      const target = document.querySelector('.touch-loupe'),
        ctx = target.getContext('2d');
      const pixels = ctx.getImageData(35, 35, 48, 48).data;
      return {
        colors: new Set(new Uint32Array(pixels.buffer)).size,
        alpha: pixels[3],
        top: target.getBoundingClientRect().top,
      };
    });
    await touch('touchEnd');
    await sleep(550);
    console.log('loupe', lens, 'dépôt', (await strokes()) - start);
    assert.ok(lens.colors > 1 && lens.alpha > 0 && lens.top < y - 104);
    assert.ok((await strokes()) > start);
    const before = await strokes();
    await tap(menu);
    await tap('.mobile-more-item:has-text("Pipette")');
    await page.touchscreen.tap(x - 12, y + 4);
    await page.waitForSelector('.mobile-pipette[open]', { state: 'hidden' });
    await sleep(400);
    assert.equal(await strokes(), before);
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('more-toggle')), true);

    for (let i = 0; i < 10; i++) {
      await touch('touchStart', [[x, y]]);
      await sleep(20 + i * 10);
      await touch('touchStart', [
        [x, y],
        [x + 65, y],
      ]);
      await touch('touchMove', [
        [x + 12, y],
        [x + 77, y],
      ]);
      if (i % 3 === 0) await touch('touchCancel');
      else {
        await touch('touchEnd', [[x, y]]);
        await touch('touchEnd');
      }
    }
    await sleep(500);
    console.log('gestes parasites', (await strokes()) - before);
    assert.equal(await strokes(), before);
    assert.equal(await page.locator('.touch-loupe').isVisible(), false);
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await sleep(450);
      await checkBar();
      await tap(menu);
      await tap('.mobile-more-group-trigger:has-text("Réglages")');
      for (const name of ['Accès direct', 'Main gauche', 'Loupe au doigt']) {
        const control = option(name);
        await control.scrollIntoViewIfNeeded();
        const rect = await control.boundingBox();
        assert.ok(rect && rect.width >= 44 && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= width);
        await control.tap({ trial: true });
      }
      await page.keyboard.press('Escape');
    }
    await tap(menu);
    await tap('.mobile-more-group-trigger:has-text("Réglages")');
    await tap('.mobile-more-item:has-text("Interface opaque")');
    await page.waitForSelector('.solid-ui');
    await page.evaluate(() => (document.documentElement.style.fontSize = '125%'));
    await checkBar();
    await tap('.capsule-product');
    await tap('.collection-swatches button[aria-pressed=false]:visible');
    await page.waitForSelector('.shade-shortcut-list button');
    await closeSheet();
    await tap('.capsule-product');
    const recent = page.locator('.shade-shortcut-list button').first();
    const label = await recent.textContent();
    await tap('.collection-swatches button[aria-pressed=false]:visible');
    const previous = page.locator('.shade-shortcut-list button').filter({ hasText: label });
    await page.waitForFunction(
      name =>
        [...document.querySelectorAll('.shade-shortcut-list button')].some(
          b => b.textContent === name && b.getAttribute('aria-pressed') === 'false',
        ),
      label,
    );
    await closeSheet();
    await tap('.capsule-product');
    await previous.tap();
    await page.waitForFunction(
      name => document.querySelector('.shade-shortcut-list button[aria-pressed=true]')?.textContent === name,
      label,
    );
    await closeSheet();
    console.log('récente reprise');
    await tap(menu);
    await tap('.mobile-more-item:has-text("Essayer une variante")');
    await tap('.variant-bar button:has-text("Comparer")');
    await page.waitForSelector('.comparison-dialog[open] .comparison-viewport', { timeout: 30000 });
    console.log('comparaison ouverte');
  }
  assert.deepEqual(errors, []);
  console.log('OP-09 OK', profile, paint || 'gpu');
} finally {
  await browser.close();
}
