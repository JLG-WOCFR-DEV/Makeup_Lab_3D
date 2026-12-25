// Écart entre les aperçus d'éclairage (Studio.captureLightingPreviews) de deux bundles figés, exemple maquillé, pose figée.
// Usage : EXAMPLE=soft-glam node scripts/lighting-previews-pixels.mjs reference=url variante=url
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const example = process.env.EXAMPLE ?? 'soft-glam',
  presets = (process.env.PRESETS ?? 'ringlight,rembrandt,golden').split(',');
const list = process.argv.slice(2).map(t => {
  const i = t.indexOf('=');
  return { name: t.slice(0, i), url: t.slice(i + 1) };
});
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const shots = {};
for (const run of [list[0], { ...list[0], name: list[0].name + '-bis' }, ...list.slice(1)]) {
  const page = await (
    await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 })
  ).newPage();
  page.on('console', m => {
    if (m.type() === 'error') console.error(run.name, m.text().slice(0, 300));
  });
  const address = new URL(run.url);
  address.searchParams.set('example', example);
  address.searchParams.set('step', 'makeup');
  await page.goto(address.href);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive &&
      !window.__makeupLab.arriving &&
      window.__makeupLab.exportLook().strokes.length > 10,
    null,
    { timeout: 240000 },
  );
  shots[run.name] = await page.evaluate(async presets => {
    const lab = window.__makeupLab,
      wait = ms => new Promise(r => setTimeout(r, ms));
    const options = { hairMotion: false, jewelryMotion: false, tool: 'orbit', hairStyle: 'none' };
    await wait(4000);
    for (let i = 0; i < 20; i++) {
      lab.setOptions({ ...lab.options, ...options });
      await wait(1000);
      if (i > 3 && lab.snapshot.hairShown === 'none' && !lab.snapshot.hairLoading && lab.canMutate()) break;
    }
    lab.pinFaceMotion(lab.faceDirector.rest());
    await wait(1500);
    const images = {},
      framing = {};
    await lab.captureLightingPreviews({
      signal: new AbortController().signal,
      presets,
      height: 480,
      onPreview: (id, url) => {
        images[id] = url;
      },
      onFraming: f => Object.assign(framing, f),
    });
    return { images, framing };
  }, presets);
  await page.close();
}
const page = await browser.newPage(),
  report = {};
const ref = list[0].name;
for (const name of Object.keys(shots).filter(n => n !== ref)) {
  report[name] = { framing: JSON.stringify(shots[name].framing) === JSON.stringify(shots[ref].framing) };
  for (const preset of presets)
    report[name][preset] = await page.evaluate(
      async ([a, b]) => {
        const load = async src => {
          const i = new Image();
          i.src = src;
          await i.decode();
          const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
          c.drawImage(i, 0, 0);
          return c.getImageData(0, 0, i.width, i.height).data;
        };
        const x = await load(a),
          y = await load(b);
        let max = 0,
          n = 0;
        for (let i = 0; i < x.length; i += 4) {
          const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
          max = Math.max(max, d);
          if (d) n++;
        }
        return { max, changed: n, pixels: x.length / 4 };
      },
      [shots[ref].images[preset], shots[name].images[preset]],
    );
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
