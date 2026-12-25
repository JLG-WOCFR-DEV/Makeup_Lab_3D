// Nombre de commits React pour un même survol bref. Aucun bouton de souris appuyé.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const rows = [];
  for (const port of [5483, 5484]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      window.commits = 0;
      window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
        supportsFiber: true,
        inject: () => 1,
        onCommitFiberRoot: () => window.commits++,
        onCommitFiberUnmount: () => {},
      };
    });
    await page.goto('http://127.0.0.1:' + port + '/?step=makeup');
    await page.waitForFunction(
      () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
      null,
      { timeout: 120000 },
    );
    await page.waitForTimeout(1000);
    const at = await page.evaluate(() => window.__makeupLab.screenPoint({ u: 0.74, v: 0.47 }));
    await page.evaluate(() => {
      window.commits = 0;
    });
    for (let i = 0; i < 100; i++) {
      await page.mouse.move(at.x + 3 * Math.sin(i / 9), at.y);
      await page.waitForTimeout(16);
    }
    rows.push({
      port,
      ...(await page.evaluate(() => ({
        commits: window.commits,
        zone: window.__makeupLab.snapshot.hover?.label,
        chip: document.querySelector('.zone-chip')?.textContent,
      }))),
    });
    await page.close();
  }
  console.log(rows);
  assert.ok(rows.every(r => r.zone && r.chip?.includes(r.zone)));
  assert.ok(rows[1].commits < rows[0].commits);
  await writeFile('output/lot23/hover.json', JSON.stringify(rows, null, 2));
} finally {
  await browser.close();
}
