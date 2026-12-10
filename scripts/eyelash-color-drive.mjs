// Qualification locale sans écran ; ne visite que la preuve, jamais le studio ou son étude.
import { selectEngines } from './proof-engines.mjs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const intensity = process.argv.includes('--intensity'),
  output = intensity ? 'output/eyelash-intensity' : 'output/eyelash-color';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const reports = {},
  errors = [];
try {
  for (const [tag, query] of selectEngines(
    [
      ['gpu', ''],
      ['cpu', '&paint=cpu'],
      ['webgl', '&paint=cpu&backend=webgl'],
    ],
    '',
    ([name]) => name,
  )) {
    const context = await browser.newContext({ viewport: { width: 1320, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push({ tag, error: String(error) }));
    await page.goto(
      `http://127.0.0.1:5212/?${intensity ? 'intensity' : 'colors'}&tag=${intensity ? 'intensity' : 'color'}-${tag}${query}`,
    );
    await page.waitForFunction(
      () => {
        try {
          return typeof JSON.parse(document.querySelector('#report').textContent).passed === 'boolean';
        } catch {
          return false;
        }
      },
      null,
      { timeout: 150_000 },
    );
    const result = JSON.parse(await page.locator('#report').textContent());
    reports[tag] = result;
    console.log(
      tag,
      JSON.stringify({
        passed: result.passed,
        error: result.error,
        renderer: result.renderer,
        backend: result.backend,
        nativeReturn: result.nativeReturn,
        colorGeometryPreserved: result.colorGeometryPreserved,
      }),
    );
    await context.close();
    if (!result.passed) throw new Error(`${tag} : échec de la preuve`);
  }
  await writeFile(`${output}/browser-reports.json`, JSON.stringify({ reports, errors }, null, 2));
  if (errors.length) throw new Error('Erreur JavaScript dans la preuve.');
} finally {
  await browser.close();
}
