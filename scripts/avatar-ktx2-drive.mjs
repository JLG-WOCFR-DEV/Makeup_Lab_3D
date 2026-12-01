// Recette des cartes natives, du repli sur fichier altéré et du checkpoint, dans des contextes vierges.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const origin = new URL(process.env.PROOF_URL ?? 'http://127.0.0.1:5282/');
const browser = await chromium.launch({
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});

async function run(mode) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage(),
      errors = [],
      offOrigin = [],
      compressedRequests = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.protocol.startsWith('http') && url.origin !== origin.origin) offOrigin.push(url.href);
      if (url.pathname.endsWith('.ktx2')) compressedRequests.push(url.pathname);
    });
    if (mode === 'corrupt')
      await page.route('**/skinColor.*.ktx2', async route => {
        const response = await route.fetch(),
          body = await response.body();
        body[body.length - 1] ^= 1;
        await route.fulfill({ response, body });
      });
    const url = new URL(origin);
    url.search = 'step=makeup&example=soft-glam';
    if (mode !== 'lossless') url.searchParams.set('textures', 'ktx2');
    await page.goto(url.href);
    await page.waitForFunction(
      () =>
        window.__makeupLab?.snapshot.error ||
        (window.__makeupLab?.canMutate() && window.__makeupLab.snapshot.strokes > 10),
      null,
      { timeout: 120_000 },
    );
    const result = await page.evaluate(async () => {
      const studio = window.__makeupLab;
      if (studio.snapshot.error) throw new Error(studio.snapshot.error);
      const maps = {};
      const info = texture => ({
        name: texture.userData.avatarKtx2 ?? null,
        colorSpace: texture.colorSpace,
        format: texture.format,
        bytes: texture.isCompressedTexture
          ? texture.mipmaps.reduce((sum, level) => sum + level.data.byteLength, 0)
          : null,
        rgbaBytes: Math.round(((texture.image?.width || 0) * (texture.image?.height || 0) * 4 * 4) / 3),
        flipY: texture.flipY,
      });
      studio.surface.root.traverse(object => {
        const material = object.material;
        const role = material?.userData?.makeupSurface;
        if (['eyes', 'skin', 'teeth'].includes(role) && material.map) maps[role] = info(material.map);
        if (role === 'skin') {
          maps.normal = info(material.normalMap);
          maps.srmf = info(material.roughnessMap);
        }
      });
      const { look, checkpoint } = await studio.captureProject();
      const digest = async data =>
        [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
          .map(value => value.toString(16).padStart(2, '0'))
          .join('');
      const checksums = await Promise.all(
        [new TextEncoder().encode(JSON.stringify(look)), checkpoint.scalar, checkpoint.material].map(digest),
      );
      return { maps, checksums, backend: studio.snapshot.backend };
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(offOrigin, []);
    assert.equal(result.backend, 'WebGPU');
    assert.equal(compressedRequests.length, mode === 'lossless' ? 0 : 2);
    assert.equal(!!result.maps.skin.name, mode === 'ktx2');
    assert.equal(!!result.maps.eyes.name, mode !== 'lossless');
    for (const role of ['teeth', 'normal', 'srmf']) assert.equal(result.maps[role].name, null);
    return { mode, ...result };
  } finally {
    await context.close();
  }
}

try {
  const lossless = await run('lossless');
  console.log(JSON.stringify(lossless));
  for (const mode of ['ktx2', 'corrupt']) {
    const report = await run(mode);
    assert.deepEqual(report.checksums, lossless.checksums);
    for (const role of Object.keys(lossless.maps)) {
      assert.equal(report.maps[role].colorSpace, lossless.maps[role].colorSpace);
      assert.equal(report.maps[role].flipY, false);
    }
    console.log(JSON.stringify(report));
  }
} finally {
  await browser.close();
}
