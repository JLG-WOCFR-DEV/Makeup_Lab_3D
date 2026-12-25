// Lot 6 (camera-tryon-v1) : vidéo synthétique pour la fausse caméra de Chrome. Les images sont des rendus du studio
// lui-même (visage nu, sans cheveux), jamais un portrait réel. Le visage reste de face, puis la caméra du studio tourne
// à droite, revient, tourne à gauche et revient, par glisser du clic droit. ffmpeg assemble un .y4m (format lu par
// --use-file-for-fake-video-capture) dans output/.
// Usage : node scripts/camera-tryon-video.mjs http://127.0.0.1:5462/ [visage] [sortie.y4m]
// VIDEO_LIGHTING=rembrandt choisit l'ambiance de la vidéo (ring light par défaut).
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.argv[2] ?? 'http://127.0.0.1:5462/',
  face = process.argv[3] ?? 'makeup-neutral';
const target = resolve(process.argv[4] ?? `output/lot6-camera/video-${face}.y4m`),
  frames = `${dirname(target)}/frames-${face}`;
await rm(frames, { recursive: true, force: true });
await mkdir(frames, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
try {
  const page = await (
    await browser.newContext({ viewport: { width: 1100, height: 900 }, reducedMotion: 'reduce' })
  ).newPage();
  await page.addInitScript(face => localStorage.setItem('makeup-lab.face.v1', face), face);
  await page.goto(new URL('?step=face', base).href);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.arriving && !window.__makeupLab.snapshot.busy,
    null,
    { timeout: 240000 },
  );
  await page.evaluate(lighting => {
    const lab = window.__makeupLab;
    lab.setOptions({
      ...lab.options,
      hairStyle: 'none',
      hairMotion: false,
      tool: 'orbit',
      ...(lighting ? { lighting } : {}),
    });
    lab.view('front');
  }, process.env.VIDEO_LIGHTING);
  await page.waitForTimeout(4000);
  const stage = await page.locator('.stage canvas').first().boundingBox();
  const centre = await page.evaluate(() => window.__makeupLab.screenPoint({ u: 0.5, v: 0.55 }, 'skin'));
  // Cadre 4:3 centré sur le visage (640 × 480 à l'échelle 1).
  const clip = { x: Math.round(centre.x - 320), y: Math.round(centre.y - 260), width: 640, height: 480 };
  let index = 0;
  const shot = async () => page.screenshot({ path: `${frames}/f-${String(index++).padStart(4, '0')}.png`, clip });
  const drag = { x: stage.x + stage.width * 0.85, y: stage.y + stage.height * 0.5 };
  for (let k = 0; k < 30; k++) await shot();
  await page.mouse.move(drag.x, drag.y);
  await page.mouse.down({ button: 'right' });
  let x = drag.x;
  for (const [step, count] of [
    [3, 40],
    [-3, 40],
    [-3, 40],
    [3, 40],
  ])
    for (let k = 0; k < count; k++) {
      x += step;
      await page.mouse.move(x, drag.y);
      await shot();
    }
  await page.mouse.up({ button: 'right' });
  for (let k = 0; k < 20; k++) await shot();
  console.log(JSON.stringify({ face, frames: index, clip }));
} finally {
  await browser.close();
}
execFileSync('ffmpeg', [
  '-y',
  '-loglevel',
  'error',
  '-framerate',
  '30',
  '-i',
  `${frames}/f-%04d.png`,
  '-vf',
  'scale=640:480',
  '-pix_fmt',
  'yuv420p',
  target,
]);
console.log(JSON.stringify({ video: target }));
