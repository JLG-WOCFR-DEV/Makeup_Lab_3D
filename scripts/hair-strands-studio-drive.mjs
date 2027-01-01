// OP-14 dans le studio : l'option « Vraies mèches » vue par ses effets, en nombres seulement (aucune image écrite).
// Prérequis : serveur Vite via Portly (PROOF_URL) et scripts/prepare-epic-strands.mjs.
// PART=round,motion,jewels,picking,shape,fallback,app,setting,faces,drawn,back,nape  FACES=makeup-neutral,aera…  STYLES=bob,waves…  DRAWN=atelier-curly-crop
// MODES=strands,cards : rendus contrôlés par PART=motion.
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.env.PROOF_URL ?? 'http://127.0.0.1:5194',
  list = (name, fallback) => (process.env[name] ?? fallback).split(',');
const parts = list('PART', 'round,motion,picking,shape,fallback,app,setting'),
  styles = list('STYLES', 'bob,long-straight'),
  // Coupe dessinée ici contrôlée par PART=drawn.
  drawnStyle = process.env.DRAWN ?? 'atelier-ponytail',
  modes = list('MODES', 'strands,cards'),
  faces = list('FACES', 'makeup-neutral,aera');
/** Cheveux tout attachés : rien ne pend, donc rien ne plie avec la tête ni ne touche une boucle d'oreille. */
const TIED = new Set(['atelier-low-bun', 'atelier-french-twist']);
/**
 * Lobe dégagé : la boucle pend devant la chevelure, elle n'a rien à écarter. Le contrôle l'exige : aucun point de mèche
 * dans le métal, aucun pixel changé, aucun appui. Une coupe inscrite à tort échoue donc.
 */
const CLEAR_LOBE = new Set([
  ...TIED,
  'atelier-afro',
  'atelier-ponytail',
  'atelier-pixie',
  'atelier-curly-crop',
  'atelier-textured-crop',
]);
/**
 * Lobe frôlé : le haut de l'oreille est couvert, la grande créole passe au ras des pointes. Les mèches s'écartent d'un
 * ou deux millimètres sans jamais entrer dans le métal : le bijou n'a donc aucun appui, avant ou après la coupe.
 */
const BRUSHED_LOBE = new Set(['atelier-mullet', 'atelier-bixie']),
  BRUSHED = 2;
/**
 * Coupe courte : aucune mèche n'a plus de 60 mm libres au-delà de son dernier appui sur la peau. L'écart suit la
 * longueur libre (pendule) : 3 mm n'y ont pas de sens. Critère validé par l’utilisateur le 25 décembre : 1 % de cette longueur au moins.
 */
const SHORT = 60,
  SHORT_SHARE = 0.01;
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
let expected = false;
page.on('pageerror', e => errors.push(String(e.message).slice(0, 300)));
page.on(
  'console',
  m => m.type() === 'error' && !m.text().startsWith('Failed to load') && errors.push(m.text().slice(0, 400)),
);
page.on('response', r => {
  if (r.status() >= 400 && !r.url().endsWith('favicon.ico') && !expected) errors.push(`${r.status()} ${r.url()}`);
});
let failed = 0;
/** Un studio occupé refuse le changement de visage sans erreur : attendre, puis vérifier. */
const openFace = async id => {
  const shown = await page.evaluate(async face => {
    const { studio, internal } = window.__strands;
    for (let i = 0; i < 400 && !studio.canMutate(); i++) await new Promise(r => setTimeout(r, 50));
    if (internal.surface.metahumanFace !== face) await studio.switchAvatar('metahuman', face);
    return internal.surface.metahumanFace;
  }, id);
  if (shown !== id) throw Error(`Visage refusé : ${id}, ${shown} affiché`);
};
const line = (name, value) =>
  console.log(
    name,
    JSON.stringify(value, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v)),
  );
