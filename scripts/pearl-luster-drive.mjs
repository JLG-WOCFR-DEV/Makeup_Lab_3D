// OP-22 · Nacre des perles (pearl-luster-v1), dans le vrai studio. Chrome sans fenêtre, nombres seulement.
// PARTS : perle de boucle d'oreille, perle posée sur la peau, retour exact, retour après changement de bijou.
// FACES=makeup-neutral,zuri
import { address, interactive, launchStudio } from './studio-ui.mjs';

const browser = await launchStudio();
let failed = 0;
const say = (ok, name, value = '') => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', name, value);
};
try {
  for (const face of (process.env.FACES ?? 'makeup-neutral').split(',')) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => message.type() === 'error' && errors.push(message.text().slice(0, 200)));
    await page.addInitScript(face => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab-hair-v1', 'none');
      localStorage.setItem('makeup-lab.face.v1', face);
    }, face);
    await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
    await interactive(page);
    await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
    say(
      await page.evaluate(() => !window.__makeupLab.pearl && !performance.getEntriesByName('pearl-luster').length),
      `${face} · éteinte au départ, rien n'est chargé`,
    );
    const report = await page.evaluate(async () => {
      const lab = window.__makeupLab,
        canvas = lab.renderer.domElement,
        { device } = lab.renderer.backend,
        flat = document.createElement('canvas'),
        frames = n => new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())),
        wait = ms => new Promise(done => setTimeout(done, ms));
      let made = 0;
      for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
        const make = device[name].bind(device);
        device[name] = (...a) => (made++, make(...a));
      }
      lab.pinFaceMotion(new Float32Array(16));
      const set = async patch => {
          lab.setOptions({ ...lab.options, ...patch });
          await frames(3);
          for (let i = 0; i < 1500 && lab.pearlJob; i++) await wait(20);
          await frames(3);
          while (lab.needsShaderPreparation || lab.snapshot.preparingShaders) await frames(2);
          await frames(4);
        },
        grab = async () => {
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
        },
        /** L'image une fois posée : deux prises de suite identiques. Sur un Mac chargé, la première peut arriver trop tôt. */
        still = async () => {
          let last = await grab();
          for (let i = 0; i < 20; i++) {
            const next = await grab();
            if (!apart(last, next)) break;
            last = next;
          }
          return last;
        },
        apart = (a, b) => a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0),
        /** Disque de la perle à l'écran, en pixels du canevas. */
        disc = (centre, radius) => {
          const { camera } = lab,
            at = centre.clone().project(camera),
            side = centre
              .clone()
              .addScaledVector(centre.clone().set(1, 0, 0).applyQuaternion(camera.quaternion), radius)
              .project(camera);
          return {
            x: ((at.x + 1) / 2) * flat.width,
            y: ((1 - at.y) / 2) * flat.height,
            r: (Math.abs(side.x - at.x) / 2) * flat.width,
          };
        },
        /** Couleur moyenne au cœur et au bord, avant et après, et part du changement hors de la perle. */
        read = (before, after, { x, y, r }) => {
          const rings = { coeur: [0, 0.4], bord: [0.75, 0.95] },
            out = {};
          let inside = 0,
            outside = 0;
          for (const name in rings) out[name] = { before: [0, 0, 0], after: [0, 0, 0], n: 0 };
          for (let i = 0; i < before.length; i += 4) {
            const px = (i / 4) % flat.width,
              py = Math.floor(i / 4 / flat.width),
              far = Math.hypot(px + 0.5 - x, py + 0.5 - y) / r,
              moved = Math.max(...[0, 1, 2].map(k => Math.abs(after[i + k] - before[i + k])));
            if (far < 1.15) inside += moved;
            else if (moved > 1) outside++;
            for (const name in rings)
              // Une perle posée est une demi-sphère : la peau, elle, ne change pas et ne compte pas.
              if (moved && far >= rings[name][0] && far < rings[name][1]) {
                out[name].n++;
                for (let k = 0; k < 3; k++) {
                  out[name].before[k] += before[i + k];
                  out[name].after[k] += after[i + k];
                }
              }
          }
          for (const name in rings)
            for (const key of ['before', 'after']) out[name][key] = out[name][key].map(v => v / out[name].n);
          return { ...out, r: Math.round(r), inside: inside > 0, outside };
        },
        trial = async place => {
          const base = await still(),
            from = made;
          await set({ pearlLuster: 'pearl-luster-v1' });
          const first = made - from,
            shown = await still();
          await set({ pearlLuster: 'off' });
          const back = await still(),
            again = made;
          await set({ pearlLuster: 'pearl-luster-v1' });
          const twin = await still();
          await set({ pearlLuster: 'off' });
          return {
            ...read(base, shown, place()),
            back: apart(base, back),
            same: apart(shown, twin),
            first,
            more: made - again,
          };
        };
      await set({
        hairMotion: false,
        jewelryMotion: false,
        tool: 'orbit',
        jewelry: {
          model: 'face-jewelry-v2',
          metal: 'gold',
          size: 1.2,
          slots: { rightLobe1: 'atelier-pearl-chain', leftLobe1: 'atelier-pearl-chain' },
        },
      });
      const bead = () => {
        let found = null;
        lab.surface.root.traverse(o => o.name === 'pearl_rightLobe1' && (found = o));
        return found;
      };
      for (let i = 0; i < 500 && !bead(); i++) await wait(20);
      const place = () => {
        const mesh = bead(),
          roles = mesh.geometry.userData.jewelryRoles,
          position = mesh.geometry.getAttribute('position'),
          group = mesh.geometry.groups.find(entry => roles[entry.materialIndex] === 'pearl'),
          at = i => mesh.position.clone().fromBufferAttribute(position, mesh.geometry.index?.getX(i) ?? i),
          low = at(group.start),
          high = low.clone();
        for (let i = group.start; i < group.start + group.count; i++) {
          low.min(at(i));
          high.max(at(i));
        }
        mesh.updateWorldMatrix(true, false);
        const centre = low.clone().add(high).multiplyScalar(0.5),
          radius = ((high.x - low.x) / 2) * mesh.matrixWorld.getMaxScaleOnAxis();
        return { centre: mesh.localToWorld(centre), radius };
      };
      // Caméra devant la perle, à quelques diamètres.
      const near = async ({ centre, radius }, way) => {
        lab.controls.target.copy(centre);
        lab.camera.position.copy(centre).addScaledVector(way, radius * 9);
        lab.controls.update();
        await frames(6);
      };
      const jewel = place();
      await near(jewel, jewel.centre.clone().set(-0.55, 0.05, 0.85).normalize());
      const rows = [];
      for (const lighting of ['softbox', 'raking']) {
        await set({ lighting });
        await wait(300);
        const spot = place();
        rows.push({ name: `boucle, ${lighting}`, ...(await trial(() => disc(spot.centre, spot.radius))) });
      }
      // La nacre suit un bijou posé après elle.
      await set({ pearlLuster: 'pearl-luster-v1' });
      const { jewelry } = lab.options;
      await set({ jewelry: { ...jewelry, slots: {} } });
      await set({ jewelry });
      for (let i = 0; i < 500 && !bead(); i++) await wait(20);
      const follows = [bead().material].flat().includes(lab.pearl);
      await set({ pearlLuster: 'off' });
      const leaves = ![bead().material].flat().includes(lab.pearl);

      // Perle posée sur la joue.
      await set({ lighting: 'softbox', jewelry: { ...jewelry, slots: {} } });
      const refusal = lab.placeFaceGem({ u: 0.33, v: 0.5 }, { kind: 'pearl', size: 'L' });
      for (let i = 0; i < 500 && !lab.fxScene?.gemCount; i++) await wait(20);
      await frames(4);
      // Une seule perle posée : sa sphère englobante donne son centre et son rayon à l'écran.
      const stone = lab.fxScene.gems.meshes.get('pearl');
      stone.computeBoundingSphere();
      stone.updateWorldMatrix(true, false);
      const { center: gem, radius: size } = stone.boundingSphere.clone().applyMatrix4(stone.matrixWorld);
      await near({ centre: gem, radius: size }, gem.clone().set(-0.6, 0, 0.8).normalize());
      await wait(300);
      rows.push({ name: 'joue, softbox', refusal, ...(await trial(() => disc(gem, size))) });
      return { rows, follows, leaves };
    });
    for (const row of report.rows) {
      const tone = ([r, g, b]) => [r, g, b].map(Math.round).join(' ');
      console.log(
        `  ${row.name} · rayon ${row.r} px · cœur ${tone(row.coeur.before)} → ${tone(row.coeur.after)} · bord ${tone(row.bord.before)} → ${tone(row.bord.after)} · shaders ${row.first} puis ${row.more}`,
      );
      say(row.inside && row.r > 12, `${face}, ${row.name} : la perle change`);
      // Rose de face, vert au bord : le vert rapporté au rouge monte du cœur au bord, plus que sans la nacre.
      const slide = key => row.bord[key][1] / row.bord[key][0] - row.coeur[key][1] / row.coeur[key][0];
      say(
        slide('after') - slide('before') > 0.015,
        `${face}, ${row.name} : la teinte glisse du rose au vert`,
        `${slide('before').toFixed(3)} → ${slide('after').toFixed(3)}`,
      );
      say(row.outside === 0, `${face}, ${row.name} : rien d'autre ne change`, row.outside);
      say(row.back === 0, `${face}, ${row.name} : éteinte, image d'origine au bit près`, row.back);
      say(row.same === 0 && row.more === 0, `${face}, ${row.name} : rallumée, même image sans shader de plus`);
    }
    say(report.follows && report.leaves, `${face} · un bijou reposé prend puis rend la nacre`);
    say(!errors.length, `${face} · aucune erreur`, errors);
    await page.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
