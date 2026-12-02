// Bundle local figé, contextes jetables et cache navigateur neuf à chaque ouverture.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const rows = [];
try {
  for (const width of [1440, 1440, 1440, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    await page.addInitScript(() => {
      const sample = () => {
        const s = window.__makeupLab?.diagnostics();
        if (s?.ready) window.faceMs ??= Math.round(performance.now());
        if (s?.interactive) window.brushMs = Math.round(performance.now());
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.goto(process.env.PROOF_URL ?? 'http://127.0.0.1:5483/');
    await page.waitForFunction(() => window.brushMs, null, { timeout: 150000 });
    const result = await page.evaluate(() => ({
      faceMs: window.faceMs,
      brushMs: window.brushMs,
      inspectorHeight: document.querySelector('.inspector-panel')?.scrollHeight,
    }));
    rows.push({ width, ...result });
    console.log(JSON.stringify(rows.at(-1)));
    await page.close();
  }
} finally {
  await browser.close();
  await mkdir('output/lot23', { recursive: true });
  await writeFile('output/lot23/' + (process.env.SAMPLE_NAME ?? 'baseline') + '.json', JSON.stringify(rows, null, 2));
}
