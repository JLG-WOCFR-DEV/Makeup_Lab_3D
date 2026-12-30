// OP-33 · Poudre sur le grain de peau (powder-grain-v1), joue en gros plan, à la distance la plus proche permise.
// Chrome sans fenêtre, nombres seulement, aucune image écrite ni montrée.
// PART=effect : une matière à la fois (nue, crème, crème poudrée, poudre), près et loin, retour exact, shaders créés.
// PART=cost   : durée d'une image 1080p en gros plan, éteint, allumé, éteint. Valable charge du Mac sous 4.
// FACES=makeup-neutral,zuri  PAINT=cpu : repli sur processeur.
// TUNE='{"relief":1}' : constantes d'essai de POWDER_GRAIN, sans toucher au fichier. LIGHT=1 : une seule matière par famille.
// BASE=fichier.json : empreintes des images réglage éteint. Écrites si le fichier manque, comparées sinon.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { address, interactive, launchStudio } from './studio-ui.mjs';

const parts = (process.env.PART ?? 'effect').split(','),
  faces = (process.env.FACES ?? 'makeup-neutral').split(','),
  paint = process.env.PAINT === 'cpu' ? 'cpu' : 'gpu',
  base = process.env.BASE,
  known = base && existsSync(base) ? JSON.parse(readFileSync(base, 'utf8')) : null,
  prints = {};
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const browser = await launchStudio();
try {
  for (const face of faces) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.addInitScript(face => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab-hair-v1', 'none');
      localStorage.setItem('makeup-lab.face.v1', face);
    }, face);
    if (process.env.TUNE)
      await page.route('**/src/skin-shading.ts*', async route => {
        const response = await route.fetch();
        let body = await response.text();
        const from = body.indexOf('POWDER_GRAIN = {'),
          to = body.indexOf('}', from);
        let own = body.slice(from, to);
        for (const [key, value] of Object.entries(JSON.parse(process.env.TUNE)))
          own = own.replace(new RegExp(`(\\b${key}: )[\\d.]+`), `$1${value}`);
        body = body.slice(0, from) + own + body.slice(to);
        console.log(`  essai · ${own.replace(/\/\*[^]*?\*\//g, '').replace(/\s+/g, ' ')}`);
        await route.fulfill({ response, body });
      });
    await page.goto(address(`?step=makeup${paint === 'cpu' ? '&paint=cpu' : ''}`), { waitUntil: 'commit' });
    await interactive(page);
    await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
    await page.evaluate(async () => {
      const lab = window.__makeupLab,
        canvas = lab.renderer.domElement,
        { device } = lab.renderer.backend,
        flat = document.createElement('canvas'),
        source = await (await fetch('/src/assets/style-examples/old-hollywood.look.json')).json();
      window.__made = 0;
      for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
        const make = device[name].bind(device);
        device[name] = (...a) => (window.__made++, make(...a));
      }
      const frames = (window.__frames = n =>
        new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())));
      const free = async () => {
        for (let i = 0; i < 3000 && (!lab.canMutate() || lab.layerJob); i++) await new Promise(r => setTimeout(r, 20));
      };
      lab.pinFaceMotion(new Float32Array(16));
      window.__set = async patch => {
        lab.setOptions({ ...lab.options, ...patch });
        await frames(4);
        while (lab.needsShaderPreparation || lab.snapshot.preparingShaders) await frames(2);
        await frames(4);
      };
      /**
       * Matières posées l'une sur l'autre : [produit, trajet]. Le trajet est celui d'un produit du style ; la crème
       * emprunte celui de la poudre, sinon le fond de teint ne passe pas sur le point mesuré. Aucune : peau nue.
       */
      window.__wear = async coats => {
        await free();
        if (coats.length) {
          const layers = [],
            strokes = [];
          // Un calque par région, même vide : le dépôt continu passe d'une région à l'autre.
          for (const [order, [product, path]] of coats.entries()) {
            const own = source.layers.filter(layer => layer.productId === path),
              named = new Map(own.map(layer => [layer.id, `${product}-${layer.region}`]));
            for (const layer of own) layers.push({ ...layer, id: named.get(layer.id), productId: product, order });
            for (const stroke of source.strokes)
              if (named.has(stroke.layerId))
                strokes.push({
                  ...stroke,
                  id: crypto.randomUUID(),
                  layerId: named.get(stroke.layerId),
                  surface: { ...stroke.surface, layerIds: stroke.surface.layerIds.map(id => named.get(id)) },
                });
          }
          await lab.load({ ...source, checkpoints: [], layers, strokes });
        } else lab.clear();
        await free();
        await frames(10);
        return lab.strokeCount;
      };
      /** Caméra devant la joue, de trois quarts, à `away` unités (14 : le plus près permis par la molette). */
      window.__cheek = async away => {
        const point = lab.surface.paintWorldPoint({ u: 0.29, v: 0.5 }, 'skin'),
          way = point.clone().set(Math.sign(point.x) * 0.55, 0, 0.83);
        lab.controls.maxDistance = Math.max(lab.controls.maxDistance, away);
        lab.controls.target.copy(point);
        lab.camera.position.copy(point).addScaledVector(way, away);
        lab.controls.update();
        lab.renderRequested = true;
        await frames(8);
      };
      // Le canevas WebGPU se vide après l'affichage : la lecture suit le rendu, dans la même image du navigateur.
      window.__grab = async () => {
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
      };
      window.__apart = (a, b) => {
        let most = 0;
        for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
        return most;
      };
      window.__print = async data =>
        [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
          .map(v => v.toString(16).padStart(2, '0'))
          .join('');
      /**
       * Carré de joue autour du point visé : clarté moyenne, et contraste du grain, soit l'écart type de la clarté
       * moins sa moyenne locale (une fenêtre de quelques pores). En niveaux sur 255.
       */
      window.__grain = data => {
        const box = canvas.getBoundingClientRect(),
          at = lab.screenPoint({ u: 0.29, v: 0.5 }, 'skin'),
          half = 110,
          near = 6,
          cx = Math.round(((at.x - box.left) / box.width) * flat.width),
          cy = Math.round(((at.y - box.top) / box.height) * flat.height),
          size = half * 2,
          light = new Float64Array(size * size);
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++) {
            const i = ((cy - half + y) * flat.width + cx - half + x) * 4;
            light[y * size + x] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          }
        let sum = 0,
          square = 0,
          count = 0;
        for (let y = near; y < size - near; y += 2)
          for (let x = near; x < size - near; x += 2) {
            let around = 0;
            for (let dy = -near; dy <= near; dy++)
              for (let dx = -near; dx <= near; dx++) around += light[(y + dy) * size + x + dx];
            const apart = light[y * size + x] - around / (2 * near + 1) ** 2;
            sum += light[y * size + x];
            square += apart * apart;
            count++;
          }
        return { light: sum / count, grain: Math.sqrt(square / count) };
      };
      /** Même carré : part de peau changée, écart moyen et 95e centile, part assombrie. */
      window.__moved = (a, b) => {
        const box = canvas.getBoundingClientRect(),
          at = lab.screenPoint({ u: 0.29, v: 0.5 }, 'skin'),
          cx = Math.round(((at.x - box.left) / box.width) * flat.width),
          cy = Math.round(((at.y - box.top) / box.height) * flat.height),
          moves = [];
        let darker = 0;
        for (let y = cy - 110; y < cy + 110; y++)
          for (let x = cx - 110; x < cx + 110; x++) {
            const i = (y * flat.width + x) * 4,
              d = 0.2126 * (b[i] - a[i]) + 0.7152 * (b[i + 1] - a[i + 1]) + 0.0722 * (b[i + 2] - a[i + 2]);
            if (Math.abs(d) < 1) continue;
            moves.push(Math.abs(d));
            if (d < 0) darker++;
          }
        moves.sort((x, y) => x - y);
        return {
          share: (moves.length / 220 ** 2) * 100,
          mean: moves.reduce((total, v) => total + v, 0) / (moves.length || 1),
          high: moves[Math.floor(moves.length * 0.95)] ?? 0,
          darker: (darker / (moves.length || 1)) * 100,
        };
      };
    });

    if (parts.includes('effect')) {
      const rows = await page.evaluate(async light => {
        const path = 'poudre-libre-transparente-free',
          CREAM = ['fond-teint-dore-free', path],
          POWDER = [path, path],
          rows = [];
        await __set({ hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit', powderGrain: 'off' });
        for (const [name, ids] of [
          ['peau nue', []],
          ['crème seule', [CREAM]],
          ['crème poudrée', [CREAM, POWDER]],
          ['poudre seule', [POWDER]],
          ['blush poudre', [['blush-rose-free', path]]],
        ].filter(([name]) => !light || /poudre seule|blush/.test(name))) {
          const strokes = await __wear(ids);
          for (const [lighting, away] of [
            ['raking', 14],
            ['softbox', 14],
            ['raking', 60],
          ].filter(([, away]) => !light || away === 14)) {
            await __set({ lighting });
            await __cheek(away);
            const off = await __grab(),
              made = window.__made;
            await __set({ powderGrain: 'powder-grain-v1' });
            const on = await __grab();
            await __set({ powderGrain: 'off' });
            const back = await __grab(),
              [a, b] = [__grain(off), __grain(on)];
            rows.push({
              name,
              strokes,
              lighting,
              away,
              most: __apart(off, on),
              back: __apart(off, back),
              made: window.__made - made,
              light: [a.light, b.light],
              grain: [a.grain, b.grain],
              ...__moved(off, on),
              print: await __print(off),
            });
          }
        }
        return rows;
      }, process.env.LIGHT === '1');
      console.log(`— ${face}, peinture ${paint}`);
      for (const row of rows) {
        prints[`${face} ${paint} ${row.name} ${row.lighting} ${row.away}`] = row.print;
        const change = (row.grain[1] / row.grain[0] - 1) * 100;
        console.log(
          `  ${row.name.padEnd(14)} ${row.lighting.padEnd(8)} ${row.away} · ${row.strokes} gestes · grain ${row.grain[0].toFixed(2)} → ${row.grain[1].toFixed(2)} (${change >= 0 ? '+' : ''}${change.toFixed(0)} %) · clarté ${row.light[0].toFixed(1)} → ${row.light[1].toFixed(1)} · ${row.share.toFixed(0)} % de peau changée, moyen ${row.mean.toFixed(1)}, haut ${row.high.toFixed(0)}, max ${row.most}, assombris ${row.darker.toFixed(0)} %`,
        );
      }
      const of = (name, away = 14) => rows.filter(row => row.name === name && row.away === away);
      say(
        rows.every(row => row.back === 0),
        `${face} · éteint : image d'origine au bit près (shaders créés par bascule : ${rows.map(row => row.made).join(' ')})`,
      );
      if (process.env.LIGHT !== '1' && (!base || known)) {
        say(
          [...of('peau nue'), ...of('crème seule'), ...of('peau nue', 60), ...of('crème seule', 60)].every(
            row => row.most <= 1,
          ),
          `${face} · sans poudre, rien ne change (arrondi d'un niveau au plus entre deux shaders)`,
        );
        say(
          rows.filter(row => row.away === 60).every(row => row.most === 0),
          `${face} · de loin (pore sous le pixel), rien ne change`,
        );
        const [powdered] = of('poudre seule'),
          [set] = of('crème poudrée');
        say(
          powdered.grain[1] > powdered.grain[0] * 1.08 && set.grain[1] > set.grain[0] * 1.03,
          `${face} · lumière rasante : le grain poudré ressort`,
        );
        say(
          rows.every(row => Math.abs(row.light[1] - row.light[0]) < 1),
          `${face} · clarté de la joue gardée à moins d'un niveau`,
        );
      }
    }

    if (parts.includes('cost')) {
      const from = loadavg()[0],
        rows = await page.evaluate(async () => {
          const lab = window.__makeupLab,
            { device } = lab.renderer.backend,
            time = async () => {
              const spent = [];
              for (let i = 0; i < 90; i++) {
                await new Promise(done => requestAnimationFrame(done));
                const start = performance.now();
                lab.renderRequested = true;
                lab.frame(start);
                await device.queue.onSubmittedWorkDone();
                if (i > 14) spent.push(performance.now() - start);
              }
              return spent.sort((a, b) => a - b)[Math.floor(spent.length / 2)];
            },
            rows = [];
          await __set({
            hairStyle: 'none',
            hairMotion: false,
            jewelryMotion: false,
            tool: 'orbit',
            lighting: 'raking',
          });
          const path = 'poudre-libre-transparente-free';
          await __wear([
            ['fond-teint-dore-free', path],
            [path, path],
          ]);
          await __cheek(14);
          for (let turn = 0; turn < 3; turn++)
            for (const model of ['off', 'powder-grain-v1', 'off']) {
              await __set({ powderGrain: model });
              rows.push(await time());
            }
          return rows;
        }),
        middle = pick => pick.sort((a, b) => a - b)[Math.floor(pick.length / 2)],
        off = middle(rows.filter((_, i) => i % 3 === 0)),
        on = middle(rows.filter((_, i) => i % 3 === 1)),
        twin = middle(rows.filter((_, i) => i % 3 === 2)),
        busy = Math.max(from, loadavg()[0]);
      console.log(
        `  coût · éteint ${off.toFixed(2)} ms · allumé ${on.toFixed(2)} ms · témoin éteint ${twin.toFixed(2)} ms · charge ${busy.toFixed(1)}`,
      );
      if (busy < 4) say(on - Math.max(off, twin) < 0.3, `${face} · coût sous 0,3 ms`);
      else console.log('  coût non qualifié : charge du Mac au-dessus de 4');
    }
    say(!errors.length, `${face} · aucune erreur ${errors.join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close();
}
if (known) {
  const shared = Object.keys(prints).filter(key => key in known);
  say(
    shared.length > 0 && shared.every(key => prints[key] === known[key]),
    `réglage éteint, ${shared.length} images identiques à celles d'avant (${shared.filter(key => prints[key] !== known[key]).join(', ') || 'aucun écart'})`,
  );
} else if (base) writeFileSync(base, JSON.stringify(prints, null, 1));
console.log(failed ? 'ÉCHEC' : 'VALIDÉ');
process.exitCode = failed ? 1 : 0;
