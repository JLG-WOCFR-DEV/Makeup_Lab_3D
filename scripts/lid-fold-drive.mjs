// lid-fold-v1 à l'écran : la paupière close change et son creux sombre ne s'aggrave pas (après <= max(0,08 ; avant)), rien
// ne bouge œil ouvert, et l'option coupée rend l'image d'origine au bit près. Aucune image n'est écrite.
// Chrome sans fenêtre. PROOF_URL  FACES=tuya,aoi  PAINT=cpu  DETAIL=1 (profils)
import { address, DESKTOP, interactive, launchStudio } from './studio-ui.mjs';
const faces = (process.env.FACES ?? 'makeup-neutral,vivian,tuya,asha,zuri,ada,aera,aoi,lani').split(',');
/** Visages laissés de côté par `prepare-lid-fold.py`, faute de gain à l'écran : l'option ne doit rien y changer. */
const LEFT_OUT = ['asha', 'vivian', 'zuri'];
const helpers = () => {
  const lab = window.__makeupLab,
    canvas = lab.renderer.domElement,
    flat = document.createElement('canvas'),
    frames = n => new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())),
    pose = shut => {
      const w = new Float32Array(16);
      if (shut) w.fill(1, 0, 4);
      lab.pinFaceMotion(w);
    };
  flat.width = canvas.width;
  flat.height = canvas.height;
  const context = flat.getContext('2d', { willReadFrequently: true });
  const grab = async () => {
    // Le canevas WebGPU se vide après l'affichage : la lecture suit le rendu, dans la même image du navigateur.
    await frames(3);
    return new Promise(done =>
      requestAnimationFrame(now => {
        lab.renderRequested = true;
        lab.frame(now);
        context.clearRect(0, 0, flat.width, flat.height);
        context.drawImage(canvas, 0, 0);
        done(context.getImageData(0, 0, flat.width, flat.height));
      }),
    );
  };
  const set = async on => {
    lab.setOptions({ ...lab.options, lidFold: on ? 'lid-fold-v1' : 'off' });
    for (let i = 0; i < 200 && lab.surface.lidFold.shown !== on; i++) await frames(2);
    return lab.surface.lidFold.shown === on;
  };
  /** Part de l'image réellement peinte : une lecture vide rendrait toutes les comparaisons nulles. */
  const filled = ({ data }) => {
    let lit = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] && data[i - 1] + data[i - 2] + data[i - 3] > 12) lit++;
    return lit / (data.length / 4);
  };
  const apart = (a, b) => {
    let most = 0,
      count = 0;
    for (let i = 0; i < a.data.length; i++) {
      const d = Math.abs(a.data[i] - b.data[i]);
      if (d > most) most = d;
      if (d > 2) count++;
    }
    return [most, count];
  };
  /** Éclat linéaire le long de la paupière gauche close, 1,2 mm par case, du bord des cils vers l'arcade. */
  const profile = image => {
    const mesh = lab.surface.paintMesh,
      at = mesh.geometry.getAttribute('position'),
      uv = mesh.geometry.getAttribute('lidUV'),
      drop = new Float32Array(at.count),
      points = [],
      v = lab.camera.position.clone();
    for (let i = 0; i < at.count; i++) {
      if (uv.getX(i) < 0.5) continue;
      const rest = at.getY(i);
      mesh.getVertexPosition(i, v);
      drop[i] = rest - v.y;
      if (drop[i] > 0.45) points.push([i, v.x, v.y, v.z]);
    }
    const ahead = Math.max(...points.map(p => p[3])) - 1.2,
      visible = points.filter(p => p[3] > ahead),
      xs = visible.map(p => p[1]),
      low = Math.min(...xs),
      high = Math.max(...xs),
      box = canvas.getBoundingClientRect(),
      place = (x, y, z) => {
        const p = mesh
          .localToWorld(v.set(x, y, z))
          .clone()
          .project(lab.camera);
        return [((p.x + 1) / 2) * canvas.width, ((1 - p.y) / 2) * canvas.height];
      },
      sums = Array(14).fill(0),
      seen = Array(14).fill(0);
    void box;
    for (let k = 0.3; k <= 0.7; k += 0.05) {
      const x = low + (high - low) * k,
        near = visible.filter(p => Math.abs(p[1] - x) < 0.3),
        y = Math.min(...near.map(p => p[2])),
        z = Math.max(...near.map(p => p[3]));
      for (let mm = 1.2; mm < 18; mm += 0.2) {
        const [px, py] = place(x, y + mm / 10, z).map(Math.round),
          i = (py * image.width + px) * 4,
          c = [0, 1, 2].map(j => (image.data[i + j] / 255) ** 2.2),
          bin = Math.floor((mm - 1.2) / 1.2);
        sums[bin] += c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
        seen[bin]++;
      }
    }
    const list = sums.map((s, i) => s / seen[i]),
      top = Math.max(...list),
      p = list.map(x => x / top);
    let hollow = 0;
    for (let i = 1; i < p.length - 1; i++)
      hollow = Math.max(hollow, Math.min(Math.max(...p.slice(0, i)), Math.max(...p.slice(i + 1))) - p[i]);
    return { hollow, p };
  };
  window.__lid = { lab, frames, pose, grab, set, apart, filled, profile };
};
const browser = await launchStudio();
let failed = 0;
try {
  for (const face of faces) {
    const page = await browser.newPage(DESKTOP),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.addInitScript(id => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab.face.v1', id);
    }, face);
    await page.goto(address(`?step=makeup${process.env.PAINT ? `&paint=${process.env.PAINT}` : ''}`), {
      waitUntil: 'commit',
    });
    await interactive(page);
    await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
    await page.evaluate(helpers);
    const r = await page.evaluate(async () => {
      const { lab, frames, pose, grab, set, apart, filled, profile } = window.__lid;
      lab.camera.position.sub(lab.controls.target).multiplyScalar(0.5).add(lab.controls.target);
      lab.controls.update();
      const gain = lab.surface.paintMesh.geometry.getAttribute('lidUV'),
        first = Float32Array.from(gain.array),
        least = async before => {
          let best = [255, 1e9];
          for (let i = 0; i < 4 && best[0]; i++) {
            const now = apart(before, await grab());
            if (now[0] < best[0]) best = now;
          }
          return best;
        };
      // Rien d'autre que la paupière ne doit bouger : ni cheveux, ni bijoux, ni vie du visage.
      lab.setOptions({ ...lab.options, hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit' });
      await set(false);
      pose(false);
      await frames(60);
      const open = await grab(),
        noise = await least(open);
      pose(true);
      await frames(20);
      const shut = await grab(),
        before = profile(shut);
      const on = await set(true),
        shown = await grab(),
        after = profile(shown),
        change = apart(shut, shown);
      pose(false);
      await frames(20);
      const openOn = await least(open);
      await set(false);
      const openOff = await least(open);
      pose(true);
      await frames(20);
      const back = await least(shut);
      lab.pinFaceMotion(null);
      return {
        on,
        change,
        before,
        after,
        seen: Math.min(filled(open), filled(shut)),
        blink: apart(open, shut),
        noise,
        openOn,
        openOff,
        back,
        same: first.every((x, i) => x === gain.array[i]),
      };
    });
    const left = LEFT_OUT.includes(face),
      ok =
        r.on === !left &&
        r.seen > 0.2 &&
        r.blink[1] > 500 &&
        r.same &&
        (left ? r.change[0] <= Math.max(2, r.noise[0]) : r.change[1] > 500) &&
        r.after.hollow <= Math.max(0.08, r.before.hollow) &&
        [r.openOn, r.openOff, r.back].every(d => d[0] <= Math.max(2, r.noise[0])) &&
        !errors.length;
    if (!ok) failed++;
    console.log(
      `${ok ? '✓' : '✗'} ${face} · ${left ? "laissé de côté, image d'origine · " : ''}creux à l'écran ${r.before.hollow.toFixed(2)} → ${r.after.hollow.toFixed(2)} · œil ouvert, écart ${r.openOn} (bruit ${r.noise} ; un clignement en change ${r.blink[1]}) · option coupée ${r.openOff}, ${r.back} ${errors.join(' | ')}`,
    );
    if (!ok || process.env.DETAIL)
      for (const k of ['before', 'after']) console.log('  ', k, r[k].p.map(x => x.toFixed(2)).join(' '));
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `paupières dépliées : ${failed} en échec` : 'paupières dépliées : OK');
process.exitCode = failed ? 1 : 0;
