// Maquette de l'étagère dans l'interface réelle : profil Chrome vierge, aucune action Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const out = resolve(process.env.SHELF_OUTPUT ?? 'output/shelf-ui'), url = process.env.SHELF_URL ?? 'http://127.0.0.1:5194/?step=makeup';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true,
  executablePath: process.env.CHROME_EXECUTABLE ?? `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'] });
const measure = page => page.evaluate(() => {
  const box = selector => { const rect = document.querySelector(selector)?.getBoundingClientRect(); return rect && { w: Math.round(rect.width), h: Math.round(rect.height), x: Math.round(rect.x) }; };
  const small = [...document.querySelectorAll('.shelf-rail button, .shelf-cell, .shelf-panel button')].filter(item => { const rect = item.getBoundingClientRect(); return rect.width && (rect.width < 44 || rect.height < 44); }).map(item => item.getAttribute('aria-label') ?? item.textContent);
  return { stage: box('.stage'), panel: box('.shelf-panel'), rail: box('.shelf-rail'), overflow: document.documentElement.scrollWidth - innerWidth, small };
});
const report = { url, sizes: {} }, errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('.backend-status')?.textContent?.includes('Web') && document.querySelector('.product:not(:disabled)'), null, { timeout: 180000 });
  for (const [width, height] of [[1440, 900], [1100, 760], [900, 700], [390, 844]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(500);
    await page.waitForTimeout(2500);
    const size = report.sizes[`${width}x${height}`] = { rail: await measure(page), fpsRail: await page.locator('.fps').innerText() };
    await page.screenshot({ path: resolve(out, `${width}-rail.png`) });
    if (width <= 800) { size.listKept = await page.locator('#product-collection').count() === 1; size.noShelf = await page.locator('.shelf-rail, .shelf-panel').count() === 0; continue; }
    await page.getByRole('button', { name: 'Ouvrir l’étagère', exact: true }).click();
    await page.locator('.shelf-cells.is-placed').waitFor({ timeout: 30000 }); await page.waitForTimeout(800);
    size.fpsOpen = []; for (let i = 0; i < 6; i++) { await page.waitForTimeout(1500); size.fpsOpen.push(await page.locator('.fps').innerText()); }
    size.toolbarRows = await page.evaluate(() => new Set([...document.querySelectorAll('.view-angles button')].map(item => Math.round(item.getBoundingClientRect().top))).size);
    size.open = await measure(page); size.inspectorViewerClosed = await page.locator('#product-collection').count() === 0;
    await page.screenshot({ path: resolve(out, `${width}-etagere.png`) });
    await page.getByRole('button', { name: 'Rouges à lèvres', exact: true }).click();
    await page.locator('.shelf-collection .collection-canvas canvas').waitFor(); await page.waitForTimeout(800);
    size.category = await measure(page); await page.screenshot({ path: resolve(out, `${width}-rayon.png`) });
    if (width === 1440) {
      await page.getByRole('button', { name: 'Revenir à l’étagère', exact: true }).click();
      const sheet = [];
      for (const name of ['Teint', 'Poudres & lumière', 'Blush', 'Fards & liners', 'Sourcils', 'Mascaras', 'Faux cils', 'Rouges à lèvres', 'Gloss & baumes']) {
        await page.getByRole('button', { name, exact: true }).click();
        await page.locator('.shelf-collection .collection-canvas canvas').waitFor(); await page.waitForTimeout(500);
        sheet.push((await page.locator('.shelf-collection .collection-canvas').screenshot()).toString('base64'));
        await page.getByRole('button', { name: 'Revenir à l’étagère', exact: true }).click();
      }
      const contact = await browser.newPage({ viewport: { width: 1500, height: 1120 } });
      await contact.setContent(`<body style="margin:0;background:#f6f6f4;display:grid;grid-template-columns:repeat(3,500px)">${sheet.map(image => `<img src="data:image/png;base64,${image}" style="width:500px;height:370px;object-fit:contain">`).join('')}</body>`);
      await contact.screenshot({ path: resolve(out, 'rayons.png') }); await contact.close();
      await page.getByRole('button', { name: 'Pinceaux', exact: true }).click();
      await page.locator('.shelf-brushes canvas').waitFor(); await page.waitForTimeout(800);
      await page.screenshot({ path: resolve(out, '1440-pinceaux.png') });
      await page.getByRole('button', { name: 'Revenir à l’étagère', exact: true }).click();
      await page.getByRole('button', { name: 'La trousse', exact: true }).click();
      await page.locator('.shelf-collection .collection-canvas canvas').waitFor(); await page.waitForTimeout(800);
      await page.screenshot({ path: resolve(out, '1440-trousse.png') });
      const products = await page.locator('.collection-swatches button').count();
      size.kitShown = products > 0;
      await page.locator('.collection-swatches button').nth(1).click();
      await page.locator('.collection-use').click();
      size.closedOnChoice = await page.locator('.shelf-panel').count() === 0 && await page.locator('.shelf-rail').count() === 1;
      size.afterChoice = await measure(page);
      await page.getByRole('button', { name: 'Blush', exact: true }).click();
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
      size.escape = await page.locator('.shelf-rail').count() === 1;
      await page.getByRole('button', { name: 'Ouvrir l’étagère', exact: true }).click();
      await page.keyboard.press('f'); await page.waitForTimeout(200);
      size.focusHidesShelf = await page.locator('.shelf-panel, .shelf-rail').count() === 0;
      await page.keyboard.press('f');
      await page.getByRole('button', { name: 'Peindre', exact: true }).click();
    } else await page.getByRole('button', { name: 'Peindre', exact: true }).click();
  }
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(300);
  const group = page.getByLabel('Parcourir en 3D');
  await group.selectOption('lipstick');
  await page.getByRole('button', { name: 'Teintes suivantes', exact: true }).click();
  report.inspectorPage = await page.locator('.collection-pages').innerText();
  await group.selectOption('eyes');
  report.inspectorPageReset = (await page.locator('.collection-pages').innerText()).startsWith('1 /');
  report.strokes = await page.locator('.status-details').innerText();
} finally {
  report.errors = errors;
  await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
