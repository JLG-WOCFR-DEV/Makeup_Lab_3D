// Usage : node scripts/bake-ring-environment.mjs <URL du Studio instrumenté> <fichier .gz de sortie>
// Le profil éphémère charge Ring light par défaut, en forçant sa génération procédurale.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const [url, output] = process.argv.slice(2);
if (!url || !output) throw Error('URL du Studio et chemin du fichier .gz requis.');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_BIN ??
    homedir() +
      '/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage();
  await page.route(/ringlight-pmrem[^/]*\.gz/, route => route.abort());
  await page.goto(url);
  await page.waitForFunction(() => window.__makeupLab?.canMutate(), null, { timeout: 120000 });
  const cube = await page.evaluate(async () => {
    const studio = window.__makeupLab,
      backend = studio.renderer.backend;
    const target = studio.lighting.environments.get('ringlight');
    const texture = backend.get(target.texture).texture,
      device = backend.device;
    if (texture.width !== 256 || texture.mipLevelCount !== 6 || texture.format !== 'rgba16float')
      throw Error('Cube PMREM incompatible.');
    const chunks = [];
    for (let mipLevel = 0; mipLevel < texture.mipLevelCount; mipLevel++) {
      const side = texture.width >> mipLevel,
        bytesPerRow = Math.ceil((side * 8) / 256) * 256;
      const buffer = device.createBuffer({
        size: 6 * side * bytesPerRow,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      try {
        const encoder = device.createCommandEncoder();
        encoder.copyTextureToBuffer({ texture, mipLevel }, { buffer, bytesPerRow, rowsPerImage: side }, [
          side,
          side,
          6,
        ]);
        device.queue.submit([encoder.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);
        const bytes = new Uint8Array(buffer.getMappedRange());
        let data = '';
        for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
        chunks.push(btoa(data));
      } finally {
        buffer.destroy();
      }
    }
    return chunks;
  });
  const bytes = Buffer.concat(cube.map(chunk => Buffer.from(chunk, 'base64')));
  assert.equal(bytes.length, 4214784);
  const compressed = gzipSync(bytes, { level: 9 });
  await writeFile(output, compressed);
  console.log(`Ring light : ${compressed.length} octets compressés.`);
} finally {
  await browser.close();
}
