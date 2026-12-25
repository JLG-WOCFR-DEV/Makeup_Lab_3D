// Coût d'une image sur un visage réellement maquillé (exemple rejouable), bundles figés comparés en alternance.
// La boucle d'animation est arrêtée : chaque image est rendue seule puis attendue (queue.onSubmittedWorkDone), ce qui
// donne un temps par image peu sensible au débit d'affichage. Les minimums et premiers quartiles résistent à la charge
// du Mac ; les médianes non. Relève aussi la taille et le nombre de boucles des shaders, les reconstructions d'ombre
// et le temps CPU. Aucun accès IndexedDB, profil vierge.
// Usage : EXAMPLE=soft-glam SIZE=1440x900@1.5 ROUNDS=3 FRAMES=90 node scripts/perf-made-up-drive.mjs nom=url [nom=url …]
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const example = process.env.EXAMPLE ?? 'soft-glam',
  rounds = +(process.env.ROUNDS ?? 3),
  frames = +(process.env.FRAMES ?? 90);
const [size, dpr] = (process.env.SIZE ?? '1440x900@1.5').split('@'),
  [width, height] = size.split('x').map(Number);
const out = process.env.OUT ?? 'output/perf-made-up';
await mkdir(out, { recursive: true });
const variants = process.argv.slice(2).map(text => {
  const i = text.indexOf('=');
  return { name: text.slice(0, i), url: text.slice(i + 1) };
});
const results = [];
for (let round = 1; round <= rounds; round++)
  for (const variant of round % 2 ? variants : [...variants].reverse()) {
    const browser = await chromium.launch({
      headless: true,
      executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
      args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
    });
    try {
      const page = await (
        await browser.newContext({ viewport: { width, height }, deviceScaleFactor: +(dpr ?? 1) })
      ).newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(String(error).slice(0, 300)));
      await page.addInitScript(() => {
        window.__shaders = [];
        const proto = globalThis.GPUDevice?.prototype;
        if (!proto) return;
        const original = proto.createShaderModule;
        proto.createShaderModule = function (d) {
          window.__shaders.push({ label: d.label ?? '', code: d.code });
          return original.call(this, d);
        };
      });
      const started = Date.now();
      await page.goto(variant.url + (variant.url.includes('?') ? '&' : '?') + `example=${example}&step=makeup`);
      await page.waitForFunction(
        () =>
          window.__makeupLab?.snapshot?.interactive &&
          !window.__makeupLab.arriving &&
          window.__makeupLab.exportLook().strokes.length > 10,
        null,
        { timeout: 240000 },
      );
      const loadMs = Date.now() - started;
      await page.waitForTimeout(6000);
      const data = await page.evaluate(
        async ({ frames, ablate }) => {
          const lab = window.__makeupLab,
            device = lab.renderer.backend.device;
          const shadow = lab.lighting.shadowCache;
          lab.renderer.setAnimationLoop(null);
          await new Promise(r => setTimeout(r, 500));
          let time = performance.now();
          const shot = async n => {
            const total = [],
              cpu = [],
              before = shadow ? shadow.updates : null;
            for (let i = 0; i < n + 12; i++) {
              time += 1000 / 60;
              const t0 = performance.now();
              lab.frame(time);
              const t1 = performance.now();
              await device.queue.onSubmittedWorkDone();
              const t2 = performance.now();
              if (i >= 12) {
                total.push(t2 - t0);
                cpu.push(t1 - t0);
              }
            }
            const s = a => {
              a = [...a].sort((x, y) => x - y);
              return {
                min: +a[0].toFixed(2),
                q1: +a[Math.floor(a.length / 4)].toFixed(2),
                med: +a[Math.floor(a.length / 2)].toFixed(2),
                p95: +a[Math.floor(a.length * 0.95)].toFixed(2),
              };
            };
            return { total: s(total), cpu: s(cpu), shadowUpdates: shadow ? shadow.updates - before : null };
          };
          const views = {};
          for (const view of ['front', 'eyes']) {
            lab.view(view);
            await shot(10);
            views[view] = await shot(frames);
          }
          // ABLATE=1 : même vue yeux, un poste retiré à la fois, en alternance avec la référence.
          const ablations = {};
          if (ablate) {
            const settle = async () => {
              lab.renderer.setAnimationLoop(t => lab.frame(t));
              await new Promise(r => setTimeout(r, 3500));
              lab.renderer.setAnimationLoop(null);
              await new Promise(r => setTimeout(r, 200));
              time = performance.now() + 50;
            };
            const base = { ...lab.options },
              view = lab.gpu.view,
              layers = view.layers.value;
            const run = async (name, patch, enter, leave) => {
              lab.setOptions({ ...base, ...patch });
              enter?.();
              await settle();
              const a = await shot(40);
              leave?.();
              lab.setOptions(base);
              await settle();
              const b = await shot(40);
              ablations[name] = {
                sans: a.total.q1,
                avec: b.total.q1,
                gain: +(b.total.q1 - a.total.q1).toFixed(2),
                cpu: a.cpu.q1,
              };
            };
            const skin = lab.surface.mesh ?? lab.mesh;
            for (const [name, patch, enter, leave] of [
              ['rien', {}],
              [
                'calques de maquillage',
                {},
                () => {
                  view.layers.value = 0;
                },
                () => {
                  view.layers.value = layers;
                },
              ],
              ['occlusion ambiante', { ambientOcclusion: false }],
              ['cheveux', { hair: 'none' }],
              ['fibres', { hairFibres: 0 }],
              ['peau vivante (uniforme)', { skinShading: false }],
              [
                'cils',
                {},
                () =>
                  lab.surface.root.traverse(o => {
                    if (/lash/i.test(o.name) && o.visible) {
                      o.userData.wasVisible = 1;
                      o.visible = false;
                    }
                  }),
                () =>
                  lab.surface.root.traverse(o => {
                    if (o.userData.wasVisible) {
                      o.visible = true;
                      delete o.userData.wasVisible;
                    }
                  }),
              ],
              ['sourcils', { brows: 'none' }],
              ['yeux réfractifs', { eyeShading: false }],
              [
                'peau entière',
                {},
                () => {
                  skin.material.colorWrite;
                  skin.layers.set(31);
                },
                () => skin.layers.set(0),
              ],
              [
                'sans MSAA',
                {},
                () => {
                  lab.renderer._samplesSaved = lab.renderer._samples;
                  lab.renderer._samples = 0;
                },
                () => {
                  lab.renderer._samples = lab.renderer._samplesSaved;
                },
              ],
            ])
              try {
                await run(name, patch, enter, leave);
              } catch (e) {
                ablations[name] = String(e);
                lab.setOptions(base);
              }
          }
          const look = lab.exportLook();
          return {
            views,
            ablations,
            layers: look.layers.length,
            strokes: look.strokes.length,
            products: look.products.length,
            schema: look.schemaVersion,
            pixelRatio: lab.renderer.getPixelRatio(),
            canvas: [lab.renderer.domElement.width, lab.renderer.domElement.height],
            shaders: window.__shaders,
          };
        },
        { frames, ablate: !!process.env.ABLATE },
      );
      const { shaders, ...rest } = data;
      const heavy = shaders
        .map(s => ({
          label: s.label,
          kB: Math.round(s.code.length / 1024),
          loops: (s.code.match(/\bfor \(|\bloop \{|\bwhile \(/g) ?? []).length,
          storage: (s.code.match(/var<storage/g) ?? []).length,
          fragment: s.code.includes('@fragment'),
        }))
        .sort((a, b) => b.kB - a.kB)
        .slice(0, 8);
      if (round === 1) {
        const big = [...shaders]
          .filter(s => s.code.includes('@fragment'))
          .sort((a, b) => b.code.length - a.code.length)[0];
        await writeFile(`${out}/${variant.name}-skin.wgsl`, big?.code ?? '');
      }
      const result = {
        variant: variant.name,
        round,
        load: loadavg().map(v => +v.toFixed(1)),
        loadMs,
        errors,
        ...rest,
        heavy,
      };
      results.push(result);
      console.error(
        JSON.stringify({
          v: variant.name,
          round,
          load: result.load[0],
          views: rest.views,
          ablations: rest.ablations,
          layers: rest.layers,
          canvas: rest.canvas,
          errors,
        }),
      );
    } catch (error) {
      console.error('échec', variant.name, round, String(error).slice(0, 400));
    } finally {
      await browser.close();
    }
  }
await writeFile(`${out}/resultats.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results[0]?.heavy, null, 1));
