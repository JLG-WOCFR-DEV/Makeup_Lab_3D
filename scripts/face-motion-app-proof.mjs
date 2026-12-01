import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 300));
});
await page.goto('http://localhost:5194/?step=makeup');
await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready, null, { timeout: 90000 });
await page.waitForTimeout(2500);
const state = () =>
  page.evaluate(() => {
    const s = window.__makeupLab,
      d = s.diagnostics();
    return {
      avail: d.faceMotionAvailable,
      enabled: d.faceMotionEnabled,
      closed: s.faceDirector?.weights[1],
      press: s.faceDirector?.weights[8],
      breath: s.faceDirector?.weights[13],
      product: s.options.productId,
      error: d.error,
    };
  });
const out = { start: await state() };
out.dial = await page.evaluate(
  () =>
    [...document.querySelectorAll('.render-dials *')].filter(
      n => n.children.length === 0 && /Visage vivant/.test(n.textContent),
    ).length,
);
await page.waitForTimeout(5000);
out.later = await state();
out.frames = await page.evaluate(async () => {
  const s = window.__makeupLab,
    a = s.faceClock.seconds;
  await new Promise(r => setTimeout(r, 1500));
  return {
    clock: [a, s.faceClock.seconds],
    fps: s.diagnostics().fps,
    hidden: document.hidden,
    faceMotion: s.options.faceMotion,
    weights: [...s.faceDirector.weights].map(v => +v.toFixed(3)),
  };
});
await page.getByText('Rouge · carmin', { exact: false }).first().click();
await page.waitForTimeout(800);
const mouth = await page.evaluate(() => {
  const s = window.__makeupLab,
    c = s.renderer.domElement.getBoundingClientRect(),
    p = id => {
      const v = s.surface.root.localToWorld(s.surface.shapeAnchor(id).clone()).project(s.camera);
      return [c.left + ((v.x + 1) / 2) * c.width, c.top + ((1 - v.y) / 2) * c.height];
    };
  return { l: p(61), r: p(291), canvas: [c.left, c.top, c.width, c.height] };
});
const before = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
const y = (mouth.l[1] + mouth.r[1]) / 2 + 4;
await page.mouse.move(mouth.l[0] + 8, y);
await page.waitForTimeout(150);
await page.mouse.down();
for (let i = 1; i <= 16; i++) {
  await page.mouse.move(mouth.l[0] + 8 + ((mouth.r[0] - mouth.l[0] - 16) * i) / 16, y);
  await page.waitForTimeout(12);
}
await page.mouse.up();
out.strokes = (await page.evaluate(() => window.__makeupLab.exportLook().strokes.length)) - before;
await page.mouse.move(8, 8);
out.lips = await page.evaluate(async () => {
  const s = window.__makeupLab;
  let press = 0,
    pout = 0;
  const end = performance.now() + 4600;
  while (performance.now() < end) {
    press = Math.max(press, s.faceDirector.weights[8]);
    pout = Math.max(pout, s.faceDirector.weights[9]);
    await new Promise(r => setTimeout(r, 16));
  }
  return { press, pout, rest: s.faceDirector.weights[8] };
});
await page.screenshot({ path: 'output/face-motion-shots/app-after.png' });
const body = await page.evaluate(() => document.body.innerText.slice(0, 1200));
out.body = body.replace(/\s+/g, ' ').slice(0, 500);
await page.screenshot({ path: 'output/face-motion-shots/app-start.png' });
console.log(JSON.stringify({ out, errors: errors.slice(0, 5) }));
await browser.close();
