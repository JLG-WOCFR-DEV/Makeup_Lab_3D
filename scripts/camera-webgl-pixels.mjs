// Exécute le même calcul optique avec la référence CPU et le vrai shader WebGL2 en Chrome headless.
// Usage via Portly : PROOF_URL=http://127.0.0.1:5489 node scripts/camera-webgl-pixels.mjs
import assert from 'node:assert/strict';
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
try {
  const page = await browser.newPage();
  const url = new URL('/camera-webgl-proof.html', process.env.PROOF_URL ?? 'http://127.0.0.1:5489');
  // Un document vide de même origine évite de lancer le Studio et le suivi pendant cette comparaison.
  await page.route(url.href, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(url.href);
  const rows = await page.evaluate(async () => {
    const { createCameraWebGL } = await import('/src/camera-webgl.ts');
    const { composeMakeup } = await import('/src/photo-tryon.ts');
    const source = document.createElement('canvas'),
      target = document.createElement('canvas');
    const input = source.getContext('2d'),
      output = target.getContext('2d', { willReadFrequently: true });
    const size = 32;
    const color = Uint8Array.from({ length: size * size * 4 }, (_, i) => (i * 13 + (i >> 7) * 47) % 161);
    const transmit = Uint8Array.from({ length: color.length }, (_, i) => 255 - color[i]);
    const report = [];
    for (const model of ['alpha', 'pigment-km-v1']) {
      const overlay = { size, model, color, transmit };
      const gpu = createCameraWebGL(overlay);
      if (!gpu) throw new Error('WebGL2 indisponible sur le banc.');
      try {
        for (const [width, height] of [
          [127, 83],
          [52, 89],
        ]) {
          source.width = target.width = width;
          source.height = target.height = height;
          const frame = input.createImageData(width, height),
            n = width * height;
          const uv = new Float32Array(n * 2),
            gain = new Float32Array(n);
          for (let p = 0; p < n; p++) {
            const x = p % width,
              y = Math.floor(p / width),
              i = p * 4;
            frame.data.set([(x * 19 + y * 31) & 255, (x * 7 + y * 13) & 255, (x * 43 + y * 23) & 255, 255], i);
            uv[p * 2] = p % 7 === 0 ? -1 : x / (width - 1);
            uv[p * 2 + 1] = y / (height - 1);
            gain[p] = 0.4 + (p % 63) / 54;
          }
          input.putImageData(frame, 0, 0);
          for (const lit of [null, { gain, light: { white: [0.83, 1.07, 1.2] } }]) {
            const expected = frame.data.slice();
            composeMakeup(expected, uv, overlay, lit);
            if (!gpu.render(source, uv, lit)) throw new Error('Composition WebGL interrompue.');
            output.drawImage(gpu.canvas, 0, 0);
            const pixels = output.getImageData(0, 0, width, height).data;
            let max = 0,
              different = 0,
              outside = 0;
            for (let i = 0; i < pixels.length; i++) {
              const d = Math.abs(pixels[i] - expected[i]);
              max = Math.max(d, max);
              different += Number(d > 0);
              if (uv[(i >> 2) * 2] < 0 || i % 4 === 3) outside = Math.max(outside, d);
            }
            report.push({ model, width, height, light: !!lit, max, different, outside });
          }
        }
      } finally {
        gpu.dispose();
      }
    }
    return report;
  });
  assert.equal(rows.length, 8);
  assert.ok(
    rows.every(row => row.max <= 1 && row.outside === 0),
    JSON.stringify(rows),
  );
  await mkdir('output/lot24-camera', { recursive: true });
  await writeFile('output/lot24-camera/pixels.json', JSON.stringify(rows, null, 2));
  console.log(rows);
} finally {
  await browser.close();
}
