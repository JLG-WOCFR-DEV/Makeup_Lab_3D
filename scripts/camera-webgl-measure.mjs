// A/B depuis le même bundle de production et le même flux synthétique. Aucun accès à la caméra physique.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import { resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const address = new URL(process.argv[2] ?? 'http://127.0.0.1:5488/');
address.searchParams.set('example', 'soft-glam');
address.searchParams.set('step', 'makeup');
const video = resolve(process.argv[3] ?? 'output/lot16-camera/portrait-mobile.y4m');
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist',
    '--use-angle=metal',
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-video-capture=' + video,
  ],
});
const median = values => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const runs = [];
try {
  for (const backend of ['cpu', 'webgl2', 'webgl2', 'cpu']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, permissions: ['camera'] });
    try {
      if (backend === 'cpu') {
        await page.addInitScript(() => {
          const getContext = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
            if (kind === 'webgl2' && this.classList.contains('camera-tryon-webgl')) return null;
            return getContext.call(this, kind, ...args);
          };
        });
      }
      await page.goto(address.href);
      await page.getByRole('button', { name: 'Essayer', exact: true }).click({ timeout: 120000 });
      await page.getByRole('button', { name: 'Caméra', exact: true }).click();
      await page.getByRole('button', { name: 'Activer la caméra' }).click();
      const host = page.locator('.camera-tryon');
      await page.waitForFunction(
        kind => {
          const data = document.querySelector('.camera-tryon')?.dataset;
          return data?.composer === kind && +data.faceFrames >= 15 && +data.changed > 0;
        },
        backend,
        { timeout: 120000 },
      );
      const stats = [];
      for (let count = 0; count < 10; count++) {
        await page.waitForTimeout(540);
        stats.push(await host.evaluate(el => ({ ...el.dataset })));
      }
      assert.ok(stats.every(row => row.tracker === 'worker' && +row.changed > 0));
      const data = {
        backend,
        fps: median(stats.map(row => +row.fps)),
        compositionMs: median(stats.map(row => +row.composeMs)),
        detectionMs: median(stats.map(row => +row.detectMs)),
        pixels: median(stats.map(row => +row.pixels)),
        load: Number(loadavg()[0].toFixed(1)),
      };
      runs.push(data);
      console.log(data);
    } finally {
      await page.close();
    }
  }
  await writeFile('output/lot24-camera/measure.json', JSON.stringify(runs, null, 2));
} finally {
  await browser.close();
}
