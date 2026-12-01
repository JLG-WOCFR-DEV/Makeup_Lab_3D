// Étagère dans l'interface réelle : profil Chrome vierge, aucune action Enregistrer.
// Depuis le parcours par étapes (14 novembre), l'étagère n'a plus de rail : elle s'ouvre par « Parcourir l'étagère 3D »
// depuis le panneau des produits et se referme par « Peindre », Échap ou le choix d'un produit ; le rail d'étapes reprend sa place.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve(process.env.SHELF_OUTPUT ?? 'output/shelf-ui'),
  url = process.env.SHELF_URL ?? 'http://127.0.0.1:5194/?step=makeup';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const measure = page =>
  page.evaluate(() => {
    const box = selector => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect && { w: Math.round(rect.width), h: Math.round(rect.height), x: Math.round(rect.x) };
    };
    const small = [...document.querySelectorAll('.step-rail .step-button, .shelf-cell, .shelf-panel button')]
      .filter(item => {
        const rect = item.getBoundingClientRect();
        return rect.width && (rect.width < 44 || rect.height < 44);
      })
      .map(item => item.getAttribute('aria-label') ?? item.textContent);
    return {
      stage: box('.stage'),
      panel: box('.shelf-panel'),
      rail: box('.step-rail'),
      overflow: document.documentElement.scrollWidth - innerWidth,
      small,
    };
  });
const report = { url, sizes: {} },
  errors = [];
const OPEN = 'Parcourir l’étagère 3D',
  shelfClosed = async page =>
    (await page.locator('.shelf-panel').count()) === 0 && (await page.locator('.step-rail').count()) === 1;
