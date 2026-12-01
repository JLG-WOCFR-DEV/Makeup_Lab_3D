// Interface réelle figée, profil Chrome vierge, aucune action Enregistrer.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = resolve(process.env.COLLECTIONS_OUTPUT ?? 'output/collections-webgpu-2026-11-05', 'ui');
await mkdir(out, { recursive: true });
const errors = [],
  checks = {};
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
let failure;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(`http://127.0.0.1:${process.env.COLLECTIONS_PORT ?? 5329}/ui/`);
  await page.waitForFunction(
    () =>
      document.querySelector('.collection-choice .microcopy')?.textContent?.includes('Pose libre') &&
      document.querySelector('.backend-status')?.textContent?.includes('WebGPU'),
    undefined,
    { timeout: 90000 },
  );
  checks.webgpuReady = true;
  const group = page.getByLabel('Parcourir en 3D'),
    use = page.locator('.collection-use');
  await group.selectOption('lipstick');
  await use.click();
  checks.lipstickSelected = /carmin/.test(await page.locator('.product.selected').innerText());
  await page.getByRole('button', { name: 'Tourner la collection', exact: true }).click();
  await page.getByRole('button', { name: 'Recentrer la collection', exact: true }).click();
  await page.getByRole('button', { name: 'Teintes suivantes', exact: true }).click();
  checks.pagination = (await page.locator('.collection-pages').innerText()).includes('2 / 2');
  await page.getByRole('button', { name: 'Teintes précédentes', exact: true }).click();
  await page.screenshot({ path: resolve(out, 'collections-webgpu.png') });
  await group.selectOption('mascara');
  await page.getByRole('button', { name: 'Ajouter à la trousse', exact: true }).click();
  await page.waitForFunction(() => /Mascara/.test(document.querySelector('.product.selected')?.textContent ?? ''));
  checks.mascaraSelected = true;
  for (const [id, name] of [
    ['powders', 'Poudre'],
    ['eyes', 'Fard'],
    ['complexion', 'Teint'],
  ]) {
    await group.selectOption(id);
    const before = await page.locator('.product').count();
    if ((await use.innerText()) !== 'Ajouter à la trousse')
      await page
        .getByRole('button', { name: /Teintes suivantes/ })
        .click()
        .catch(() => undefined);
    await page.getByRole('button', { name: 'Ajouter à la trousse', exact: true }).click();
    await page.waitForFunction(count => document.querySelectorAll('.product').length === count, before + 1);
    checks[`added${name}`] = true;
  }
  checks.moreThanThreeSkinProducts = (await page.locator('.product').count()) >= 6;
  await group.selectOption('lashes');
  await use.click();
  checks.lashesApplied = (await page.locator('.statusbar').innerText()).includes('Faux cils appliqués en haut');
  checks.noStroke = (await page.locator('.status-details').innerText()).includes('0 geste');
  checks.collectionCanvas = (await page.locator('.collection-canvas canvas').count()) === 1;
  await page.getByRole('button', { name: 'Les collections', exact: false }).click();
  checks.disposedOnClose = (await page.locator('.collection-canvas canvas').count()) === 0;
  await page.getByRole('button', { name: 'Les collections', exact: false }).click();
  await page.locator('.collection-canvas canvas').waitFor();
  checks.reopened = true;
  await page.screenshot({ path: resolve(out, 'lashes-webgpu.png') });
} catch (error) {
  failure = String(error);
} finally {
  await browser.close();
}
const result = {
  passed: !failure && !errors.length && Object.values(checks).every(Boolean),
  checks,
  errors,
  ...(failure ? { failure } : {}),
};
await writeFile(resolve(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
if (!result.passed) process.exitCode = 1;
