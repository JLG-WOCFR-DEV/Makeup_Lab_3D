// Preuve isolée : même Chrome for Testing que face-motion-drive, aucun profil utilisateur.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const mode = process.argv[2] ?? 'webgpu';
if (!['webgpu', 'webgpu-cpu', 'webgl'].includes(mode)) throw new Error('Mode inconnu.');
const out = resolve(process.env.COLLECTIONS_OUTPUT ?? 'output/collections-webgpu-2026-11-05', mode);
await mkdir(out, { recursive: true });
const errors = [],
  stages = [];
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const started = Date.now();
let result;
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.exposeFunction('proofStage', label => {
    const entry = { label, ms: Date.now() - started };
    stages.push(entry);
    console.log(JSON.stringify(entry));
  });
  await page.addInitScript(() => {
    window.__vertexBuffers = { max: 0, limit: null };
    if (window.GPUDevice)
      for (const method of ['createRenderPipeline', 'createRenderPipelineAsync']) {
        const original = GPUDevice.prototype[method];
        GPUDevice.prototype[method] = function (descriptor) {
          const count = (descriptor.vertex?.buffers ?? []).filter(Boolean).length;
          window.__vertexBuffers.max = Math.max(window.__vertexBuffers.max, count);
          window.__vertexBuffers.limit = this.limits.maxVertexBuffers;
          // Refuser avant soumission un dépassement qui pouvait figer le processus GPU.
          if (count > this.limits.maxVertexBuffers)
            throw new Error(`Buffers de sommets : ${count} > ${this.limits.maxVertexBuffers}.`);
          return original.call(this, descriptor);
        };
      }
    new MutationObserver(() => {
      const label = document.querySelector('#status')?.textContent;
      if (label && label !== window.__lastProofStage) {
        window.__lastProofStage = label;
        void window.proofStage(label);
      }
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const query = mode === 'webgpu-cpu' ? '?paint=cpu' : mode === 'webgl' ? '?backend=webgl' : '';
  await page.goto(`http://127.0.0.1:${process.env.COLLECTIONS_PORT ?? 5329}/${query}`);
  let failure;
  try {
    await page.waitForFunction(
      () => /^(Contrôles réussis\.|Échec :)/.test(document.querySelector('#status')?.textContent ?? ''),
      undefined,
      { timeout: 90000 },
    );
  } catch (error) {
    failure = error.message;
  }
  const state = await page.evaluate(() => ({
    status: document.querySelector('#status')?.textContent,
    report: document.querySelector('#report')?.textContent,
    userAgent: navigator.userAgent,
    vertexBuffers: window.__vertexBuffers,
  }));
  let report;
  try {
    report = JSON.parse(state.report);
  } catch {
    /* L'échec peut contenir une pile d'appels. */
  }
  const expected = mode === 'webgpu' ? 'WebGPU compute' : 'CPU reference';
  const expectedRenderer = mode === 'webgl' ? 'WebGL2' : 'WebGPU';
  result = {
    mode,
    passed:
      !failure &&
      !errors.length &&
      report?.passed === true &&
      report.backend === expected &&
      report.renderBackend === expectedRenderer,
    durationMs: Date.now() - started,
    browser: await browser.version(),
    ...state,
    report: report ?? state.report,
    errors,
    stages,
    ...(failure ? { failure } : {}),
  };
  const shots = await page.locator('#shots img').evaluateAll(images => images.map(image => image.src));
  for (let i = 0; i < shots.length; i++)
    await writeFile(resolve(out, `shot-${i}.png`), Buffer.from(shots[i].split(',')[1], 'base64'));
  await page.screenshot({ path: resolve(out, 'page.png'), fullPage: true });
} finally {
  await browser.close();
}
await writeFile(resolve(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
if (!result?.passed) process.exitCode = 1;
