// Parcours clavier et tactile, dans un profil isolé de l’étude courante.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const { chromium, webkit, devices } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const profile = process.argv[2] ?? 'android';
const ios = profile === 'iphone',
  mobile = profile !== 'desktop';
const caches = homedir() + '/Library/Caches/ms-playwright/';
const browser = ios
  ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH ?? caches + 'webkit-2370/pw_run.sh' })
  : await chromium.launch({
      executablePath:
        process.env.CHROME_PATH ??
        caches +
          'chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
    });
let page;
try {
  const context = await browser.newContext({
    ...(mobile ? devices[ios ? 'iPhone 13' : 'Pixel 7'] : { viewport: { width: 1440, height: 900 } }),
    reducedMotion: 'reduce',
  });
  await context.addInitScript(() => localStorage.setItem('makeup-lab.kit.v1', JSON.stringify(['rouge-nude'])));
  page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(45000);
  await page.goto(new URL('?step=lips', process.env.PROOF_URL ?? 'http://127.0.0.1:5194').href, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  const focused = locator => locator.evaluate(el => el.matches(':focus'));
  const shell = page.locator('.app-shell');
  const nav = page.locator(mobile ? '.mobile-nav' : '.step-rail');
  const opener = nav.getByRole('button', { name: mobile ? 'Maquillage' : 'Lèvres', exact: true });
  if (mobile) {
    await opener.tap();
    assert.ok(await focused(page.locator('.mobile-panel-heading')));
  } else {
    await opener.focus();
    await page.keyboard.press('Home');
    assert.ok(await focused(nav.getByRole('button').first()));
    await page.keyboard.press('ArrowDown');
    assert.ok(await focused(nav.getByRole('button').nth(1)));
    assert.equal(await opener.getAttribute('aria-current'), 'step');
  }
  const palette = page.getByRole('toolbar', { name: /^Teintes/ });
  const colors = palette.locator('button');
  await colors.first().waitFor();
  const firstPageCount = await colors.count();
  const warming = (await colors.last().getAttribute('aria-disabled')) === 'true';
  if (warming) {
    const beforeWarmup = await palette.locator('[aria-pressed=true]').textContent();
    await colors.last().focus();
    await page.keyboard.press('Enter');
    if ((await colors.last().getAttribute('aria-disabled')) === 'true') {
      assert.equal(await palette.locator('[aria-pressed=true]').textContent(), beforeWarmup);
    }
  }
  await page.waitForFunction(() => document.querySelector('.compare-button')?.disabled === false, null, {
    timeout: 240000,
  });
  assert.ok(firstPageCount >= 3);
  const selected = () => palette.locator('[aria-pressed=true]').textContent();
  const initial = await selected();
  const storeSize = () => page.locator('.products-panel .product').count();
  const initialSize = await storeSize();
  await colors.first().focus();
  await page.keyboard.press('ArrowRight');
  assert.ok(await focused(colors.nth(1)));
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  assert.ok(await focused(colors.nth(2)));
  await page.keyboard.press('ArrowUp');
  assert.ok(await focused(colors.first()));
  await page.keyboard.press('End');
  assert.ok(await focused(colors.last()));
  assert.equal(await selected(), initial);
  assert.equal(await storeSize(), initialSize);
  assert.equal(await palette.locator('[tabindex="0"]').count(), 1);
  const waitForSwatch = () =>
    page.waitForFunction(
      () => {
        const swatch = document.querySelector('.collection-swatches button:focus');
        return swatch && !swatch.disabled && swatch.getAttribute('aria-disabled') !== 'true';
      },
      null,
      { timeout: 180000 },
    );
  await waitForSwatch();
  await page.keyboard.press('Enter');
  if (process.env.PROOF_TRACE)
    console.log(
      await page.evaluate(() => ({
        action: document.querySelector('.collection-use')?.textContent,
        notice: document.querySelector('.statusbar > p')?.textContent,
        selected: document.querySelector('.collection-swatches [aria-pressed=true]')?.textContent,
        active: document.querySelector('.products-panel [aria-pressed=true]')?.textContent,
        progress: document.querySelector('.stage-message,.stage-progress')?.textContent,
        backend: document.querySelector('.backend-status')?.textContent,
      })),
    );
  assert.equal(await selected(), await colors.last().textContent());
  const brushReady = () =>
    page.waitForFunction(
      () =>
        document.querySelector('.collection-use')?.textContent === 'Sélectionné' &&
        document.querySelector('.compare-button')?.disabled === false,
      null,
      { timeout: 90000 },
    );
  await brushReady();
  await colors.first().focus();
  await waitForSwatch();
  await page.keyboard.press('Space');
  assert.equal(await selected(), await colors.first().textContent());
  await brushReady();
  const next = page.getByRole('button', { name: 'Teintes suivantes' });
  if (await next.count()) {
    const picked = await storeSize();
    const name = await colors.first().textContent();
    await next.click();
    assert.ok(await focused(colors.first()));
    assert.notEqual(await colors.first().textContent(), name);
    assert.equal(await storeSize(), picked);
    await page.getByRole('button', { name: 'Teintes précédentes' }).click();
    assert.ok(await focused(colors.first()));
    assert.equal(await colors.first().textContent(), name);
  }
  if (process.env.PROOF_SHOTS) await page.screenshot({ path: join(process.env.PROOF_SHOTS, profile + '.png') });
  if (mobile) {
    await colors.nth(1).tap();
    await brushReady();
    assert.equal(await selected(), await colors.nth(1).textContent());
    const size = await colors.nth(1).boundingBox();
    assert.ok(size.height >= 44 && size.width >= 44);
    const close = page.getByRole('button', { name: 'Fermer les réglages' });
    await page.getByRole('button', { name: 'Outils', exact: true }).tap();
    assert.equal(await opener.getAttribute('aria-controls'), 'studio-tools');
    await close.tap();
    await opener.evaluate(el => new Promise(resolve => requestAnimationFrame(resolve)));
    assert.ok(await focused(opener));
    const quick = page.locator('.mobile-brushbar button').last();
    await quick.tap();
    assert.equal(await shell.getAttribute('data-mobile-panel'), 'tools');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement?.closest('.mobile-brushbar'));
    const layers = nav.getByRole('button', { name: 'Calques', exact: true });
    await opener.focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await focused(layers));
    assert.equal(await shell.getAttribute('data-mobile-panel'), 'none');
    await page.keyboard.press('Enter');
    assert.equal(await layers.getAttribute('aria-expanded'), 'true');
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width: height, height: width });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await close.tap();
    assert.equal(await layers.getAttribute('aria-expanded'), 'false');
    const graphics = page.getByRole('button', { name: /^Graphismes/ });
    await graphics.tap();
    assert.ok(
      await page
        .locator('.mobile-panel-heading')
        .getByRole('combobox', { name: 'Réglages de rendu', exact: true })
        .isVisible(),
    );
    await close.tap();
    await page.waitForFunction(() => document.activeElement?.matches('.graphics-status'));
  }
  assert.deepEqual(errors, []);
  const result = {
    profil: profile,
    origine: new URL(page.url()).origin,
    teintesPremierePage: firstPageCount,
    produitsInitiaux: initialSize,
    preparationObservee: warming,
    erreurs: errors,
  };
  if (process.env.PROOF_SHOTS)
    await writeFile(join(process.env.PROOF_SHOTS, profile + '.json'), JSON.stringify(result, null, 2));
  console.log(profile, 'OK', result);
} catch (error) {
  if (page && !page.isClosed())
    console.error(
      await page.evaluate(() => ({
        notice: document.querySelector('.statusbar > p')?.textContent,
        action: document.querySelector('.collection-use')?.textContent,
        phase: document.querySelector('.stage-message, .stage-progress')?.textContent,
        focus: document.activeElement?.textContent?.slice(0, 80),
      })),
    );
  throw error;
} finally {
  await browser.close();
}
