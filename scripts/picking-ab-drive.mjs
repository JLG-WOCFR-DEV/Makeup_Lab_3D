// Preuve et mesure de posed-picking-v1 / hair-picking-v2 dans le studio réel (serveur de dev : window.__makeupLab).
// Usage : node scripts/picking-ab-drive.mjs <url> [coupes séparées par des virgules]. Aucune écriture, profil Chrome vierge.
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? "/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright");
const browser = await chromium.launch({ headless: true, executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  await page.goto(process.argv[2]);
  await page.waitForFunction(() => window.__makeupLab?.snapshot?.interactive && document.querySelector('.product:not(:disabled)'), null, { timeout: 240000 });
  await page.waitForTimeout(5000);
  const result = await page.evaluate(async styles => {
    const s = window.__makeupLab, surface = s.surface, skin = surface.paintMesh, fast = skin.raycast, out = [];
    const rect = s.renderer.domElement.getBoundingClientRect();
    const points = []; for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) points.push([rect.left + rect.width * (.3 + .4 * i / 11), rect.top + rect.height * (.15 + .7 * j / 7)]);
    const row = h => h ? [h.object.name, h.faceIndex, h.distance, h.point.x, h.point.y, h.point.z, h.uv?.x, h.uv?.y, h.uv1?.x, h.uv1?.y] : null;
    // Avant le 11 novembre : parcours complet de l'avatar, sans borne.
    const oldHit = (x, y) => { s.raycaster.setFromCamera({ x: (x - rect.left) / rect.width * 2 - 1, y: -(y - rect.top) / rect.height * 2 + 1 }, s.camera); return s.raycaster.intersectObject(surface.root, true)[0]; };
    const mode = on => { for (const p of surface.hair?.pickers ?? []) p.fineRanges = on; if (on) skin.raycast = fast; else delete skin.raycast; };
    for (const style of styles) {
      if (style !== s.options.hairStyle) { s.setOptions({ ...s.options, hairStyle: style }); const t = performance.now(); while ((s.snapshot.hairLoading || s.snapshot.hairShown !== style) && performance.now() - t < 60000) await new Promise(r => setTimeout(r, 200)); await new Promise(r => setTimeout(r, 3000)); }
      let mismatch = 0, hits = 0, firstSkin = 0; const ms = { before: [], after: [] };
      for (let round = 0; round < 4; round++) for (const on of round % 2 ? [true, false] : [false, true]) {
        mode(on); const t = performance.now();
        for (const [x, y] of points) (on ? s.hit(x, y) : oldHit(x, y));
        ms[on ? 'after' : 'before'].push((performance.now() - t) / points.length);
      }
      for (const [x, y] of points) {
        mode(false); const first = oldHit(x, y); const a = JSON.stringify(row(first)); mode(true); const b = JSON.stringify(row(s.hit(x, y)));
        if (a !== b) mismatch++; if (first) { hits++; if (first.object === skin) firstSkin++; }
      }
      mode(true);
      const med = v => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)];
      out.push({ style, shown: s.snapshot.hairShown, rays: points.length, hits, firstSkin, mismatch, beforeMs: +med(ms.before).toFixed(2), afterMs: +med(ms.after).toFixed(3), poses: surface.skinPicker.poses, skinTested: surface.skinPicker.lastTested });
    }
    return out;
  }, (process.argv[3] ?? 'bob').split(','));
  console.log(JSON.stringify({ load: loadavg()[0].toFixed(0), errors, result }, null, 1));
} finally { await browser.close(); }
