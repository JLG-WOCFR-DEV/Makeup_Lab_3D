// skin-uv1-repair-v1 (lot 6) : qualification dans le vrai studio, bundle figé, profil jetable (aucun IndexedDB de
// l'utilisateur), Chrome for Testing sans écran. Pour chaque moteur : nouvelle étude en v0.24, triangles fautifs de
// l'UV de peinture réellement chargé (lidUV, raccord alaire inactif puis actif), retour au bit près vers une étude
// historique, gros plans avant/après sur le même journal (smoky v0.21 puis sa copie marquée v0.24), annuler/rétablir
// exacts contre le rejeu complet, et aller-retour de projet.
// Usage : FACE=makeup-neutral OUT=output/lot6-uv1/drive node scripts/paint-uv-repair-drive.mjs <url> [webgpu|cpu|webgl …]
import { selectEngines } from './proof-engines.mjs';
import { createRequire } from 'node:module';
import { homedir, loadavg } from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { paintMesh, orientationOf, faults } from './paint-uv-repair/mesh-faults.mjs';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const [url, ...variants] = process.argv.slice(2),
  out = process.env.OUT ?? 'output/lot6-uv1/drive',
  face = process.env.FACE ?? 'makeup-neutral';
await mkdir(out, { recursive: true });
const query = { webgpu: '', cpu: 'paint=cpu', webgl: 'backend=webgl' };
const smoky = JSON.parse(await readFile('apps/web-studio/src/assets/style-examples/smoky.look.json', 'utf8'));
const mapped = { ...smoky, schemaVersion: '0.24.0', shadeSwaps: [], paintMapping: { model: 'skin-uv1-repair-v1' } };
const decode = b64 => {
  const bytes = Buffer.from(b64, 'base64');
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
};
/** Triangles fautifs de l'UV de peinture lu par le picking : triangles dont les trois sommets ont lidUV dans [0, 1]². */
function measure({ lid, index, index16, position }) {
  const L = new Float32Array(decode(lid)),
    I = Uint32Array.from(index16 ? new Uint16Array(decode(index)) : new Uint32Array(decode(index))),
    Pp = new Float32Array(decode(position)),
    count = Pp.length / 3;
  const uv = new Float32Array(count * 2),
    valid = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    uv[i * 2] = L[i * 4];
    uv[i * 2 + 1] = L[i * 4 + 1];
    valid[i] = L[i * 4] >= 0 && L[i * 4] <= 1 && L[i * 4 + 1] >= 0 && L[i * 4 + 1] <= 1 ? 1 : 0;
  }
  const mesh = paintMesh({ position: Pp, index: I }, { uv, valid }),
    P = mesh.nodes.map(n => n.p),
    Q = mesh.nodes.map(n => n.uv),
    pn = mesh.nodes.map(n => n.pnode);
  const f = faults(P, Q, mesh.faces, pn, orientationOf(P, Q, mesh.faces));
  return { triangles: mesh.faces.length, flipped: f.flipped.size, overlapping: f.overlapping.size, faulty: f.all.size };
}
const report = { url, face, load: loadavg()[0], variants: {} };
let failed = false;
for (const variant of variants.length ? variants : selectEngines(['webgpu', 'cpu', 'webgl'], '', v => v)) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
  });
  const result = (report.variants[variant] = { errors: [] });
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
    await context.addInitScript(face => localStorage.setItem('makeup-lab.face.v1', face), face);
    const page = await context.newPage();
    page.on('pageerror', e => result.errors.push(String(e).slice(0, 300)));
    const address = new URL(url);
    address.searchParams.set('step', 'makeup');
    for (const part of query[variant].split('&').filter(Boolean)) {
      const [k, v] = part.split('=');
      address.searchParams.set(k, v);
    }
    await page.goto(address.href);
    await page.waitForFunction(
      () => window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.snapshot.completingStartup,
      null,
      { timeout: 300000 },
    );
    await page.evaluate(() => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const b64 = a => {
        let s = '';
        const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
        for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
        return btoa(s);
      };
      window.__lot6 = {
        wait,
        calm: async () => {
          const lab = window.__makeupLab;
          for (
            let i = 0;
            i < 2000 && (!lab.canMutate() || lab.snapshot.preparingShaders || lab.diagnostics().gpuInspectionPending);
            i++
          )
            await wait(20);
        },
        read: () => {
          const g = window.__makeupLab.surface.paintMesh.geometry;
          return {
            lid: b64(g.getAttribute('lidUV').array),
            index: b64(g.index.array),
            index16: g.index.array instanceof Uint16Array,
            position: b64(g.getAttribute('position').array),
          };
        },
        hash: async () => {
          const p = await window.__makeupLab.captureProject(),
            h = async a =>
              [
                ...new Uint8Array(
                  await crypto.subtle.digest('SHA-256', new Uint8Array(a.buffer, a.byteOffset, a.byteLength)),
                ),
              ]
                .slice(0, 8)
                .map(n => n.toString(16).padStart(2, '0'))
                .join('');
          return (await h(p.checkpoint.scalar)) + (await h(p.checkpoint.material));
        },
      };
    });
    // 1. Nouvelle étude : v0.24 et correctif appliqué.
    const fresh = await page.evaluate(() => {
      const lab = window.__makeupLab;
      return {
        schemaVersion: lab.exportLook().schemaVersion,
        paintMapping: lab.snapshot.paintMapping,
        repairError: lab.surface.paintUVRepairError,
        strokes: lab.exportLook().strokes.length,
      };
    });
    result.fresh = fresh;
    result.freshFaults = measure(await page.evaluate(() => window.__lot6.read()));
    result.freshFaultsAlar = measure(
      await page.evaluate(() => {
        window.__makeupLab.surface.setSkinBoundary(true);
        const r = window.__lot6.read();
        window.__makeupLab.surface.setSkinBoundary(false);
        return r;
      }),
    );
    // 2. Même journal (smoky, avec finition de bord donc raccord alaire actif) : historique puis marqué v0.24.
    const shots = {};
    for (const [name, look] of [
      ['v0.21', smoky],
      ['v0.24', mapped],
    ]) {
      const state = await page.evaluate(async look => {
        const lab = window.__makeupLab;
        await window.__lot6.calm();
        await lab.load(look);
        await window.__lot6.calm();
        await window.__lot6.wait(1500);
        await window.__lot6.calm();
        return {
          schemaVersion: lab.exportLook().schemaVersion,
          paintMapping: lab.snapshot.paintMapping,
          strokes: lab.exportLook().strokes.length,
          error: lab.snapshot.error,
        };
      }, look);
      const arrays = await page.evaluate(() => window.__lot6.read());
      result[name] = { ...state, faults: measure(arrays), lid: arrays.lid.length };
      result[name].lidHash = (await import('node:crypto'))
        .createHash('sha256')
        .update(Buffer.from(arrays.lid, 'base64'))
        .digest('hex')
        .slice(0, 16);
      shots[name] = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          wait = window.__lot6.wait;
        const options = { hairMotion: false, jewelryMotion: false, tool: 'orbit', hairStyle: 'none' };
        for (let i = 0; i < 12; i++) {
          lab.setOptions({ ...lab.options, ...options });
          await wait(500);
          if (i > 2 && lab.snapshot.hairShown === 'none' && !lab.snapshot.hairLoading && lab.canMutate()) break;
        }
        lab.pinFaceMotion(lab.faceDirector.rest());
        await wait(800);
        lab.renderer.setAnimationLoop(null);
        await wait(200);
        const shots = {};
        let time = performance.now();
        for (const view of ['eyes', 'mouth-front', 'front']) {
          lab.view(view);
          for (let i = 0; i < 16; i++) {
            time += 17;
            lab.frame(time);
            await (lab.renderer.backend.device?.queue.onSubmittedWorkDone() ?? wait(40));
          }
          shots[view] = lab.screenshot();
        }
        lab.renderer.setAnimationLoop(t => lab.frame(t));
        return shots;
      });
      for (const [view, png] of Object.entries(shots[name]))
        await writeFile(`${out}/${face}-${variant}-${name}-${view}.png`, Buffer.from(png.split(',')[1], 'base64'));
    }
    // 3. Retour au bit près : l'étude historique rouverte retrouve exactement son lidUV.
    const back = await page.evaluate(async look => {
      const lab = window.__makeupLab;
      await window.__lot6.calm();
      await lab.load(look);
      await window.__lot6.calm();
      return lab.snapshot.paintMapping;
    }, smoky);
    const backArrays = await page.evaluate(() => window.__lot6.read());
    result.back = {
      paintMapping: back,
      lidHash: (await import('node:crypto'))
        .createHash('sha256')
        .update(Buffer.from(backArrays.lid, 'base64'))
        .digest('hex')
        .slice(0, 16),
    };
    // 4. Annuler / rétablir exacts sur l'étude v0.24, contre le rejeu complet (cache désactivé), puis projet.
    result.history = await page.evaluate(async look => {
      const lab = window.__makeupLab,
        { calm, hash } = window.__lot6;
      await calm();
      await lab.load(look);
      await calm();
      const plan = [...Array(6).fill('undo'), ...Array(3).fill('redo')],
        run = async () => {
          const list = [];
          for (const a of plan) {
            await calm();
            await lab[a]();
            await calm();
            list.push([lab.exportLook().strokes.length, lab.snapshot.paintMapping, await hash()]);
          }
          return list;
        };
      const cached = await run();
      for (let i = 0; i < 3; i++) {
        await calm();
        await lab.redo();
      }
      await calm();
      const full0 = await hash();
      lab.configureReplay({ cacheBytes: 0 });
      const full = await run();
      // Le rejeu complet finit trois gestes plus tôt : on rétablit, puis l'empreinte doit retrouver celle du cache.
      for (let i = 0; i < 3; i++) {
        await calm();
        await lab.redo();
      }
      await calm();
      const full1 = await hash();
      const project = await lab.captureProject(),
        before = await hash();
      await calm();
      await lab.loadProject({
        look: project.look,
        checkpoint: project.checkpoint,
        maskSha256: project.maskSha256,
        faceProfile: project.faceProfile,
      });
      await calm();
      return {
        cached,
        full,
        same: cached.every((step, i) => step.join() === full[i].join()) && full0 === full1,
        project: {
          schemaVersion: lab.exportLook().schemaVersion,
          paintMapping: lab.snapshot.paintMapping,
          strokes: lab.exportLook().strokes.length,
          same: before === (await hash()),
        },
      };
    }, mapped);
  } catch (error) {
    result.failure = String(error).slice(0, 800);
  } finally {
    await browser.close();
  }
  const r = result,
    ok =
      !r.failure &&
      r.fresh?.schemaVersion === '0.24.0' &&
      r.fresh.paintMapping === 'applied' &&
      r.freshFaults.faulty === 0 &&
      r.freshFaultsAlar.faulty === 0 &&
      r['v0.21']?.paintMapping === 'off' &&
      r['v0.24']?.paintMapping === 'applied' &&
      r['v0.24'].faults.faulty === 0 &&
      r.back.lidHash === r['v0.21'].lidHash &&
      r.history?.same &&
      r.history.project.same &&
      r.history.project.paintMapping === 'applied';
  r.passed = !!ok;
  if (!ok) failed = true;
  console.log(
    variant,
    JSON.stringify({
      passed: r.passed,
      fresh: r.fresh,
      freshFaults: r.freshFaults?.faulty,
      freshFaultsAlar: r.freshFaultsAlar?.faulty,
      before: r['v0.21']?.faults,
      after: r['v0.24']?.faults,
      back: r.back?.lidHash === r['v0.21']?.lidHash,
      history: r.history?.same,
      project: r.history?.project,
      failure: r.failure,
      errors: r.errors.length,
    }),
  );
}
await writeFile(`${out}/${face}-report.json`, JSON.stringify(report, null, 1));
process.exitCode = failed ? 1 : 0;
