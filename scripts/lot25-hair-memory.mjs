// Allocation et format de la texture native, masque de picking, et repli en cas de jumeau altéré.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFile, mkdir } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const results = [];
try {
  for (const mode of ['original', 'ktx2', 'corrupt']) {
    const page = await browser.newPage();
    try {
      if (mode === 'corrupt') await page.route('**/attribute.*.ktx2', route => route.fulfill({ body: 'corrompu' }));
      const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5523/');
      if (mode !== 'original') url.searchParams.set('hairTextures', 'ktx2');
      await page.goto(url.href);
      await page.waitForFunction(
        () => window.__makeupLab?.canMutate() && window.__makeupLab.snapshot.hairShown === 'bob',
        null,
        { timeout: 120000 },
      );
      const result = await page.evaluate(async () => {
        const studio = window.__makeupLab,
          hair = studio.surface.visibleHair,
          map = hair.coverage;
        const native = studio.renderer.backend.get(map).texture;
        const mask = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', hair.coverageMask.red)), n =>
          n.toString(16).padStart(2, '0'),
        ).join('');
        const bytes = map.isCompressedTexture
          ? map.mipmaps.reduce((sum, mip) => sum + mip.data.byteLength, 0)
          : Array.from(
              { length: native.mipLevelCount },
              (_, level) => 4 * Math.max(1, native.width >> level) * Math.max(1, native.height >> level),
            ).reduce((a, b) => a + b, 0);
        return {
          backend: studio.snapshot.backend,
          width: native.width,
          height: native.height,
          format: native.format,
          levels: native.mipLevelCount,
          bytes,
          mask,
          twin: map.userData.avatarKtx2 ?? null,
        };
      });
      console.log(mode, JSON.stringify(result));
      assert.equal(!!result.twin, mode === 'ktx2');
      assert.equal(result.width, 4096);
      if (results.length) assert.equal(result.mask, results[0].mask);
      results.push({ mode, ...result });
    } finally {
      await page.close();
    }
  }
  assert.ok(results[1].bytes < results[0].bytes);
  await mkdir('output/lot25-atlas', { recursive: true });
  await writeFile('output/lot25-atlas/memoire.json', JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
