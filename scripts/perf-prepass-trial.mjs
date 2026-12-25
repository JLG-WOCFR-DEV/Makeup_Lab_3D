// Essai : coût de chaque famille d'objets dans la pré-passe d'occlusion (retirée de cette seule passe par calque de caméra).
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const b = await chromium.launch({
  headless: true,
  executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
try {
  const page = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  page.on('pageerror', e => console.log('erreur', String(e)));
  await page.goto(process.argv[2]);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.interactive &&
      !window.__makeupLab.arriving &&
      window.__makeupLab.exportLook().strokes.length > 10,
    null,
    { timeout: 240000 },
  );
  await page.waitForTimeout(6000);
  console.log(
    JSON.stringify(
      await page.evaluate(async () => {
        const lab = window.__makeupLab,
          dev = lab.renderer.backend.device,
          pre = lab.lighting.basePasses[0],
          out = { meshes: {} };
        lab.scene.traverseVisible(o => {
          if (o.isMesh) {
            const k = `${o.name || '?'}|${o.material?.constructor?.name}|${o.geometry.userData ? Object.keys(o.geometry.userData).join(',').slice(0, 60) : ''}`;
            const n = Math.min(o.geometry.drawRange.count, o.geometry.index?.count ?? 0) / 3;
            out.meshes[k] = (out.meshes[k] ?? 0) + n;
          }
        });
        const all = [];
        lab.scene.traverse(o => {
          if (o.isMesh) all.push(o);
        });
        const isFibre = o => /_hair_(fibres|baby)/.test(o.name);
        const isHair = o => o.material?.constructor?.name?.includes('Hair') || /hair/i.test(o.name);
        const mask = pre.camera.layers.constructor;
        let time = performance.now();
        lab.renderer.setAnimationLoop(null);
        const shot = async () => {
          const v = [];
          for (let i = 0; i < 60; i++) {
            time += 16.7;
            const t = performance.now();
            lab.frame(time);
            await dev.queue.onSubmittedWorkDone();
            if (i > 15) v.push(performance.now() - t);
          }
          v.sort((a, b) => a - b);
          return +v[Math.floor(v.length / 4)].toFixed(2);
        };
        let hidden = [];
        const own = lab.camera.clone(),
          original = pre.updateBefore.bind(pre);
        pre.camera = own;
        pre.updateBefore = frame => {
          own.copy(lab.camera, false);
          const was = hidden.map(o => o.visible);
          hidden.forEach(o => {
            o.visible = false;
          });
          try {
            return original(frame);
          } finally {
            hidden.forEach((o, i) => {
              o.visible = was[i];
            });
          }
        };
        for (const view of ['front', 'eyes']) {
          lab.view(view);
          await shot();
          const r = (out[view] = {});
          for (let round = 0; round < 3; round++)
            for (const [name, test] of [
              ['tout', () => false],
              ['fibres', isFibre],
              ['fibres et cils', o => isFibre(o) || /lash/.test(o.name)],
              ['cheveux entiers', o => isFibre(o) || isHair(o)],
            ]) {
              hidden = all.filter(test);
              await shot();
              (r[name] ??= []).push(await shot());
              r[name + ' n'] = hidden.length;
            }
        }
        // Image avec et sans fibres en pré-passe, même temps figé.
        for (const view of ['front', 'eyes']) {
          lab.view(view);
          const px = async h => {
            hidden = h;
            for (let i = 0; i < 30; i++) lab.frame(time);
            await dev.queue.onSubmittedWorkDone();
            const i = new Image();
            i.src = lab.screenshot();
            await i.decode();
            const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
            c.drawImage(i, 0, 0);
            return c.getImageData(0, 0, i.width, i.height).data;
          };
          const A = await px([]),
            A2 = await px([]),
            B = await px(all.filter(isFibre));
          const d = (x, y) => {
            let max = 0,
              sum = 0,
              n4 = 0,
              n16 = 0;
            for (let i = 0; i < x.length; i += 4) {
              const e = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
              max = Math.max(max, e);
              sum += e;
              n4 += e >= 4;
              n16 += e >= 16;
            }
            return { max, mean: +((sum / x.length) * 4).toFixed(3), n4, n16, total: x.length / 4 };
          };
          out['plancher ' + view] = d(A, A2);
          out['écart ' + view] = d(A, B);
        }
        out.error = lab.snapshot.error;
        return out;
      }),
      null,
      0,
    ),
  );
} finally {
  await b.close();
}
