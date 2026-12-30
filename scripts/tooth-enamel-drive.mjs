// OP-36 · Émail des dents (tooth-enamel-v1), pendant le sourire à dents visibles (open-smile-v1).
// Chrome sans fenêtre, nombres seulement, aucune image écrite ni montrée.
// PART=effect : trois lumières : clarté des dents gardée, reflet plus net, gencives et reste du visage inchangés ; reflet
//               qui suit la lampe ; bouche fermée ; retour exact ; shaders. Le bord des incisives, que la lèvre basse
//               couvre au sourire, se juge mâchoire ouverte : plus sombre et moins rouge.
// PART=lips   : un rouge mat puis un gloss sur les lèvres : seules les dents changent.
// PART=ui     : vrai interrupteur, bureau et mobile : masqué en Simple, allumé, éteint, retrouvé après rechargement.
// PART=cost   : durée d'une image 1080p sur la bouche, éteint, allumé, éteint. Valable charge du Mac sous 4.
// FACES=makeup-neutral,zuri  PAINT=cpu : repli sur processeur.
import { loadavg } from 'node:os';
import { DESKTOP, MOBILE, address, goToStep, interactive, launchStudio, profiles } from './studio-ui.mjs';

const parts = (process.env.PART ?? 'effect').split(','),
  faces = (process.env.FACES ?? 'makeup-neutral').split(','),
  paint = process.env.PAINT === 'cpu' ? 'cpu' : 'gpu';
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const n = (v, digits = 1) => (v ?? NaN).toFixed(digits);
const browser = await launchStudio();
try {
  for (const mobile of parts.includes('ui') ? profiles() : []) {
    const page = await (await browser.newContext(mobile ? MOBILE : DESKTOP)).newPage();
    page.setDefaultTimeout(60_000);
    await page.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
    await page.goto(address('?step=face'), { waitUntil: 'commit' });
    await interactive(page);
    await goToStep(page, 'Visage');
    const label = page.locator('.render-dials').getByText('Émail des dents', { exact: true }),
      hidden = await label.count();
    await page.getByRole('group', { name: 'Niveau des réglages' }).getByRole('button', { name: 'Avancé' }).click();
    const seen = [];
    for (const [choice, model] of [
      ['Oui', 'tooth-enamel-v1'],
      ['Non', 'off'],
      ['Oui', 'tooth-enamel-v1'],
    ]) {
      // Pendant une préparation, le panneau refuse tout réglage de rendu.
      await page.waitForFunction(() => {
        const lab = window.__makeupLab;
        return lab.canMutate() && !lab.enamelJob && !lab.needsShaderPreparation && !lab.snapshot.preparingShaders;
      });
      await label.locator('xpath=..').getByRole('radio', { name: choice }).click();
      await page.waitForFunction(model => window.__makeupLab.options.toothEnamel === model, model);
      seen.push(await page.evaluate(() => localStorage.getItem('makeup-lab.tooth-enamel.v1')));
    }
    await page.reload({ waitUntil: 'commit' });
    await interactive(page);
    await page.waitForFunction(() => window.__makeupLab.surface.enamel);
    say(
      !hidden && seen.join() === 'tooth-enamel-v1,off,tooth-enamel-v1',
      `interrupteur, ${mobile ? 'mobile' : 'bureau'} : masqué en Simple, ${seen.join(' → ')}, retrouvé après rechargement`,
    );
    await page.context().close();
  }
  for (const face of parts.some(part => part !== 'ui') ? faces : []) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', line => line.type() === 'error' && errors.push(line.text()));
    await page.addInitScript(face => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab-hair-v1', 'none');
      localStorage.setItem('makeup-lab.face.v1', face);
    }, face);
    await page.goto(address(`?step=lips${paint === 'cpu' ? '&paint=cpu' : ''}`), { waitUntil: 'commit' });
    await interactive(page);
    await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
    await page.evaluate(async root => {
      const lab = window.__makeupLab,
        canvas = lab.renderer.domElement,
        { device } = lab.renderer.backend,
        flat = document.createElement('canvas'),
        motion = await import('/src/face-motion.ts'),
        enamel = await import('/src/tooth-enamel.ts'),
        { float, normalView, vec4 } = await import('/@id/three/tsl');
      window.__made = 0;
      for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
        const make = device[name].bind(device);
        device[name] = (...a) => (window.__made++, make(...a));
      }
      const frames = (window.__frames = n =>
        new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())));
      const settle = (window.__settle = async () => {
        await frames(4);
        while (lab.enamelJob || lab.needsShaderPreparation || lab.snapshot.preparingShaders) await frames(2);
        await frames(4);
      });
      window.__enamel = enamel;
      let teeth = null;
      lab.surface.root.traverse(mesh => {
        if (mesh.isMesh && mesh.material?.userData?.makeupSurface === 'teeth') teeth = mesh;
      });
      const weights = pose => Float32Array.from(motion.FACE_CHANNELS, channel => pose[channel] ?? 0);
      window.__pose = async pose => {
        lab.pinFaceMotion(weights(pose));
        await settle();
      };
      window.__open = { jawRelax: 1 };
      window.__smile = { openSmile: 1, softSquint: 0.4 };
      window.__set = async patch => {
        lab.setOptions({ ...lab.options, ...patch });
        await settle();
      };
      await window.__set({ eyeContact: false, hairStyle: 'none', lighting: 'softbox', tool: 'orbit' });
      await window.__pose(window.__smile);
      lab.view('mouth-front');
      await settle();
      const grab = (window.__grab = async () => {
        flat.width = canvas.width;
        flat.height = canvas.height;
        const context = flat.getContext('2d', { willReadFrequently: true });
        await frames(2);
        return new Promise(done =>
          requestAnimationFrame(now => {
            lab.renderRequested = true;
            lab.frame(now);
            context.drawImage(canvas, 0, 0);
            done(context.getImageData(0, 0, flat.width, flat.height).data);
          }),
        );
      });
      // Sur un Mac chargé, une image isolée diffère parfois de quelques valeurs : une égalité se juge sur une image vue
      // deux fois, sans aucune tolérance.
      window.__still = async () => {
        const seen = [];
        while (seen.length < 8) {
          const now = await grab();
          if (seen.some(old => old.every((v, i) => v === now[i]))) return now;
          seen.push(now);
        }
        throw new Error('Aucune image identique en huit prises.');
      };
      /** La même image, dents sans reflet. */
      window.__matte = async () => {
        const { material } = teeth,
          { specularIntensity } = material;
        material.specularIntensity = 0;
        const image = await window.__still();
        material.specularIntensity = specularIntensity;
        return image;
      };
      window.__apart = (a, b) => {
        let most = 0;
        for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
        return most;
      };
      /** Pixels des dents affichées : émail, bord translucide, gencive ou langue. Lus en peignant les masques du modèle. */
      window.__zones = async () => {
        lab.surface.setToothEnamel(enamel);
        const { masks } = lab.surface.enamel,
          { material } = teeth,
          paint = async node => {
            material.outputNode = vec4(node, node, node, 1);
            material.needsUpdate = true;
            lab.needsShaderPreparation = lab.renderRequested = true;
            await settle();
            return grab();
          },
          none = await paint(float(0)),
          full = await paint(float(1)),
          whole = await paint(masks.enamel),
          edge = await paint(masks.clear),
          side = await paint(normalView.x.mul(0.5).add(0.5));
        material.outputNode = null;
        material.needsUpdate = true;
        lab.surface.setToothEnamel(lab.options.toothEnamel === 'tooth-enamel-v1' ? enamel : null);
        lab.needsShaderPreparation = lab.renderRequested = true;
        await settle();
        const out = { all: [], enamel: [], edge: [], body: [], soft: [], side: new Map() };
        for (let p = 0; p < none.length; p += 4) {
          const gap = full[p + 1] - none[p + 1];
          if (gap < 4) continue;
          out.all.push(p);
          const share = (whole[p + 1] - none[p + 1]) / gap,
            free = (edge[p + 1] - none[p + 1]) / gap;
          if (gap < 60) continue;
          if (share > 0.98) {
            out.enamel.push(p);
            // Orientation de la facette : -1 vers la gauche de l'image, 1 vers la droite.
            const at = data => window.__linear[data[p + 1]];
            out.side.set(p, ((at(side) - at(none)) / (at(full) - at(none))) * 2 - 1);
          }
          if (share > 0.98 && free > 0.85) out.edge.push(p);
          if (share > 0.98 && free < 0.02) out.body.push(p);
          if (share < 0.02) out.soft.push(p);
        }
        return out;
      };
      const linear = Float32Array.from({ length: 256 }, (_, i) =>
        i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4,
      );
      window.__linear = linear;
      const light = (window.__light = (data, p) =>
        0.2126 * linear[data[p]] + 0.7152 * linear[data[p + 1]] + 0.0722 * linear[data[p + 2]]);
      window.__star = y => (y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y);
      window.__mean = (data, list, of = light) => list.reduce((sum, p) => sum + of(data, p), 0) / list.length;
      /** Écart moyen entre deux pixels voisins : un reflet net a des bords. */
      window.__detail = (data, list) => {
        const own = new Set(list);
        let sum = 0,
          count = 0;
        for (const p of list) {
          if (!own.has(p + 4)) continue;
          sum += Math.abs(light(data, p) - light(data, p + 4));
          count++;
        }
        return sum / count;
      };
    }, process.cwd());
    const name = `${face}${paint === 'cpu' ? ' (processeur)' : ''}`;

    if (parts.includes('effect')) {
      const r = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          out = { lights: {} };
        const first = await window.__still(),
          made = window.__made,
          started = performance.now();
        await window.__set({ toothEnamel: 'tooth-enamel-v1' });
        out.ready = performance.now() - started;
        out.made = window.__made - made;
        await window.__set({ toothEnamel: 'off' });
        out.back = window.__apart(first, await window.__still());
        const zones = await window.__zones();
        out.zones = Object.fromEntries(Object.entries(zones).map(([key, list]) => [key, list.length]));
        out.masked = window.__apart(first, await window.__still());
        for (const lighting of ['softbox', 'sun', 'sidelight']) {
          await window.__set({ lighting, toothEnamel: 'off' });
          // Le soleil du préréglage est trop haut pour se refléter dans les dents : on le baisse, face au visage.
          if (lighting === 'sun') {
            lab.setDirectLight({ azimuth: 0, elevation: 20 });
            await window.__settle();
          }
          const off = await window.__still(),
            offMatte = await window.__matte();
          await window.__set({ toothEnamel: 'tooth-enamel-v1' });
          const on = await window.__still(),
            onMatte = await window.__matte(),
            inside = new Set(zones.all),
            row = (out.lights[lighting] = { soft: 0, outside: 0, spots: 0 });
          for (const p of zones.soft)
            for (let c = 0; c < 3; c++) row.soft = Math.max(row.soft, Math.abs(on[p + c] - off[p + c]));
          for (let p = 0; p < on.length; p += 4) {
            if (inside.has(p)) continue;
            const gap = Math.max(...[0, 1, 2].map(c => Math.abs(on[p + c] - off[p + c])));
            if (gap) row.spots++;
            row.outside = Math.max(row.outside, gap);
          }
          const { __mean: mean, __star: star, __detail: detail } = window;
          row.clarity = [star(mean(off, zones.enamel)), star(mean(on, zones.enamel))];
          row.whole = detail(on, zones.body) / detail(off, zones.body);
          // Reflet seul : ce que la même image perd quand les dents n'en renvoient plus. La carte de couleur s'annule.
          const shine = (data, matte) => {
            const own = new Map(zones.body.map(p => [p, window.__light(data, p) - window.__light(matte, p)])),
              all = [...own.values()].sort((a, b) => a - b);
            let edges = 0,
              count = 0;
            for (const [p, v] of own)
              if (own.has(p + 4)) {
                edges += Math.abs(v - own.get(p + 4));
                count++;
              }
            return {
              // Bords du reflet, rapportés à sa lumière : un reflet plus petit et plus net gagne, une dent plus claire non.
              sharp: edges / all.reduce((sum, v) => sum + Math.max(0, v), 0),
              detail: edges / count,
              mean: all.reduce((sum, v) => sum + v, 0) / all.length,
              top: all[Math.floor(all.length * 0.995)],
            };
          };
          const was = shine(off, offMatte),
            now = shine(on, onMatte);
          row.shine = [was, now];
          row.sharp = now.sharp / was.sharp;
          row.detail = now.detail / was.detail;
          // Contre-essai : le même émail, mais plus rugueux que l'origine, doit perdre en netteté.
          const { TOOTH_ENAMEL } = window.__enamel,
            { roughness } = TOOTH_ENAMEL;
          for (const value of [0.6, roughness]) {
            lab.surface.setToothEnamel(null);
            lab.surface.enamel = null;
            TOOTH_ENAMEL.roughness = value;
            await window.__set({ toothEnamel: 'tooth-enamel-v1' });
            await window.__settle();
            if (value !== roughness)
              row.rough = shine(await window.__still(), await window.__matte()).sharp / was.sharp;
          }
          const gaps = zones.enamel.map(p => Math.max(...[0, 1, 2].map(c => Math.abs(on[p + c] - off[p + c]))));
          gaps.sort((a, b) => a - b);
          row.gap = [gaps[gaps.length >> 1], gaps[Math.floor(gaps.length * 0.95)]];
          const top = data => {
            const all = zones.body.map(p => window.__light(data, p)).sort((a, b) => a - b);
            return all[Math.floor(all.length * 0.995)];
          };
          row.top = [top(off), top(on)];
        }
        lab.setDirectLight(null);
        await window.__pose(window.__open);
        const open = await window.__zones();
        out.edges = open.edge.length;
        for (const lighting of Object.keys(out.lights)) {
          await window.__set({ lighting, toothEnamel: 'off' });
          const off = await window.__still();
          await window.__set({ toothEnamel: 'tooth-enamel-v1' });
          const on = await window.__still(),
            row = out.lights[lighting],
            { __mean: mean, __linear: linear } = window,
            part = (data, c) => mean(data, open.edge, (d, p) => linear[d[p + c]]);
          row.edge = mean(on, open.edge) / mean(off, open.edge);
          row.red = part(on, 0) / part(off, 0);
          row.blue = part(on, 2) / part(off, 2);
        }
        await window.__pose(window.__smile);
        // Lampe à gauche, de face, à droite : les facettes qui brillent se tournent avec elle.
        await window.__set({ lighting: 'sun' });
        out.follow = [];
        out.before = [];
        for (const azimuth of [-45, 0, 45]) {
          lab.setDirectLight({ azimuth, elevation: 20 });
          await window.__settle();
          for (const [toothEnamel, list] of [
            ['off', out.before],
            ['tooth-enamel-v1', out.follow],
          ]) {
            await window.__set({ toothEnamel });
            // Les dents sont bombées une à une : le reflet passe de l'une à l'autre, et seule l'orientation des facettes
            // qui brillent dit s'il suit la lampe.
            const data = await window.__still(),
              matte = await window.__matte();
            let sum = 0,
              at = 0;
            for (const p of zones.enamel) {
              const own = Math.max(0, window.__light(data, p) - window.__light(matte, p));
              sum += own;
              at += own * zones.side.get(p);
            }
            list.push(at / sum);
          }
        }
        out.lamp = Math.sign(lab.keyLight.position.x - lab.keyLight.target.position.x);
        lab.setDirectLight(null);
        // Bouche fermée : les dents ne se voient plus, l'effet non plus.
        await window.__set({ lighting: 'softbox', toothEnamel: 'off' });
        await window.__pose({});
        const shut = await window.__still();
        await window.__set({ toothEnamel: 'tooth-enamel-v1' });
        out.closed = window.__apart(shut, await window.__still());
        await window.__set({ toothEnamel: 'off' });
        // Sourire tenu à mi-course.
        await window.__pose({ openSmile: 0.5 });
        out.played = (await window.__zones()).enamel.length;
        return out;
      });
      const { zones } = r;
      say(
        zones.enamel > 2000 && zones.soft > 0 && r.edges > 100,
        `${name} · sourire : ${zones.enamel} pixels d’émail, ${zones.soft} de gencive, ${zones.edge} de bord ; ${r.played} d’émail à mi-course ; ${r.edges} de bord mâchoire ouverte`,
      );
      for (const [id, row] of Object.entries(r.lights)) {
        const [was, now] = row.clarity;
        say(now <= was + 0.3 && now > was - 4, `${name} · ${id} : dents pas plus claires, L* ${n(was)} → ${n(now)}`);
        say(
          row.sharp > 1.05 && row.rough < 1,
          `${name} · ${id} : reflet plus net × ${n(row.sharp, 2)} (contre-essai rugueux × ${n(row.rough, 2)}), éclat ${n(row.shine[0].top, 3)} → ${n(row.shine[1].top, 3)}`,
        );
        console.log(
          `  détail moyen du reflet × ${n(row.detail, 2)}, image entière × ${n(row.whole, 2)}, écart ${row.gap.join(' / ')} sur 255 (médian, 95 %)`,
        );
        say(
          row.edge > 0.7 && row.edge < 0.97 && row.red < row.blue,
          `${name} · ${id} : bord des incisives × ${n(row.edge, 2)} (rouge ${n(row.red, 2)}, bleu ${n(row.blue, 2)})`,
        );
        say(row.soft <= 1, `${name} · ${id} : gencives et langue inchangées, écart ${row.soft}`);
        say(
          row.outside <= 1,
          `${name} · ${id} : reste du visage inchangé, écart ${row.outside} sur ${row.spots} pixels`,
        );
      }
      const [left, middle, right] = r.follow,
        way = Math.sign(right - left);
      say(
        way === r.lamp && (middle - left) * way > 0 && (right - middle) * way > 0,
        `${name} · le reflet suit la lampe : facettes ${n(left, 3)} → ${n(middle, 3)} → ${n(right, 3)} (origine ${r.before.map(x => n(x, 3)).join(' → ')})`,
      );
      say(r.closed === 0, `${name} · bouche fermée : écart ${r.closed}`);
      say(r.back === 0 && r.masked === 0, `${name} · éteint, retour au bit près : ${r.back}, ${r.masked}`);
      console.log(`  prêt en ${n(r.ready, 0)} ms, ${r.made} pipelines`);
    }
    if (parts.includes('lips')) {
      const rows = await page.evaluate(async root => {
        const lab = window.__makeupLab,
          catalog = (await import(`/@fs${root}/packages/domain/catalog/makeup-catalog.v2.json`)).default,
          { skinApplicationProduct } = await import(`/@fs${root}/packages/domain/src/skin-application.ts`),
          source = await (await fetch('/src/assets/style-examples/old-hollywood.look.json')).json(),
          layers = source.layers.filter(layer => layer.productId === 'lipstick-carmin-free'),
          ids = new Set(layers.map(layer => layer.id)),
          ready = async () => {
            while (!lab.canMutate() || lab.layerJob) await window.__frames(2);
          },
          out = [];
        for (const [name, id] of [
          ['rouge mat', 'rouge-brique-mat'],
          ['gloss', 'gloss-clear'],
        ]) {
          await window.__set({ toothEnamel: 'off', lighting: 'softbox' });
          await ready();
          await window.__pose({});
          const product = skinApplicationProduct(catalog.entries.find(entry => entry.product.id === id).product),
            productId = product.id;
          await lab.load({
            ...source,
            checkpoints: [],
            products: [...source.products.filter(entry => entry.id !== productId), product],
            brushReserves: { ...source.brushReserves, [productId]: source.brushReserves['lipstick-carmin-free'] },
            layers: layers.map(layer => ({ ...layer, productId })),
            strokes: source.strokes.filter(stroke => ids.has(stroke.layerId)),
          });
          await ready();
          await window.__pose(window.__smile);
          lab.view('mouth-front');
          await window.__settle();
          const zones = await window.__zones(),
            inside = new Set(zones.enamel),
            row = { name, strokes: lab.strokeCount, enamel: zones.enamel.length, lights: {} };
          for (const lighting of ['softbox', 'sidelight']) {
            await window.__set({ lighting, toothEnamel: 'off' });
            const off = await window.__still();
            await window.__set({ toothEnamel: 'tooth-enamel-v1' });
            const on = await window.__still(),
              all = new Set(zones.all),
              gap = { teeth: 0, lips: 0, soft: 0 };
            for (let p = 0; p < on.length; p += 4) {
              const d = Math.max(...[0, 1, 2].map(c => Math.abs(on[p + c] - off[p + c])));
              if (inside.has(p)) gap.teeth = Math.max(gap.teeth, d);
              else if (!all.has(p)) gap.lips = Math.max(gap.lips, d);
            }
            for (const p of zones.soft)
              for (let c = 0; c < 3; c++) gap.soft = Math.max(gap.soft, Math.abs(on[p + c] - off[p + c]));
            row.lights[lighting] = gap;
          }
          out.push(row);
        }
        return out;
      }, process.cwd());
      for (const row of rows)
        for (const [id, gap] of Object.entries(row.lights))
          say(
            row.strokes > 0 && row.enamel > 2000 && gap.teeth > 4 && gap.lips <= 1 && gap.soft <= 1,
            `${name} · ${row.name}, ${id} : ${row.strokes} gestes, dents ${gap.teeth}, lèvres et peau ${gap.lips}, gencives ${gap.soft}`,
          );
    }
    if (parts.includes('cost')) {
      const times = await page.evaluate(async () => {
        const lab = window.__makeupLab,
          run = async () => {
            const list = [];
            for (let i = 0; i < 60; i++) {
              const t = performance.now();
              lab.renderRequested = true;
              lab.frame(t);
              await lab.renderer.backend.device.queue.onSubmittedWorkDone();
              list.push(performance.now() - t);
            }
            return list.sort((a, b) => a - b)[30];
          },
          out = [];
        await window.__pose(window.__smile);
        for (const toothEnamel of ['off', 'tooth-enamel-v1', 'off']) {
          await window.__set({ toothEnamel });
          out.push(await run());
        }
        return out;
      });
      console.log(`  coût : ${times.map(t => n(t, 2)).join(' / ')} ms, charge ${n(loadavg()[0])}`);
    }
    say(!errors.length, `${name} · aucune erreur ${errors.slice(0, 3).join(' | ').slice(0, 400)}`);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `${failed} échec(s)` : 'Tout est vert.');
if (failed) process.exitCode = 1;
