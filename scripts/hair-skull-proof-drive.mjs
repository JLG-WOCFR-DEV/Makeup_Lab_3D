import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const output = 'output/hair-skull-proof/' + (process.argv[3] ?? 'results');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } });
const errors = [];
page.on('console', m => {
  if (m.type() === 'log') console.log(m.text());
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', e => {
  errors.push(String(e));
  console.log('PAGE ERROR', String(e));
});
page.on('response', r => {
  if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
});
try {
  await page.goto('http://127.0.0.1:5284/?' + (process.argv[2] ?? ''));
  await page.waitForFunction(() => window.__done, null, { timeout: 600000 });
  const result = await page.evaluate(() => window.__result);
  const captures = await page.evaluate(() => window.__captures);
  if (process.argv[4]) {
    result.pixels = [];
    for (const shot of captures.filter(c => c.name.startsWith('pose-'))) {
      const reference =
        'data:image/png;base64,' + (await readFile(`${process.argv[4]}/${shot.name}`)).toString('base64');
      const metric = await page.evaluate(
        async ({ reference, current }) => {
          const load = async src => {
            const im = new Image();
            im.src = src;
            await im.decode();
            const canvas = document.createElement('canvas');
            canvas.width = im.width;
            canvas.height = im.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(im, 0, 0);
            return ctx.getImageData(0, 0, im.width, im.height).data;
          };
          const a = await load(reference),
            b = await load(current);
          let total = 0,
            max = 0,
            changed = 0;
          for (let i = 0; i < a.length; i++) {
            const d = Math.abs(a[i] - b[i]);
            total += d;
            max = Math.max(max, d);
            if (d) changed++;
          }
          return { mean: total / a.length, max, changed, components: a.length };
        },
        { reference, current: shot.data },
      );
      result.pixels.push({ name: shot.name, ...metric });
      if (metric.mean > 0.1) result.passed = false;
    }
  }
  for (const { name, data } of captures)
    await writeFile(`${output}/${name}`, Buffer.from(data.split(',')[1], 'base64'));
  await writeFile(
    `${output}/report.json`,
    JSON.stringify({ ...result, browser: browser.version(), browserErrors: errors }, null, 2),
  );
  console.log(JSON.stringify(result));
  if (!result.passed || errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
