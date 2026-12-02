// Deux bundles de qualification servis localement. Un contexte vierge par passage, toujours sans écran.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadavg } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const report = [];
let referenceCover;
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const [baseline, variant] = [
  ['reference', process.env.REFERENCE_URL ?? 'http://127.0.0.1:5490'],
  ['variante', process.env.VARIANT_URL ?? 'http://127.0.0.1:5491'],
];
try {
  for (const [label, url] of [baseline, variant, variant, baseline]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const load = loadavg()[0];
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const sample = () => {
        const studio = window.__makeupLab;
        if (studio?.snapshot.ready) {
          window.faceMs ??= performance.now();
          window.cover ??= document.querySelector('.stage-retained');
        }
        if (studio?.canMutate()) {
          window.brushMs = performance.now();
          window.fieldsReady = studio.surface.shape?.prepared;
        } else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.goto(url + '/?step=makeup', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.brushMs, null, { timeout: 120000 });
    const at = await page.evaluate(() => window.__makeupLab.screenPoint({ u: 0.74, v: 0.47 }, 'skin'));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) await page.mouse.move(at.x + i / 2, at.y);
    await page.mouse.up();
    const row = await page.evaluate(async () => {
      const s = window.__makeupLab;
      const { width, height } = window.cover;
      const pixels = window.cover.getContext('2d').getImageData(0, 0, width, height);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels.data));
      return {
        firstFace: Array.from(digest, x => x.toString(16).padStart(2, '0')).join(''),
        fieldsReady: window.fieldsReady,
        faceMs: Math.round(window.faceMs),
        brushMs: Math.round(window.brushMs),
        deltaMs: Math.round(window.brushMs - window.faceMs),
        samples: s.exportLook().strokes.reduce((sum, stroke) => sum + stroke.samples.length, 0),
        hair: s.surface.hair?.style,
        brows: s.surface.browStyle,
        error: s.snapshot.error,
      };
    });
    referenceCover ??= await page.evaluate(() => window.cover.toDataURL());
    row.firstFaceDifference = await page.evaluate(async reference => {
      const expected = new Image();
      expected.src = reference;
      await expected.decode();
      const { width, height } = window.cover;
      const ctx = new OffscreenCanvas(width, height).getContext('2d');
      ctx.drawImage(expected, 0, 0);
      const a = ctx.getImageData(0, 0, width, height).data;
      const b = window.cover.getContext('2d').getImageData(0, 0, width, height).data;
      let different = 0,
        maximum = 0,
        sum = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        if (d) different++;
        maximum = Math.max(maximum, d);
        sum += d;
      }
      return { pixels: width * height, different, maximum, mean: sum / (width * height) };
    }, referenceCover);
    assert.equal(row.samples, 21);
    assert.ok(row.hair && row.hair !== 'none');
    assert.equal(row.error, null);
    // Une édition pendant le préchauffage doit terminer les champs partagés et une annulation restaurer le neutre.
    const geometry = await page.evaluate(async () => {
      const studio = window.__makeupLab;
      const hash = async () => {
        const meshes = [studio.surface.paintMesh, ...studio.surface.lashes.surfaces];
        return Promise.all(
          meshes.map(async mesh => {
            const bytes = await crypto.subtle.digest('SHA-256', mesh.geometry.attributes.position.array);
            return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
          }),
        );
      };
      const neutral = await hash();
      const profile = structuredClone(studio.snapshot.faceProfile);
      profile.parameters.eyeSpacing = 0.25;
      const start = performance.now();
      studio.setFaceProfile(profile);
      const editMs = Math.round(performance.now() - start);
      const edited = await hash();
      studio.undoFace();
      return { neutral, edited, editMs, restored: await hash() };
    });
    assert.notDeepEqual(geometry.edited, geometry.neutral);
    assert.deepEqual(geometry.restored, geometry.neutral);
    if (report.length) assert.deepEqual(geometry.edited, report[0].edited);
    row.edited = geometry.edited;
    row.editMs = geometry.editMs;
    assert.deepEqual(errors, []);
    report.push({ label, load, ...row });
    console.log(JSON.stringify(report.at(-1)));
    await page.close();
  }
} finally {
  await browser.close();
  await mkdir('output/lot24-brush', { recursive: true });
  await writeFile('output/lot24-brush/gestes.json', JSON.stringify(report, null, 2));
}
