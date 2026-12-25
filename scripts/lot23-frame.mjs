import { createRequire } from 'node:module';
import { writeFile, readFile } from 'node:fs/promises';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto('http://127.0.0.1:5483/?step=makeup');
  await page.waitForFunction(
    () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
    null,
    { timeout: 120000 },
  );
  const frames = await page.evaluate(async () => {
    const s = window.__makeupLab,
      base = { ...s.options },
      shadow = s.keyLight.castShadow;
    const rows = [];
    for (const name of ['référence', 'sans occlusion', 'sans fibres', 'sans ombre portée', 'référence']) {
      s.setOptions({
        ...base,
        ...(name === 'sans occlusion' ? { ambientOcclusion: false } : name === 'sans fibres' ? { hairFibres: 0 } : {}),
      });
      s.keyLight.castShadow = name === 'sans ombre portée' ? false : shadow;
      await new Promise(r => setTimeout(r, 1500));
      // Chaque échantillon commence avec une file GPU vide. Horloge murale, soumission incluse.
      const queue = s.renderer.backend.device.queue,
        times = [];
      for (let i = 0; i < 36; i++) {
        await new Promise(r => requestAnimationFrame(r));
        await queue.onSubmittedWorkDone();
        const t = performance.now();
        s.lighting.render();
        await queue.onSubmittedWorkDone();
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      rows.push({ name, medianMs: times[18], p90Ms: times[32], shadow });
    }
    return rows;
  });
  await page.goto('http://127.0.0.1:5482/?step=makeup');
  await page.locator('.compare-button:not(:disabled)').first().waitFor();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.start');
  const box = await page.locator('.stage').boundingBox();
  for (let i = 0; i < 180; i++) {
    await page.mouse.move(box.x + box.width / 2 + 40 * Math.sin(i / 15), box.y + box.height / 2);
    await page.waitForTimeout(15);
  }
  const { profile } = await cdp.send('Profiler.stop');
  const maps = new Map(),
    reactNodes = new Set();
  for (const node of profile.nodes) {
    const f = node.callFrame,
      file = f.url.split('/').pop();
    if (!file?.endsWith('.js') || !f.url.includes('/assets/')) continue;
    if (!maps.has(file))
      maps.set(file, new TraceMap(JSON.parse(await readFile('output/lot23/base/assets/' + file + '.map', 'utf8'))));
    if (f.lineNumber < 0 || f.columnNumber < 0) continue;
    const source = originalPositionFor(maps.get(file), { line: f.lineNumber + 1, column: f.columnNumber }).source;
    if (source && /node_modules\/(react|react-dom|scheduler)\//.test(source)) reactNodes.add(node.id);
  }
  let reactUs = 0;
  profile.samples.forEach((id, i) => {
    if (reactNodes.has(id)) reactUs += profile.timeDeltas[i];
  });
  const report = { frames, reactSelfMs: reactUs / 1000, durationMs: (profile.endTime - profile.startTime) / 1000 };
  console.log(report);
  await writeFile('output/lot23/frame.json', JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
