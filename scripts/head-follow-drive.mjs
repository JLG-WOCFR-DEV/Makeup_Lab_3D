// head-follow-v1 : regard allumé d'office, et tête qui relaie les yeux en outil Rotation. Angles lus sur les globes
// déformés et sur le groupe de la tête. Chrome sans fenêtre, nombres seulement, aucune image. FACES=makeup-neutral,zuri
import { address, DESKTOP, interactive, launchStudio } from './studio-ui.mjs';
const faces = (process.env.FACES ?? 'makeup-neutral').split(',');
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${detail === '' ? '' : ` : ${detail}`}`);
};
/** Yeux dans la tête, caméra vue de la tête, tête et caméra vues du corps, en degrés. */
const read = () => {
  const lab = window.__makeupLab,
    deg = 180 / Math.PI,
    eyes = [];
  lab.surface.root.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.userData?.makeupSurface !== 'eyes') return;
    const at = mesh.geometry.getAttribute('position'),
      point = lab.camera.position.clone(),
      pairs = [],
      rest = [0, 0, 0],
      posed = [0, 0, 0];
    for (let i = 0; i < at.count; i += 2) {
      const a = [at.getX(i), at.getY(i), at.getZ(i)],
        b = mesh.getVertexPosition(i, point).toArray();
      pairs.push([a, b]);
      for (let k = 0; k < 3; k++) {
        rest[k] += a[k];
        posed[k] += b[k];
      }
    }
    let sin = 0,
      cos = 0;
    for (const [a, b] of pairs) {
      const p = a.map((v, k) => v - rest[k] / pairs.length),
        q = b.map((v, k) => v - posed[k] / pairs.length);
      sin += q[0] * p[2] - q[2] * p[0];
      cos += q[0] * p[0] + q[2] * p[2];
    }
    eyes.push(Math.atan2(sin, cos) * deg);
  });
  const camera = lab.surface.gazeAngles(lab.camera.position);
  return {
    eyes: eyes.reduce((a, b) => a + b, 0) / eyes.length,
    seen: camera.yaw,
    head: lab.headPoise.rotation.y * deg,
    body: lab.headPoise.fromHead(camera.yaw, camera.pitch).yaw,
  };
};
/** Caméra à cet angle du corps, à la même distance. */
const aim = yaw => {
  const lab = window.__makeupLab,
    { target } = lab.controls,
    d = lab.camera.position.distanceTo(target);
  let y = yaw;
  for (let i = 0; i < 8; i++) {
    const r = (y * Math.PI) / 180;
    lab.camera.position.set(target.x + d * Math.sin(r), target.y, target.z + d * Math.cos(r));
    lab.camera.lookAt(target);
    lab.camera.updateMatrixWorld(true);
    const at = lab.surface.gazeAngles(lab.camera.position);
    y += yaw - lab.headPoise.fromHead(at.yaw, at.pitch).yaw;
  }
  lab.renderRequested = true;
};
const browser = await launchStudio();
const open = async (face, saved, reduced = false) => {
  const page = await browser.newPage(DESKTOP),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ([id, value]) => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab.face.v1', id);
      if (value) localStorage.setItem('makeup-lab.face-motion.v1', JSON.stringify(value));
    },
    [face, saved],
  );
  await page.addInitScript(`window.__aim = ${aim}; window.__read = ${read};`);
  await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
  await interactive(page);
  const tool = name =>
    page.evaluate(tool => {
      const lab = window.__makeupLab;
      lab.setOptions({ ...lab.options, tool });
    }, name);
  /** La tête et le regard ne bougent plus : états lus toutes les 150 ms, jusqu'à trois lectures voisines. */
  const settled = async () => {
    let last = await page.evaluate(() => window.__read()),
      calm = 0;
    for (let i = 0; i < 60 && calm < 3; i++) {
      await page.waitForTimeout(150);
      const now = await page.evaluate(() => window.__read());
      calm = Math.abs(now.head - last.head) < 0.15 && Math.abs(now.eyes - last.eyes) < 0.4 ? calm + 1 : 0;
      last = now;
    }
    return last;
  };
  const at = async yaw => {
    await page.evaluate(yaw => window.__aim(yaw), yaw);
    await page.waitForTimeout(500);
    return settled();
  };
  return { page, errors, tool, at, settled };
};
const f = value => value.toFixed(1);
try {
  for (const face of faces) {
    const { page, errors, tool, at, settled } = await open(face, null);
    check(
      `${face} · regard allumé d'office`,
      await page.evaluate(() => window.__makeupLab.options.faceMotion.eyeContact),
    );
    // Pinceau en main : les yeux suivent, la tête non.
    await page.mouse.move(2, 2);
    const brush = await at(30);
    check(
      `${face} · pinceau en main, la tête ne suit pas`,
      Math.abs(brush.head) < 1.2 && brush.eyes > 13,
      f(brush.head),
    );
    await tool('orbit');
    const front = await at(0);
    check(`${face} · de face, tête droite`, Math.abs(front.head) < 1, f(front.head));
    for (const yaw of [24, -24]) {
      const r = await at(yaw),
        gap = Math.abs(r.eyes - r.seen);
      check(
        `${face} · caméra à ${yaw}° : tête et yeux la regardent`,
        gap <= 2 && Math.sign(r.head) === Math.sign(yaw) && Math.abs(r.head) > 8 && Math.abs(r.head) < 11,
        `tête ${f(r.head)}°, yeux ${f(r.eyes)}°, écart ${f(gap)}°`,
      );
    }
    const wide = await at(38);
    check(
      `${face} · à 38°, chacun à sa limite`,
      wide.head > 9 && wide.head < 11 && wide.eyes > 13.5 && wide.eyes < 18,
      `tête ${f(wide.head)}°, yeux ${f(wide.eyes)}°`,
    );
    const side = await at(88);
    check(`${face} · de profil, tête revenue`, Math.abs(side.head) < 1.2, f(side.head));
    // Vrai glisser : la tête tourne pendant le geste, sans attendre le relâchement.
    await at(0);
    await page.mouse.move(720, 200);
    await page.mouse.down();
    for (let i = 1; i <= 30; i++) {
      await page.mouse.move(720 - i * 3, 200);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(700);
    const drag = await page.evaluate(() => ({ ...window.__read(), orbiting: window.__makeupLab.orbiting }));
    await page.mouse.up();
    check(
      `${face} · pendant le glisser, la tête suit déjà`,
      drag.orbiting && drag.head > 3,
      `caméra ${f(drag.body)}°, tête ${f(drag.head)}°`,
    );
    // Pinceau repris et trait posé aussitôt : la tête est au centre avant le premier dépôt, puis ne bouge plus.
    await at(26);
    const spot = await page.evaluate(() => {
      const p = window.__makeupLab.screenPoint({ u: 0.3, v: 0.45 }, 'skin');
      return { x: p.x, y: p.y };
    });
    await page.evaluate(() => {
      const lab = window.__makeupLab,
        { intake } = lab,
        flush = intake.flush.bind(intake),
        log = (window.__heads = []);
      window.__strokes = lab.snapshot.strokes;
      intake.flush = deposit => {
        const out = flush(deposit);
        // Seulement une fois la pose atteinte : c'est là que le tracé se projette.
        if (!lab.poseGate && intake.pointerId !== null) log.push([lab.headPoise.rotation.y, lab.headPoise.rotation.x]);
        return out;
      };
    });
    await tool('deposit');
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    for (let i = 1; i <= 25; i++) {
      await page.mouse.move(spot.x + i, spot.y + i / 2);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await page
      .waitForFunction(() => window.__makeupLab.snapshot.strokes > window.__strokes, null, { timeout: 10_000 })
      .catch(() => {});
    const { heads, strokes } = await page.evaluate(() => ({
        heads: window.__heads,
        strokes: window.__makeupLab.snapshot.strokes - window.__strokes,
      })),
      still = heads.every(([y, x]) => y === 0 && x === 0);
    check(
      `${face} · trait posé aussitôt : tête au centre et immobile`,
      strokes > 0 && heads.length > 0 && still,
      `${strokes} trait, ${heads.length} dépôts, tête au plus ${f(Math.max(0, ...heads.map(([y]) => Math.abs(y) * 57.3)))}°`,
    );
    const back = await settled();
    check(`${face} · après le trait, la tête reste au pinceau`, Math.abs(back.head) < 5, f(back.head));
    check(`${face} · aucune erreur`, !errors.length, errors.join(' | '));
    await page.close();
  }
  // Un « non » déjà enregistré, puis mouvement réduit.
  for (const [label, saved, reduced] of [
    ['choix « non » gardé', { eyeContact: false }, false],
    ['mouvement réduit', null, true],
  ]) {
    const { page, tool, at } = await open(faces[0], saved, reduced);
    await tool('orbit');
    const r = await at(24);
    check(
      `${label} : ni les yeux ni la tête`,
      Math.abs(r.head) < 1.2 && Math.abs(r.eyes) < 6,
      `${f(r.head)}°, ${f(r.eyes)}°`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `tête et regard : ${failed} en échec` : 'tête et regard : OK');
process.exitCode = failed ? 1 : 0;
