// Dans le navigateur : chaque texture d'origine et son jumeau WebP donnent-ils les mêmes texels, par le chemin de Three (copie
// d'image vers texture WebGPU, rgba8unorm et srgb) et par le canevas 2D (picking) ? Les textures remplacées après le premier
// visage (`previews`) passent aussi par `createImageBitmap`, comme dans skin-preview.ts. ONLY=motif filtre les fichiers. Usage : node … <url> <visage> …
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const b = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
const page = await b.newPage();
await page.goto(process.argv[2] + '/favicon.svg');
let bad = 0,
  canvas = 0,
  replaced = 0,
  n = 0;
for (const group of process.argv.slice(3)) {
  const rows = await page
    .evaluate(
      async ([group, only]) => {
        const root = `/assets/avatars/${group}/`,
          { files: index, previews = {} } = await (await fetch(root + 'lossless.v1.json')).json(),
          adapter = await navigator.gpu.requestAdapter(),
          device = await adapter.requestDevice({ requiredLimits: { maxBufferSize: 268435456 } });
        const load = src =>
          new Promise((ok, no) => {
            const i = new Image();
            i.onload = () => ok(i);
            i.onerror = no;
            i.src = src;
          });
        const hash = async a =>
          Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a)))
            .slice(0, 8)
            .map(v => v.toString(16).padStart(2, '0'))
            .join('');
        const texels = async (img, format) => {
          const { width, height } = img,
            tex = device.createTexture({
              size: [width, height],
              format,
              usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
            });
          device.queue.copyExternalImageToTexture(
            { source: img, flipY: false },
            { texture: tex, premultipliedAlpha: false },
            [width, height],
          );
          const buf = device.createBuffer({
              size: width * height * 4,
              usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
            }),
            e = device.createCommandEncoder();
          e.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: width * 4 }, [width, height]);
          device.queue.submit([e.finish()]);
          await buf.mapAsync(GPUMapMode.READ);
          const h = await hash(buf.getMappedRange().slice(0));
          buf.destroy();
          tex.destroy();
          return h;
        };
        const out = [];
        for (const [file, twin] of Object.entries(index))
          if (file.endsWith('.png') && new RegExp(only).test(file)) {
            const pair = await Promise.all([load(root + file), load(root + twin.file)]),
              row = [];
            for (const img of pair) {
              const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
              c.drawImage(img, 0, 0);
              row.push(
                [
                  await texels(img, 'rgba8unorm'),
                  await texels(img, 'rgba8unorm-srgb'),
                  await hash(c.getImageData(0, 0, img.width, img.height).data),
                ].join(),
              );
            }
            let swapped = null;
            if (previews[file]) {
              const bitmap = await createImageBitmap(await (await fetch(root + twin.file)).blob(), {
                premultiplyAlpha: 'none',
                colorSpaceConversion: 'none',
              });
              swapped = [await texels(bitmap, 'rgba8unorm'), await texels(bitmap, 'rgba8unorm-srgb')].join();
              bitmap.close();
            }
            out.push([file, row[0] === row[1], row, swapped]);
          }
        return out;
      },
      [group, process.env.ONLY ?? ''],
    )
    .catch(e => {
      console.log(group, String(e).slice(0, 300));
      bad++;
      return [];
    });
  for (const [file, ok, row, swapped] of rows) {
    n++;
    const [x, y] = row.map(v => v.split(','));
    if (swapped) replaced++;
    if (x[0] !== y[0] || x[1] !== y[1] || (swapped && swapped !== x.slice(0, 2).join())) {
      bad++;
      console.log('GPU DIFFÉRENT', group, file);
    } else if (!ok) {
      canvas++;
      console.log('canevas 2D seul', group, file);
    }
  }
  console.log(group, rows.length);
}
console.log(JSON.stringify({ textures: n, remplacees: replaced, gpuDifferentes: bad, canevasSeul: canvas }));
await b.close();
process.exitCode = bad ? 1 : 0;
