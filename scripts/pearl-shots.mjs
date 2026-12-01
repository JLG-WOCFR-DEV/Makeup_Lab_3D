// Captures de la chaîne à perle par coiffure : node scripts/pearl-shots.mjs <dossier>
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_BIN ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 700, height: 700 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const url = new URL('/pearl-shots.html', process.env.PROOF_URL ?? 'http://localhost:5194');
await page.route(url.href, r =>
  r.fulfill({
    contentType: 'text/html',
    body: `<style>body{margin:0}#stage{width:700px;height:700px}</style><div id="stage"></div><canvas id="atlas" hidden></canvas><script type="module">
 import { Studio } from '/src/studio.ts';
 const s = new Studio(document.querySelector('#stage'), document.querySelector('#atlas'), { productId:'x', tool:'orbit', radius:.006, pressure:.65, before:false, view:'material', lighting:'ringlight', hairStyle:'none', brows:'none', graphics:'high', hairShading:'hair-shading-v15', hairFibres: 1, jewelryMotion:true, hairMotion:false, jewelry:{ model:'face-jewelry-v2', slots:{ leftLobe1:'atelier-pearl-chain', rightLobe1:'atelier-pearl-chain' } } }, () => {});
 await s.init(); window.s = s;</script>`,
  }),
);
await page.goto(url.href);
await page
  .waitForFunction(() => window.s, null, { timeout: 180000 })
  .catch(() => {
    throw Error(errors.join('|'));
  });
for (const hair of (process.argv[3] ?? 'none,bob,waves,long-side-waves').split(',')) {
  await page.evaluate(async hair => {
    s.setOptions({ ...s.options, hairStyle: hair });
    const t = performance.now();
    while ((s.surface.hairStyle !== hair || s.surface.hairLoading) && performance.now() - t < 90000)
      await new Promise(r => setTimeout(r, 50));
    await new Promise(r => setTimeout(r, 5000));
  }, hair);
  for (const side of [-1, 1]) {
    const shot = await page.evaluate(async side => {
      const id = side < 0 ? 'rightLobe1' : 'leftLobe1',
        piece = s.surface.jewelry.pieces.get(id),
        p = piece.mesh.getWorldPosition(s.camera.position.clone());
      s.controls.target.copy(p);
      p.y -= 1;
      s.controls.target.copy(p);
      s.camera.position.set(p.x + Math.sign(p.x) * 12, p.y + 1, p.z + 15);
      s.controls.update();
      await new Promise(r => setTimeout(r, 900));
      return s.screenshot();
    }, side);
    writeFileSync(`${out}/${hair}-${side < 0 ? 'droite' : 'gauche'}.png`, Buffer.from(shot.split(',')[1], 'base64'));
  }
}
console.log(errors);
await browser.close();
