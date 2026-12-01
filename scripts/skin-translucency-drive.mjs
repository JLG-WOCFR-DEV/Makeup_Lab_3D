import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = 'output/skin-translucency';
await mkdir(out, { recursive: true });
const label = process.argv[2] ?? 'before',
  query = process.argv[3] ?? '';
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => {
    errors.push(String(e));
    console.log(String(e));
  });
  page.on('console', m => {
    if (m.type() === 'error') {
      errors.push(m.text());
      console.log(m.text());
    }
  });
  await page.goto(
    'http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/skin-translucency-proof.html?' + query,
  );
  await page.waitForFunction(() => window.ready, null, { timeout: 45000 });
  const measurements = {};
  for (const mode of ['skin', 'mask']) {
    const data = await page.evaluate(mode => window.proof.capture(mode), mode);
    await writeFile(`${out}/${label}-${mode}.png`, Buffer.from(data.split(',')[1], 'base64'));
    if (mode === 'mask') {
      const measure = data =>
        page.evaluate(async data => {
          const image = new Image();
          image.src = data;
          await image.decode();
          const c = document.createElement('canvas');
          c.width = image.width;
          c.height = image.height;
          const ctx = c.getContext('2d');
          ctx.drawImage(image, 0, 0);
          const p = ctx.getImageData(410, 220, 40, 210).data;
          let maxJump = 0,
            edgesOver20 = 0;
          for (let y = 0; y < 209; y++)
            for (let x = 0; x < 39; x++)
              for (const offset of [4, 160]) {
                const i = (y * 40 + x) * 4,
                  d = Math.abs(p[i] - p[i + offset]);
                maxJump = Math.max(maxJump, d);
                if (d > 20) edgesOver20++;
              }
          return { maxJump, edgesOver20 };
        }, data);
      measurements.current = await measure(data);
      if (label === 'after')
        measurements.before = await measure(
          'data:image/png;base64,' + (await readFile(`${out}/before-mask.png`)).toString('base64'),
        );
    }
  }
  await writeFile(`${out}/${label}.json`, JSON.stringify({ label, errors, measurements }, null, 2));
  console.log(JSON.stringify(measurements));
  if (!query.includes('face=') && !query.includes('right') && measurements.current.edgesOver20 >= 10) {
    console.log('ÉCHEC : facettes dans le masque de translucidité');
    process.exitCode = 1;
  }
  if (label === 'after' && measurements.before.edgesOver20 < 10)
    throw new Error('Le témoin ne reproduit pas le défaut');
  console.log(JSON.stringify({ label, errors }));
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