const openShelf = async page => {
  // Le nom porte aussi la teinte au pinceau (lot 6) : « Produits et pinceau · <teinte> ».
  await page.getByRole('button', { name: /^Produits et pinceau/ }).click();
  await page.getByRole('button', { name: OPEN, exact: true }).click();
};
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url);
  await page.waitForFunction(
    () =>
      document.querySelector('.backend-status')?.textContent?.includes('Web') &&
      document.querySelector('.product:not(:disabled)'),
    null,
    { timeout: 180000 },
  );
  const sizes = [
    [1440, 900],
    [1100, 760],
    [900, 700],
  ];
  if (!process.argv.includes('--desktop')) sizes.push([390, 844]);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    await page.waitForTimeout(2500);
    const size = (report.sizes[`${width}x${height}`] = {
      rail: await measure(page),
      graphicsRail: await page
        .locator('.graphics-status')
        .first()
        .getAttribute('aria-label')
        .catch(() => null),
    });
    await page.screenshot({ path: resolve(out, `${width}-rail.png`) });
    if (width <= 800) {
      size.listKept = (await page.locator('#product-collection').count()) === 1;
      size.noShelf =
        (await page.locator('.shelf-panel').count()) === 0 &&
        (await page.getByRole('button', { name: OPEN, exact: true }).count()) === 0;
      continue;
    }
    await openShelf(page);
    await page.locator('.shelf-cells.is-placed').waitFor({ timeout: 30000 });
    await page.waitForTimeout(800);
    size.railHidden = (await page.locator('.step-rail').count()) === 0;
    size.fpsOpen = await page.evaluate(async () => {
      const times = [];
      let last = performance.now();
      for (let i = 0; i < 90; i++) {
        await new Promise(r => requestAnimationFrame(r));
        const now = performance.now();
        times.push(now - last);
        last = now;
      }
      times.sort((a, b) => a - b);
      return Math.round(1000 / times[times.length >> 1]);
    });
    size.toolbarRows = await page.evaluate(
      () =>
        new Set(
          [...document.querySelectorAll('.view-angles button')].map(item =>
            Math.round(item.getBoundingClientRect().top),
          ),
        ).size,
    );
    size.open = await measure(page);
    size.inspectorViewerClosed = (await page.locator('#product-collection').count()) === 0;
    await page.screenshot({ path: resolve(out, `${width}-etagere.png`) });
    await page.getByRole('button', { name: 'Rouges à lèvres', exact: true }).click();
    await page.locator('.shelf-collection .collection-canvas canvas').waitFor();
    await page.waitForTimeout(800);
    size.category = await measure(page);
    await page.screenshot({ path: resolve(out, `${width}-rayon.png`) });
    if (width === 1440) {
      await page.getByRole('button', { name: 'Revenir à l’étagère', exact: true }).click();
      const sheet = [];
      for (const name of [
        'Teint',
        'Poudres & lumière',
        'Blush',
        'Fards & liners',
        'Sourcils',
        'Mascaras',
        'Faux cils',
        'Rouges à lèvres',
        'Gloss & baumes',
      ]) {
        await page.getByRole('button', { name, exact: true }).click();
        await page.locator('.shelf-collection .collection-canvas canvas').waitFor();
        await page.waitForTimeout(500);
        sheet.push((await page.locator('.shelf-collection .collection-canvas').screenshot()).toString('base64'));
        await page.getByRole('button', { name: 'Revenir à l’étagère', exact: true }).click();
      }
      const contact = await browser.newPage({ viewport: { width: 1500, height: 1120 } });
      await contact.setContent(
        `<body style="margin:0;background:#f6f6f4;display:grid;grid-template-columns:repeat(3,500px)">${sheet.map(image => `<img src="data:image/png;base64,${image}" style="width:500px;height:370px;object-fit:contain">`).join('')}</body>`,
      );
      await contact.screenshot({ path: resolve(out, 'rayons.png') });
      await contact.close();
      await page.getByRole('button', { name: 'Pinceaux', exact: true }).click();
      await page.locator('.shelf-brushes canvas').waitFor();
      await page.waitForTimeout(800);
      await page.screenshot({ path: resolve(out, '1440-pinceaux.png') });
      await page.getByRole('button', { name: 'Revenir à l’étagère', exact: true }).click();
      await page.getByRole('button', { name: 'La trousse', exact: true }).click();
      await page.locator('.shelf-collection .collection-canvas canvas').waitFor();
      await page.waitForTimeout(800);
      await page.screenshot({ path: resolve(out, '1440-trousse.png') });
      const products = await page.locator('.collection-swatches button').count();
      size.kitShown = products > 0;
      await page.locator('.collection-swatches button').nth(1).click();
      await page.locator('.canvas-kit-button').waitFor();
      size.closedOnChoice = await shelfClosed(page);
      size.afterChoice = await measure(page);
      await openShelf(page);
      await page.getByRole('button', { name: 'Blush', exact: true }).click();
      await page.locator('.shelf-collection').waitFor();
      await page.keyboard.press('Escape');
      const blush = page.locator('.shelf-cell').filter({ hasText: 'Blush' });
      await page.waitForFunction(
        () => document.activeElement?.matches('.shelf-cell') && document.activeElement.textContent === 'Blush',
      );
      await page.keyboard.press('Tab');
      size.nextCell = await page.evaluate(() => document.activeElement?.textContent === 'Fards & liners');
      await page.keyboard.press('Shift+Tab');
      size.previousCell = await blush.evaluate(button => button === document.activeElement);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.activeElement?.matches('.canvas-kit-button'));
      size.escape = await shelfClosed(page);
      await openShelf(page);
      await page.locator('.shelf-panel').waitFor();
      await page.keyboard.press('f');
      await page.waitForTimeout(200);
      size.focusHidesShelf = (await page.locator('.shelf-panel, .step-rail').count()) === 0;
      await page.keyboard.press('f');
      await page.waitForTimeout(200);
      await page.getByRole('button', { name: 'Peindre', exact: true }).click();
      size.paintCloses = await shelfClosed(page);
    } else await page.getByRole('button', { name: 'Peindre', exact: true }).click();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  await page.locator('.inspector-toggle').click();
  const group = page.getByLabel('Parcourir en 3D');
  await group.selectOption('lipstick');
  await page.getByRole('button', { name: 'Teintes suivantes', exact: true }).click();
  report.inspectorPage = await page.locator('.collection-pages').innerText();
  await group.selectOption('eyes');
  report.inspectorPageReset = (await page.locator('.collection-pages').innerText()).startsWith('1 /');
  report.strokes = await page.locator('.status-details').innerText();
  // Bilan : chaque contrôle booléen doit être vrai ; aucune cible de moins de 44 px ; aucune erreur de page.
  const checks = Object.entries(report.sizes).flatMap(([size, value]) =>
    Object.entries(value)
      .filter(([, v]) => typeof v === 'boolean')
      .map(([key, v]) => [`${size}.${key}`, v]),
  );
  const small = Object.entries(report.sizes).flatMap(([size, value]) =>
    Object.values(value)
      .flatMap(m => (typeof m === 'object' && Array.isArray(m?.small) ? m.small : []))
      .map(label => `${size}: ${label}`),
  );
  report.failed = [
    ...checks.filter(([, v]) => !v).map(([key]) => key),
    ...(report.inspectorPageReset ? [] : ['inspectorPageReset']),
  ];
  report.smallTargets = [...new Set(small)];
  const overflow = Object.values(report.sizes).some(size =>
    [size.rail, size.open, size.category].some(item => item?.overflow > 0),
  );
  if (overflow) report.failed.push('débordement horizontal');
  report.passed = !report.failed.length && !report.smallTargets.length;
} finally {
  report.errors = errors;
  if ('passed' in report) report.passed = report.passed && !errors.length;
  await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(
  JSON.stringify({ passed: report.passed, failed: report.failed, smallTargets: report.smallTargets, errors }, null, 1),
);
if (!report.passed) process.exitCode = 1;
