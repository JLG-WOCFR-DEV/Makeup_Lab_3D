// Horloge contrôlée, diagnostics simulés. Vérifie le banc et son export JSON dans deux navigateurs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root = new URL('./mobile-lot4/', import.meta.url);
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://mobile.test/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<script>window.readMobileMetrics = () => ({ interactive: true, strokes: 20, fps: 60 })</script>',
        });
      assert.ok(['/mobile-lot4.html', '/mobile-lot4.js'].includes(path));
      await route.fulfill({
        contentType: path.endsWith('.js') ? 'text/javascript' : 'text/html',
        body: await readFile(new URL(path.slice(1), root)),
      });
    });
    await page.clock.install({ time: new Date('2026-11-29T12:00:00Z') });
    await page.goto('https://mobile.test/mobile-lot4.html');
    await page.locator('#start:enabled').waitFor();
    await page.clock.pauseAt(new Date('2026-11-29T12:01:00Z'));
    await page.locator('#start').click();
    const visibility = hidden =>
      page.evaluate(value => {
        Object.defineProperty(document, 'hidden', { configurable: true, value });
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: value ? 'hidden' : 'visible' });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await page.clock.fastForward(120_000);
    await visibility(true);
    await page.clock.fastForward(600_000);
    assert.equal(await page.locator('#save').isHidden(), true);
    assert.equal(await page.locator('progress').evaluate(element => element.value), 120);
    await visibility(false);
    await page.clock.fastForward(480_000);
    await page.locator('#observations summary').click();
    await page.locator('#appareil').fill('Appareil de test');
    await page.locator('#chauffe').selectOption({ label: 'Plus tiède' });
    const download = page.waitForEvent('download');
    await page.locator('#save').click();
    const report = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    assert.deepEqual(
      report.hidden.map(entry => entry.state),
      ['hidden', 'visible'],
    );
    assert.ok(report.samples.every(row => row.ms <= 120_000 || row.ms > 720_000));
    assert.equal(report.samples.at(-1).foregroundMs, 600_000);
    assert.equal(report.version, 2);
    assert.deepEqual(report.observations, {
      appareil: 'Appareil de test',
      chauffeRessentie: 'Plus tiède',
      retardRessenti: null,
    });
    assert.equal(report.completed, true);
    assert.equal(report.shortRun, false);
    assert.equal(report.endedMs, 1_200_000);
    assert.equal(report.foregroundMs, 600_000);
    assert.deepEqual(
      report.hidden.map(row => row.state),
      ['hidden', 'visible'],
    );
    assert.ok(report.samples.every(row => row.ms <= 120_000 || row.ms > 720_000));
    assert.deepEqual(errors, []);
    console.log(engine.name(), '600 s au premier plan, 600 s suspendues, JSON vérifié.');
  } finally {
    await browser.close();
  }
}