const check = (name, ok, value) => {
  if (!ok) failed++;
  line(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}`, value ?? null);
};
try {
  await page.goto(`${base}/@fs${process.cwd()}/scripts/hair-strands-proof.html`);
  await page.waitForFunction(() => window.__strands, null, { timeout: 60_000 });
  await page.evaluate(() => window.__strands.ready);
  // Scène figée, le GPU change parfois 1 à 100 valeurs d'une image à l'autre (rubans à la même profondeur). L'égalité
  // reste exigée au bit près, entre deux prises parmi quelques-unes : un vrai écart y est toutes les fois.
  await page.evaluate(() => {
    window.__takes = async (grab, count = 3) => {
      const list = [];
      for (let i = 0; i < count; i++) list.push(await grab());
      return list;
    };
    window.__apart = async (delta, before, grab, most = 5) => {
      let least = Infinity;
      for (let i = 0; i < most && least; i++) {
        const now = await grab();
        for (const one of before) least = Math.min(least, delta(one, now));
      }
      return least;
    };
  });
  if (parts.includes('round'))
    for (const style of styles) {
      const r = await page.evaluate(async id => {
        const lab = window.__strands,
          { internal } = lab;
        await lab.show({ mode: 'cards', style: id });
        lab.view('three');
        lab.hold(true, [900, 900]);
        const grab = async () => {
          await lab.pixels();
          return (await lab.pixels()).data.slice();
        };
        const delta = (a, b) => a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 0 ? 1 : 0), 0);
        const first = await grab(),
          again = await grab();
        await lab.show({ mode: 'strands' });
        const started = internal.surface.visibleHair.strandStats;
        const strands = await grab(),
          repeat = await grab();
        // Le pinceau est arrêté par les cartes, qui restent cachées : même touche dans les deux rendus.
        await lab.show({ mode: 'cards' });
        const back = await grab();
        lab.hold(false);
        return {
          noise: delta(first, again),
          strands: delta(first, strands),
          repeat: delta(strands, repeat),
          back: delta(first, back),
          stats: started,
          scalp: internal.surface.lastScalp,
        };
      }, style);
      check(`${style} : retour aux cartes identique`, r.back === 0 && r.noise === 0 && r.repeat === 0, r);
      check(`${style} : les mèches changent l'image`, r.strands > 50_000, r.strands);
    }
  if (parts.includes('motion'))
    for (const [style, mode] of styles.flatMap(style => modes.map(mode => [style, mode]))) {
      const r = await page.evaluate(
        async ([id, mode]) => {
          const lab = window.__strands,
            { internal } = lab;
          await lab.show({ mode, style: id });
          lab.view('three');
          lab.hold(true, [900, 900]);
          const hair = internal.surface.visibleHair,
            grab = async () => {
              await lab.pixels();
              return (await lab.pixels()).data.slice();
            };
          const delta = (a, b) => {
            let n = 0;
            for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 8) n++;
            return n;
          };
          hair.resetMotion();
          const rest = await window.__takes(grab),
            same = before => window.__apart(delta, before, grab),
            motion = hair.strandsShown ? hair.strandMotion : hair.cardMotion.motion,
            head = { angularVelocityY: 0, pitch: 0, roll: 0 };
          hair.physics.breeze = 1;
          // Les guides se calculent hors du fil de rendu, à la première demande.
          for (let i = 0; i < 400 && !motion.dynamics && !motion.stats.error; i++) {
            hair.stepPhysics(1 / 60, head, null);
            await new Promise(r => setTimeout(r, 25));
          }
          if (!motion.dynamics) return { error: motion.stats.error || 'guides absents' };
          hair.resetMotion();
          const ready = await same(rest);
          let peak = 0,
            cost = 0;
          // La tête tourne de 25° en un tiers de seconde.
          for (let f = 0; f < 24; f++) {
            head.angularVelocityY = f < 20 ? 1.3 * (Math.PI / 2) * Math.sin((Math.PI * f) / 20) : 0;
            hair.stepPhysics(1 / 60, head, null);
            peak = Math.max(peak, motion.dynamics.stats.maximum);
            cost += motion.dynamics.stats.stepMs / 24;
          }
          const bentPixels = await same(rest),
            still = await same(await window.__takes(grab));
          hair.resetMotion();
          const back = await same(rest);
          lab.hold(false);
          return {
            bentPixels,
            still,
            ready,
            back,
            peakMillimetres: peak * 1000,
            freeMillimetres: motion.dynamics.rig.free.reduce((most, value) => Math.max(most, value), 0) * 1000,
            stepMs: cost,
            ...motion.stats,
          };
        },
        [style, mode],
      );
      const exact = r.still === 0 && r.ready === 0 && r.back === 0;
      if (TIED.has(style))
        check(
          `${style} (${mode}) : la masse attachée tourne d'un bloc puis repos exact`,
          exact && r.guides > 0 && r.peakMillimetres > 0 && r.peakMillimetres < 1,
          r,
        );
      else if (r.freeMillimetres < SHORT)
        check(
          `${style} (${mode}) : coupe courte, plie selon sa longueur libre puis repos exact`,
          r.bentPixels > 0 && exact && r.peakMillimetres > r.freeMillimetres * SHORT_SHARE,
          r,
        );
      else
        check(
          `${style} (${mode}) : la chevelure suit la tête puis repos exact`,
          r.bentPixels > 500 && exact && r.peakMillimetres > 3,
          r,
        );
    }
  // Bijoux : les longueurs libres sortent toutes du métal (près de sa racine, une mèche tenue n'en sort qu'en partie),
  // y compris sur une coupe refaite au salon.
  if (parts.includes('jewels'))
    for (const style of list('STYLES', 'long-straight,atelier-bob')) {
      const r = await page.evaluate(async id => {
        const lab = window.__strands,
          { internal } = lab,
          wait = ms => new Promise(r => setTimeout(r, ms)),
          wear = async kind => {
            const slots = kind ? { leftLobe1: kind, rightLobe1: kind } : {};
            lab.override({ jewelry: { model: 'face-jewelry-v2', metal: 'gold', size: 1, individual: {}, slots } });
            for (let i = 0; i < 200 && internal.surface.jewelry.count !== (kind ? 2 : 0); i++) await wait(50);
            await wait(100);
          };
        await wear(null);
        await lab.show({ mode: 'strands', style: id });
        const hair = internal.surface.visibleHair,
          { buffer } = hair.strandMotion;
        for (let i = 0; i < 400 && !hair.strandMotion.dynamics && !hair.strandMotion.stats.error; i++) {
          hair.strandMotion.prepare();
          await wait(25);
        }
        const grab = async () => {
            await lab.pixels();
            return (await lab.pixels()).data.slice();
          },
          delta = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);
        /** Points de mèche dans le métal, avant puis après l'écart du shader (hair-bodies-v1), et le plus grand écart. */
        const inside = () => {
          const { points } = hair.strandHair.set,
            guide = hair.strandHair.mesh.geometry.getAttribute('hairGuide'),
            out = { before: 0, after: 0, free: 0, most: 0 };
          for (let i = 0; i < points.length; i += 3) {
            const p = [points[i], points[i + 1], points[i + 2]],
              mobility = guide.getW((i / 3) * 2);
            for (let b = 0; b < buffer.bodyCount.value; b++) {
              const row = k => buffer.bodies[b * 4 + k],
                radius = q =>
                  Math.hypot(...[0, 1, 2].map(k => row(k).x * q[0] + row(k).y * q[1] + row(k).z * q[2] + row(k).w)),
                r = radius(p);
              if (r >= 2.4) continue;
              const M = [0, 1, 2].map(k => [row(k).x, row(k).y, row(k).z]),
                dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2],
                q = M.map((m, k) => dot(m, p) + row(k).w),
                goal = r + (1 - r / 2.4) ** 2,
                bias = Math.max(0, 1 - r),
                lean = [q[0] + row(3).x * bias, q[1] + row(3).y * bias, q[2] + row(3).z * bias],
                along = [0, 1, 2].map(k => M[0][k] * lean[0] + M[1][k] * lean[1] + M[2][k] * lean[2]),
                e = M.map(m => dot(m, along)),
                size = Math.max(dot(e, e), 1e-12),
                half = dot(q, e) / size,
                run = (Math.sqrt(Math.max(0, half ** 2 + (goal ** 2 - r ** 2) / size)) - half) * mobility;
              if (r < 1) out.before++;
              along.forEach((v, k) => (p[k] += v * run));
              out.most = Math.max(out.most, Math.hypot(...along) * run * 1000);
              if (r < 1 && radius(p) < 1) {
                out.after++;
                if (mobility > 0.99) out.free++;
              }
            }
          }
          return out;
        };
        lab.view('left');
        lab.hold(true, [700, 700]);
        const bare = await window.__takes(grab);
        lab.hold(false);
        const worn = {};
        // L'effet se mesure bijou par bijou : une perle peut pendre dans le vide là où la créole touche.
        // De profil, des côtés épais cachent toute la boucle : la vue de face montre alors les mèches écartées.
        const seen = {};
        for (const kind of ['large-hoop', 'atelier-pearl-chain']) {
          await wear(kind);
          worn[kind] = { ...inside(), bodies: buffer.bodyCount.value };
          lab.hold(true, [700, 700]);
          for (const view of ['left', 'front']) {
            lab.view(view);
            const adorned = await window.__takes(grab),
              { value } = buffer.bodyCount;
            buffer.bodyCount.value = 0;
            hair.shadowRevision++;
            seen[`${kind}-${view}`] = await window.__apart(delta, adorned, grab);
            buffer.bodyCount.value = value;
            hair.shadowRevision++;
          }
          lab.view('left');
          lab.hold(false);
        }
        const parted = Object.values(seen).reduce((sum, count) => sum + count, 0);
        const cushion = () => Math.max(...[...internal.surface.jewelry.pieces.values()].map(p => p.cushion ?? 0));
        const long = cushion();
        // Tout couper à 4 cm, comme au salon : le bijou ne pend plus dans la chevelure.
        const { set } = hair.strandHair,
          points = [],
          starts = [0];
        for (let s = 0; s < set.count; s++) {
          let length = 0;
          for (let i = set.starts[s]; i < set.starts[s + 1]; i++) {
            const at = k => set.points[i * 3 + k];
            if (i > set.starts[s]) length += Math.hypot(...[0, 1, 2].map(k => at(k) - at(k - 3)));
            if (length > 0.04 && i > set.starts[s] + 1) break;
            points.push(at(0), at(1), at(2));
          }
          starts.push(points.length / 3);
        }
        hair.tailor({ ...set, points: Float32Array.from(points), starts: Uint32Array.from(starts) });
        internal.surface.hairTailored();
        await wait(300);
        const short = cushion();
        await wear(null);
        await internal.surface.reloadStrands();
        await lab.show({ mode: 'strands' });
        lab.hold(true, [700, 700]);
        const back = await window.__apart(delta, bare, grab);
        lab.hold(false);
        return { worn, parted, seen, cushion: { long, short }, back };
      }, style);
      const all = Object.values(r.worn);
      if (CLEAR_LOBE.has(style)) {
        check(
          `${style} : aucun cheveu dans les boucles, rien ne bouge autour d'elles`,
          all.every(w => w.bodies >= 2 && !w.before && !w.after) && !r.parted && !r.back && !r.cushion.long,
          r,
        );
        continue;
      }
      if (BRUSHED_LOBE.has(style)) {
        check(
          `${style} : la créole frôle les pointes, jamais un cheveu dans le métal`,
          all.every(w => w.bodies >= 2 && !w.before && !w.after && w.most < BRUSHED) &&
            r.parted > 0 &&
            !r.back &&
            !r.cushion.long,
          r,
        );
        continue;
      }
      check(
        `${style} : les mèches s'écartent des bijoux, et reviennent sans eux`,
        all.every(w => w.bodies >= 2 && w.free === 0 && w.after <= w.before * 0.15) && r.parted > 0 && r.back === 0,
        r,
      );
      check(`${style} : le bijou suit la coupe refaite`, r.cushion.long > 0.5 && r.cushion.short < 0.05, r.cushion);
    }
  // Le pinceau : les cartes cachées l'arrêtent toujours, sans les fibres procédurales qu'on ne voit plus.
  if (parts.includes('picking'))
    for (const style of styles) {
      const r = await page.evaluate(async id => {
        const lab = window.__strands,
          { internal } = lab,
          out = {};
        for (const mode of ['cards', 'strands']) {
          await lab.show({ mode, style: id });
          const hair = internal.surface.visibleHair,
            on = list => [...list].reduce((sum, mesh) => sum + lab.hits(mesh), 0);
          out[mode] = { cards: on(hair.cards), fibres: on(hair.fibreMeshes) };
        }
        return out;
      }, style);
      check(
        `${style} : pinceau arrêté par la coupe`,
        r.strands.cards === r.cards.cards && r.cards.cards > 0 && r.strands.fibres === 0,
        r,
      );
    }
  // Vraie application, préférence enregistrée : démarrage en mèches, puis rechargement en cartes.
  if (parts.includes('app'))
    for (const render of ['strands', 'cards']) {
      const app = await context.newPage();
      app.on('pageerror', e => errors.push(`app : ${String(e.message).slice(0, 300)}`));
      await app.addInitScript(value => {
        localStorage.setItem('makeup-lab.hair-render.v1', value);
        localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      }, render);
      await app.goto(`${base}/?layout=immersive`);
      await app.addStyleTag({ content: 'canvas { visibility: hidden !important }' });
      const started = Date.now();
      await app.waitForFunction(
        () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
        null,
        { timeout: 60_000 },
      );
      check(
        `application en ${render}`,
        (await app.evaluate(() => window.__makeupLab.diagnostics().hairRender)) === render,
        await app.evaluate(ms => {
          const d = window.__makeupLab.diagnostics();
          return { ms, shown: d.hairShown, render: d.hairRender, fibres: d.hairFibreCount, error: d.error };
        }, Date.now() - started),
      );
      await app.close();
    }
  // Réglage « Cheveux · Rendu » de l'interface, aller et retour, puis le repli CPU de la peinture.
  if (parts.includes('setting'))
    for (const query of ['', '&paint=cpu']) {
      const app = await context.newPage();
      app.on('pageerror', e => errors.push(`réglage : ${String(e.message).slice(0, 300)}`));
      await app.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
      await app.goto(`${base}/?layout=immersive&step=hair${query}`);
      await app.addStyleTag({ content: 'canvas { visibility: hidden !important }' });
      await app.waitForFunction(
        () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
        null,
        { timeout: 60_000 },
      );
      const seen = [];
      for (const [label, render] of [
        ['Vraies mèches', 'strands'],
        ['Cartes', 'cards'],
      ]) {
        const row = app.locator('.render-dials .dialkit-select-row', { hasText: 'Rendu' }).first();
        await row.locator('.dialkit-select-trigger').click({ timeout: 10_000 });
        await app.locator('.dialkit-select-option', { hasText: label }).first().click({ timeout: 10_000 });
        await app
          .waitForFunction(v => window.__makeupLab.diagnostics().hairRender === v, render, { timeout: 20_000 })
          .catch(() => {});
        seen.push(
          await app.evaluate(() => {
            const d = window.__makeupLab.diagnostics();
            return [d.hairRender, localStorage.getItem('makeup-lab.hair-render.v1'), d.backend, d.error];
          }),
        );
      }
      check(
        `réglage ${query || 'GPU'}`,
        seen[0][0] === 'strands' && seen[0][1] === 'strands' && seen[1][0] === 'cards' && !seen[1][3],
        seen,
      );
      await app.close();
    }
  // Racines et points par rapport à la vraie peau, sur chaque visage, cartes invisibles.
  if (parts.includes('faces'))
    for (const face of faces) {
      await openFace(face);
      for (const style of styles)
        line(
          `${face} ${style}`,
          await page.evaluate(async s => {
            await window.__strands.show({ mode: 'strands', style: s });
            return window.__strands.roots();
          }, style),
        );
      await page.evaluate(() => window.__strands.view('top75'));
      for (const style of styles)
        line(
          `  dessus ${style}`,
          await page.evaluate(async s => {
            await window.__strands.show({ mode: 'strands', style: s });
            return (await window.__strands.coverage(['top75', 'back'], true)).map(r => [
              r.view,
              r.scalpVisible.cards,
              r.scalpVisible.strands,
            ]);
          }, style),
        );
    }
  // Crâne élargi puis rétabli : les mèches suivent, puis reviennent exactement.
  if (parts.includes('shape')) {
    const r = await page.evaluate(async style => {
      const lab = window.__strands,
        { studio, internal } = lab;
      await lab.show({ mode: 'strands', style });
      const set = () => internal.surface.visibleHair.strandHair.set.points.slice(),
        rest = set();
      const apply = async change => {
        for (let i = 0; i < 100 && !studio.canMutate(); i++) await new Promise(r => setTimeout(r, 50));
        lab.reshape(change);
        await internal.surface.scalpPending;
      };
      const far = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0) * 1000;
      // Contour rond : tête plus large et moins haute, joues et mâchoire plus pleines.
      const round = { headWidth: 0.65, headHeight: -0.65, headDepth: 0.35, faceWidth: 1, jawWidth: 1, cheekVolume: 1 };
      await apply(round);
      const moved = far(rest, set()),
        gap = lab.roots();
      await apply(Object.fromEntries(Object.keys(round).map(k => [k, 0])));
      return { moved, back: far(rest, set()), gap };
    }, styles[0]);
    check('forme du visage suivie puis rétablie', r.moved > 0.2 && r.back === 0, r);
  }
  // La queue passe-t-elle sous le dos ou le t-shirt, visage par visage ?
  if (parts.includes('back'))
    for (const face of faces) {
      await openFace(face);
      for (const style of styles)
        line(
          `${face} ${style}`,
          await page.evaluate(async s => {
            await window.__strands.show({ mode: 'strands', style: s });
            return [await window.__strands.buried(false), await window.__strands.buried(true)];
          }, style),
        );
    }
  // Bande de nuque entre le crâne et le cou : rien n'y passe sous la peau.
  if (parts.includes('nape'))
    for (const face of faces) {
      await openFace(face);
      for (const style of styles) {
        const r = await page.evaluate(async s => {
          await window.__strands.show({ mode: 'strands', style: s });
          return window.__strands.nape();
        }, style);
        // Seules les coupes dessinées ici sont posées sur la nuque ; les mèches Epic suivent le crâne.
        if (style.startsWith('atelier-'))
          check(`${face} ${style} : rien sous la peau de la nuque`, r.tested > 0 && r.under === 0, r);
        else line(`${face} ${style}`, r);
      }
    }
  // Coupe dessinée ici : toujours en mèches, carte d'ombre agrandie pour elle seule, carré court inchangé après elle.
  if (parts.includes('drawn')) {
    const r = await page.evaluate(async style => {
      const lab = window.__strands,
        { internal } = lab,
        frame = () => ['left', 'right', 'bottom', 'top'].map(side => internal.keyLight.shadow.camera[side]);
      const grab = async () => {
        await lab.pixels();
        return (await lab.pixels()).data.slice();
      };
      lab.view('three');
      lab.hold(true, [900, 900]);
      await lab.show({ mode: 'cards', style: 'bob' });
      const before = await grab();
      await lab.show({ mode: 'cards', style });
      await grab();
      const hair = internal.surface.visibleHair,
        inside = frame(),
        drawn = {
          render: lab.studio.diagnostics().hairRender,
          triangles: lab.studio.diagnostics().hairTriangles,
          strands: hair.strandStats,
          volumeFromStrands: hair.volumeStrands,
          scalpFromStrands: hair.scalpStrands,
          volume: internal.surface.lastHairVolume,
        };
      await lab.show({ mode: 'cards', style: 'bob' });
      const after = await grab();
      lab.hold(false);
      return { drawn, inside, outside: frame(), changed: after.reduce((n, v, i) => n + (v !== before[i] ? 1 : 0), 0) };
    }, drawnStyle);
    check('coupe dessinée toujours en mèches', r.drawn.render === 'strands' && r.drawn.volumeFromStrands, r.drawn);
    // Une coupe courte tient dans le cadre d'origine ; une queue ou une afro en dépasse.
    const wide = [
      'atelier-ponytail',
      'atelier-afro',
      'atelier-long-layers',
      'atelier-butterfly',
      'atelier-hime',
      'atelier-hollywood',
    ].includes(drawnStyle);
    check(
      "cadre d'ombre à la taille de la coupe puis rendu",
      Math.min(...r.inside) < -16 === wide && r.outside.every(v => Math.abs(v) === 16),
      {
        inside: r.inside,
        outside: r.outside,
      },
    );
    check('carré court identique après elle', r.changed === 0, r.changed);
    const app = await context.newPage();
    app.on('pageerror', e => errors.push(`galerie : ${String(e.message).slice(0, 300)}`));
    await app.addInitScript(() => localStorage.setItem('makeup-lab.welcome.v1', 'closed'));
    await app.goto(`${base}/?layout=immersive&step=hair`);
    await app.addStyleTag({ content: 'canvas { visibility: hidden !important }' });
    await app.waitForFunction(
      () => window.__makeupLab?.diagnostics().interactive && !window.__makeupLab.arriving,
      null,
      { timeout: 60_000 },
    );
    const pick = async (id, how) => {
      const started = Date.now();
      if (how === 'reload') await app.reload();
      else await app.evaluate(v => document.querySelector(`input[name="hair-style"][value="${v}"]`).click(), id);
      await app.waitForFunction(
        v => {
          const d = window.__makeupLab?.diagnostics();
          return d?.interactive && d.hairShown === v && !d.hairLoading;
        },
        id,
        { timeout: 60_000 },
      );
      return app.evaluate(ms => {
        const d = window.__makeupLab.diagnostics();
        return { ms, shown: d.hairShown, render: d.hairRender, error: d.error ?? d.hairError };
      }, Date.now() - started);
    };
    const seen = [await pick(drawnStyle), await pick('bob'), await pick(drawnStyle), await pick(drawnStyle, 'reload')];
    const thumb = await app.evaluate(
      async style =>
        (await fetch(`/assets/avatars/makeup-neutral/hair/thumb-${style}.webp`)).headers.get('content-type'),
      drawnStyle,
    );
    check(
      'galerie, aller-retour et rechargement',
      seen.map(v => v.render).join() === 'strands,cards,strands,strands' &&
        seen.every(v => !v.error) &&
        thumb === 'image/webp',
      { seen, thumb },
    );
    await app.close();
  }
  // Coupe sans mèches : elle reste en cartes, sans erreur.
  if (parts.includes('fallback')) {
    const r = await page.evaluate(async () => {
      const lab = window.__strands,
        { studio, internal } = lab;
      studio.setOptions({ ...internal.options, hairStyle: 'long-side-waves', hairRender: 'strands' });
      for (let i = 0; i < 200; i++) {
        await new Promise(r => setTimeout(r, 50));
        const d = studio.diagnostics();
        if (!d.hairLoading && d.hairShown === 'long-side-waves' && studio.canMutate()) break;
      }
      const d = studio.diagnostics();
      return { render: d.hairRender, shown: d.hairShown, error: d.error, hairError: d.hairError };
    });
    check('coupe sans mèches en cartes', r.render === 'missing' && !r.error && !r.hairError, r);
  }
} catch (error) {
  errors.push(String(error.message).slice(0, 500));
}
check('erreurs', !errors.length, [...new Set(errors)].slice(0, 6));
await browser.close();
process.exit(failed ? 1 : 0);
