// Exécuter avec Playwright déjà installé, hors des dépendances npm du Studio.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';

const { chromium, webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('.', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  if (path !== resolve(root, 'index.html') && !path.startsWith(resolve(root, 'dist') + sep)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(path);
    res
      .writeHead(200, {
        'Content-Type': types[extname(path)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port;
const ui = process.argv.includes('--ui');
const engine = process.argv.includes('--webkit') ? webkit : chromium;
let browser;
try {
  browser = await engine.launch(
    engine === chromium
      ? {
          headless: true,
          channel: 'chrome',
          args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
        }
      : { headless: true, executablePath: process.env.WEBKIT_EXECUTABLE },
  );
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors = [];
  page.on('console', m => {
    if (m.type() === 'error') console.error(m.text().slice(0, 1300));
  });
  page.on('pageerror', e => {
    errors.push(e.message);
    console.error(e.message.slice(0, 1200));
  });
  if (process.argv.includes('--sans-webgpu')) {
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await page.goto(url + (ui ? '/?ui' : '/'));
    await page.waitForFunction(
      () =>
        document.body.dataset.error || Number(document.body.dataset.covered) > 0 || window.spikeVisible?.() === true,
      undefined,
      { timeout: 10000 },
    );
    console.log(
      await page.evaluate(() => ({
        webgl2: !!document.createElement('canvas').getContext('webgl2'),
        erreur: document.body.dataset.error,
        rendu: Number(document.body.dataset.covered) > 0 || window.spikeVisible?.() === true,
      })),
    );
  } else {
    await page.goto(url + (ui ? '/?ui' : '/'));
    // Chrome peut recycler la texture du canvas après présentation. Le noyau
    // relit les pixels GPU ; GPUI signale sa composition par on_next_frame.
    await page.waitForFunction(
      modeUI => {
        if (document.body.dataset.error) throw new Error(document.body.dataset.error);
        return modeUI ? window.spikeVisible?.() === true : Number(document.body.dataset.covered) > 0;
      },
      ui,
      { timeout: 20000 },
    );
    const metrics = await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return {
        ms: performance.now(),
        covered: document.body.dataset.covered,
        wasmBytes: window.spikeMemoryBytes(),
        gpu: !!navigator.gpu,
      };
    });
    const control = page.getByRole('button', { name: 'Afficher / masquer la géométrie', exact: true });
    const buttons = await control.count();
    let keyboard = false,
      touch = false;
    if (ui) {
      // Une activation vérifiée retire la géométrie. La deuxième la restaure.
      async function toggles(action) {
        await action();
        await page.waitForTimeout(140);
        if ((await page.evaluate(() => window.spikeVisible())) !== false) return false;
        await action();
        try {
          await page.waitForFunction(() => window.spikeVisible() === true, undefined, { timeout: 2500 });
          return true;
        } catch {
          return false;
        }
      }
      await page.keyboard.press('Tab');
      keyboard = await toggles(() => page.keyboard.press('Enter'));
      touch = await toggles(() => page.touchscreen.tap(35, 10));
    } else {
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      keyboard = (await control.getAttribute('aria-pressed')) === 'false' && (await page.locator('canvas').isHidden());
      await control.tap();
      touch = (await control.getAttribute('aria-pressed')) === 'true' && (await page.locator('canvas').isVisible());
      if (!(keyboard && touch && buttons === 1)) throw new Error('Interaction DOM incomplète');
    }
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(
      JSON.stringify({
        moteur: engine.name(),
        version: browser.version(),
        ui,
        ...metrics,
        boutonsAccessibles: buttons,
        clavier: keyboard,
        tactile: touch,
      }),
    );
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
