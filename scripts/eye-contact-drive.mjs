// eye-contact-v1 : le regard suit la caméra. L'angle est lu sur les globes déformés, pas sur les poids demandés.
// Neuf visages : caméra dans la course des yeux (écart au plus 2°), au-delà (butée, puis retour devant), yeux figés sous
// le pinceau, et rien de changé option coupée. Chrome sans fenêtre, nombres seulement, aucune image.
// PROOF_URL  FACES=tuya,aoi
import { address, DESKTOP, interactive, launchStudio } from './studio-ui.mjs';
const faces = (process.env.FACES ?? 'makeup-neutral,vivian,tuya,asha,zuri,ada,aera,aoi,lani').split(',');
/** Direction réelle de chaque œil et direction de la caméra, en degrés dans le repère de la tête. */
const read = () => {
  const lab = window.__makeupLab,
    { surface } = lab,
    eyes = [];
  surface.root.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.userData?.makeupSurface !== 'eyes') return;
    const at = mesh.geometry.getAttribute('position'),
      point = lab.camera.position.clone(),
      rest = [0, 0, 0],
      posed = [0, 0, 0],
      pairs = [];
    for (let i = 0; i < at.count; i++) {
      const a = [at.getX(i), at.getY(i), at.getZ(i)],
        b = mesh.getVertexPosition(i, point).toArray();
      pairs.push([a, b]);
      for (let k = 0; k < 3; k++) {
        rest[k] += a[k] / at.count;
        posed[k] += b[k] / at.count;
      }
    }
    let ys = 0,
      yc = 0,
      ps = 0,
      pc = 0;
    for (const [a, b] of pairs) {
      const p = a.map((v, k) => v - rest[k]),
        q = b.map((v, k) => v - posed[k]);
      ys += q[0] * p[2] - q[2] * p[0];
      yc += q[0] * p[0] + q[2] * p[2];
      ps += q[1] * p[2] - q[2] * p[1];
      pc += q[1] * p[1] + q[2] * p[2];
    }
    const deg = 180 / Math.PI;
    eyes.push([Math.atan2(ys, yc) * deg, Math.atan2(ps, pc) * deg]);
  });
  return {
    eyes,
    yaw: (eyes[0][0] + eyes[1][0]) / 2,
    pitch: (eyes[0][1] + eyes[1][1]) / 2,
    camera: surface.gazeAngles(lab.camera.position),
  };
};
/** Place la caméra à cet angle des yeux, puis laisse le regard arriver. */
const aim = (yaw, pitch) => {
  const lab = window.__makeupLab,
    r = Math.PI / 180,
    { target } = lab.controls,
    d = lab.camera.position.distanceTo(target);
  // Deux passes : l'orbite tourne autour de la cible, pas autour des yeux.
  let [y, p] = [yaw, pitch];
  for (let i = 0; i < 6; i++) {
    lab.camera.position.set(
      target.x + d * Math.sin(y * r) * Math.cos(p * r),
      target.y + d * Math.sin(p * r),
      target.z + d * Math.cos(y * r) * Math.cos(p * r),
    );
    lab.camera.lookAt(target);
    lab.camera.updateMatrixWorld(true);
    const at = lab.surface.gazeAngles(lab.camera.position);
    y += yaw - at.yaw;
    p += pitch - at.pitch;
  }
  lab.renderRequested = true;
};
const open = async (browser, face, eyeContact) => {
  const page = await browser.newPage(DESKTOP),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(
    ([id, on]) => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab.face.v1', id);
      localStorage.setItem('makeup-lab.face-motion.v1', JSON.stringify({ eyeContact: on }));
    },
    [face, eyeContact],
  );
  await page.addInitScript(`window.__aim = ${aim}; window.__read = ${read};`);
  await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
  await interactive(page);
  return { page, errors };
};
const browser = await launchStudio();
let failed = 0;
try {
  for (const face of faces) {
    const { page, errors } = await open(browser, face, true),
      at = async (yaw, pitch) => {
        await page.evaluate(([y, p]) => window.__aim(y, p), [yaw, pitch]);
        await page.waitForTimeout(650);
        return page.evaluate(() => window.__read());
      };
    const near = [];
    for (const [yaw, pitch] of [
      [0, 0],
      [12, 0],
      [-12, 0],
      [0, 8],
      [0, -10],
      [9, -6],
    ])
      near.push(await at(yaw, pitch));
    const gap = Math.max(...near.map(r => Math.hypot(r.yaw - r.camera.yaw, r.pitch - r.camera.pitch))),
      edge = await at(32, 0),
      away = await at(85, 0);
    // Pointe sur la paupière : la caméra bouge, les yeux non.
    await at(6, 0);
    const lid = await page.evaluate(() => {
      const p = window.__makeupLab.screenPoint({ u: 0.35, v: 0.66 }, 'skin');
      return { x: p.x, y: p.y };
    });
    await page.mouse.move(lid.x + 3, lid.y);
    await page.mouse.move(lid.x, lid.y);
    // État lu, pas une durée : le pinceau est reconnu sur l'œil, puis l'animation a avancé avec lui.
    await page
      .waitForFunction(() => window.__makeupLab.faceZone === 'eyes' && window.__makeupLab.hovering, null, {
        timeout: 10_000,
      })
      .catch(() => {});
    await page.waitForTimeout(700);
    const held = await page.evaluate(() => [...window.__makeupLab.faceDirector.weights].slice(4, 8)),
      zone = await page.evaluate(() => window.__makeupLab.faceZone);
    await page.evaluate(() => window.__aim(-10, 0));
    await page.waitForTimeout(500);
    const still = await page.evaluate(() => [...window.__makeupLab.faceDirector.weights].slice(4, 8));
    const kept = zone === 'eyes' && held.every((v, i) => v === still[i]);
    await page.close();
    // Option coupée : regard spontané seulement, dans sa petite course.
    const off = await open(browser, face, false);
    await off.page.evaluate(() => window.__aim(16, 0));
    await off.page.waitForTimeout(500);
    const idle = await off.page.evaluate(() => window.__read()),
      contact = await off.page.evaluate(() => window.__makeupLab.faceDirector.contact);
    errors.push(...off.errors);
    await off.page.close();
    const ok =
      gap <= 2 &&
      edge.yaw > 13.5 &&
      edge.yaw < 18 &&
      Math.abs(away.yaw) < 2.5 &&
      kept &&
      Math.abs(idle.yaw) < 6 &&
      contact.x === 0 &&
      contact.y === 0 &&
      !errors.length;
    if (!ok) failed++;
    console.log(
      `${ok ? '✓' : '✗'} ${face} · écart ${gap.toFixed(1)}° · à 32° les yeux vont à ${edge.yaw.toFixed(1)}° · à 85° ${away.yaw.toFixed(1)}° · sous le pinceau ${kept ? 'figés' : `BOUGENT ${zone} ${held.map(v => v.toFixed(3))} → ${still.map(v => v.toFixed(3))}`} · coupé ${idle.yaw.toFixed(1)}° ${errors.join(' | ')}`,
    );
    if (!ok)
      console.log(
        '  ',
        near
          .map(r => `${r.yaw.toFixed(1)}/${r.pitch.toFixed(1)}←${r.camera.yaw.toFixed(1)}/${r.camera.pitch.toFixed(1)}`)
          .join('  '),
      );
  }
} finally {
  await browser.close();
}
console.log(failed ? `contact visuel : ${failed} en échec` : 'contact visuel : OK');
process.exitCode = failed ? 1 : 0;
