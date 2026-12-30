// OP-30 · Scènes et pose tenue (face-scenes-v1), dans le mode Shooting. Yeux lus sur les globes déformés, pas sur les
// poids. Chrome sans fenêtre, nombres seulement, aucune image. PROOF_URL  PROFILE=desktop|mobile  FACES=makeup-neutral,zuri
import { address, DESKTOP, goToStep, interactive, launchStudio, MOBILE, moreItem, profiles } from './studio-ui.mjs';
const faces = (process.env.FACES ?? 'makeup-neutral').split(',');
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${detail === '' ? '' : ` : ${detail}`}`);
};
/** Rotation réelle des yeux dans la tête, puis celle de la tête, en degrés ; poids de la peau et des paupières. */
const read = () => {
  const lab = window.__makeupLab,
    deg = 180 / Math.PI,
    angles = [];
  lab.surface.root.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.userData?.makeupSurface !== 'eyes') return;
    const at = mesh.geometry.getAttribute('position'),
      point = lab.camera.position.clone(),
      pairs = [],
      rest = [0, 0, 0],
      posed = [0, 0, 0];
    for (let i = 0; i < at.count; i += 3) {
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
    angles.push(Math.atan2(sin, cos) * deg);
  });
  const w = lab.faceDirector.weights;
  return {
    eyes: angles.reduce((a, b) => a + b, 0) / angles.length,
    head: lab.headPoise.rotation.y * deg,
    lid: Math.min(w[1], w[3]),
    smile: w[12],
    playing: !!lab.faceDirector.stageHead,
  };
};
const browser = await launchStudio();
for (const mobile of profiles())
  for (const face of faces) {
    const label = `${mobile ? 'mobile' : 'bureau'}, ${face}`,
      page = await browser.newPage(mobile ? MOBILE : DESKTOP),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.addInitScript(id => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab.face.v1', id);
    }, face);
    // Mouvement réduit : aucune micro-vie, donc un repos exact et comparable.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(`window.__read = ${read};`);
    page.setDefaultTimeout(8000);
    await page.goto(address());
    await interactive(page);
    const weights = () => page.evaluate(() => [...window.__makeupLab.faceDirector.weights].map(v => v + 0)),
      zero = async () => (await weights()).every(v => v === 0),
      looked = () =>
        page.evaluate(() => {
          const { snapshot } = window.__makeupLab;
          return JSON.stringify([snapshot.strokes, snapshot.faceProfile, snapshot.canUndo]);
        });
    check(
      `${label} · module absent au démarrage`,
      !(await page.evaluate(() => performance.getEntriesByType('resource').some(e => e.name.includes('face-scenes')))),
    );
    await goToStep(page, 'Lèvres');
    await page.waitForFunction(() => window.__makeupLab.options.tool !== 'orbit');
    const study = await looked();
    if (mobile) {
      const close = page.getByRole('button', { name: 'Fermer les réglages' });
      if (await close.isVisible()) await close.click();
      await (await moreItem(page, 'Shooting')).click();
    } else {
      await page.keyboard.press('ControlOrMeta+k');
      await page.locator('.command-palette input').fill('Mode Shooting');
      await page.locator('.command-palette input').press('Enter');
    }
    const card = page.locator('.shooting-card');
    await card.waitFor();
    await page.waitForTimeout(600);
    const small = await card.evaluate(root =>
        [...root.querySelectorAll('button, input[type=range], select')]
          .filter(node => node.checkVisibility() && node.getBoundingClientRect().height < 43.5)
          .map(node => node.textContent || node.type),
      ),
      box = await card.boundingBox();
    check(`${label} · cibles de 44 px`, !small.length, small.join());
    // Les yeux et la bouche se voient à côté du panneau.
    const seen = await page.evaluate(() =>
      [
        { u: 0.35, v: 0.66 },
        { u: 0.65, v: 0.66 },
        { u: 0.5, v: 0.36 },
      ].map(uv => {
        const p = window.__makeupLab.screenPoint(uv, 'skin');
        return document.elementFromPoint(p.x, p.y) instanceof HTMLCanvasElement;
      }),
    );
    check(`${label} · yeux et bouche dégagés`, seen.every(Boolean), `${seen} · panneau ${Math.round(box.height)} px`);

    /**
     * Relève la scène à chaque image, jusqu'à sa fin. Le temps est celui du visage (`faceClock`) : il avance de 50 ms au
     * plus par image, une scène dure donc plus longtemps sur un Mac chargé. Limite : 12 s de ce temps-là.
     */
    const play = async name => {
      const button = card.getByRole('button', { name, exact: true });
      await page.evaluate(() => {
        window.__seen = [];
        const clock = window.__makeupLab.faceClock,
          start = (window.__sceneStart = clock.seconds),
          tick = () => {
            const frame = window.__read();
            if (frame.playing) window.__seen.push({ t: (clock.seconds - start) * 1000, ...frame });
            window.__tick = requestAnimationFrame(tick);
          };
        tick();
      });
      await button.click();
      await page.waitForFunction(() => window.__makeupLab.faceDirector.stageHead);
      const pressed = await button.getAttribute('aria-pressed');
      const ended = await page.waitForFunction(
        () => {
          const { faceDirector, faceClock } = window.__makeupLab;
          return !faceDirector.stageHead ? 'finie' : faceClock.seconds - window.__sceneStart > 12 && 'trop longue';
        },
        null,
        { timeout: 90_000 },
      );
      if ((await ended.jsonValue()) !== 'finie') throw new Error(`« ${name} » joue encore après 12 s de scène`);
      await page.waitForTimeout(150);
      const released = await button.getAttribute('aria-pressed');
      return {
        frames: await page.evaluate(() => {
          cancelAnimationFrame(window.__tick);
          return window.__seen;
        }),
        button: pressed === 'true' && released === 'false',
      };
    };
    const around = await play('Sourire et regarder autour'),
      f = around.frames,
      // Premier grand regard : instant où les yeux, puis la tête, ont fait 4°.
      eyesAt = f.find(s => s.eyes > 4)?.t,
      headAt = f.find(s => s.head > 4)?.t,
      gazes = f.map(s => s.eyes + s.head);
    check(
      `${label} · les yeux partent avant la tête`,
      headAt - eyesAt > 80,
      `${Math.round(headAt - eyesAt)} ms, ${f.length} images`,
    );
    check(
      `${label} · regard des deux côtés`,
      Math.max(...gazes) > 20 && Math.min(...gazes) < -16,
      `${Math.max(...gazes).toFixed(1)}° / ${Math.min(...gazes).toFixed(1)}°`,
    );
    check(`${label} · clignements`, f.filter((s, i) => s.lid > 0.7 && !(f[i - 1]?.lid > 0.7)).length >= 3);
    check(`${label} · sourire franc`, Math.max(...f.map(s => s.smile)) > 0.8);
    check(`${label} · bouton allumé puis éteint`, around.button);
    check(
      `${label} · retour exact au repos`,
      (await zero()) && Math.abs((await page.evaluate(() => window.__read())).head) < 0.01,
    );
    if (face === faces[0]) {
      const mirror = await play('Se découvrir au miroir'),
        held = mirror.frames.filter(s => s.lid < 0.05 && Math.abs(s.head) > 10).map(s => Math.abs(s.eyes + s.head));
      check(
        `${label} · au miroir, le regard tient pendant que la tête tourne`,
        held.length > 20 && Math.max(...held) < 3,
        `écart ${Math.max(...held).toFixed(1)}°`,
      );
      check(`${label} · Écouter va au bout`, (await play('Écouter')).button && (await zero()));
    }

    // Pose tenue : curseurs, photo, pinceau, relâcher.
    const slide = (name, value) =>
        card.getByRole('slider', { name }).evaluate((input, v) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }, String(value)),
      reach = (index, value) =>
        page
          .waitForFunction(([i, v]) => Math.abs(window.__makeupLab.faceDirector.weights[i] - v) < 1e-6, [index, value])
          .then(
            () => true,
            () => false,
          );
    await slide('Sourire', 0.5);
    await slide('Regard de côté', 0.5);
    check(`${label} · sourire et regard tenus`, (await reach(12, 0.5)) && (await reach(6, 0.5)));
    const side = await page.evaluate(() => window.__read().eyes);
    check(`${label} · les yeux vont vers la droite de l'écran`, side > 6 && side < 10, `${side.toFixed(1)}°`);
    const pose = JSON.stringify(await weights());
    await page.evaluate(() => window.__makeupLab.captureLookImages('photo').then(c => (window.__shot = c.width)));
    check(`${label} · la photo garde la pose`, JSON.stringify(await weights()) === pose);
    await page.waitForTimeout(400);
    check(`${label} · la pose tient`, JSON.stringify(await weights()) === pose);
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('b');
    await page.waitForFunction(() => window.__makeupLab.faceDirector.weights.every(v => v + 0 === 0)).catch(() => {});
    check(`${label} · le pinceau rend le visage au repos`, await zero());
    check(`${label} · et le panneau le dit`, await card.getByText('Un pinceau est en main').isVisible());
    await page.keyboard.press('r');
    check(`${label} · Rotation rend la pose`, (await reach(12, 0.5)) && JSON.stringify(await weights()) === pose);
    // Pinceau repris et posé aussitôt : le trait part du visage au repos.
    const lips = await page.evaluate(() => {
        const found = [];
        for (let y = innerHeight * 0.1; y < innerHeight * 0.8; y += 8)
          for (let x = innerWidth * 0.25; x < innerWidth * 0.75; x += 8)
            if (
              document.elementFromPoint(x, y) instanceof HTMLCanvasElement &&
              window.__makeupLab.regionAtScreen(x, y)?.region === 'lowerLip'
            )
              found.push([x, y]);
        const middle = k => found.reduce((sum, p) => sum + p[k], 0) / found.length;
        return { x: middle(0), y: middle(1), size: found.length };
      }),
      count = await page.evaluate(() => window.__makeupLab.snapshot.strokes);
    await page.keyboard.press('b');
    await page.waitForFunction(() => window.__makeupLab.options.tool === 'deposit');
    await page.mouse.move(lips.x - 6, lips.y);
    await page.mouse.down();
    await page.mouse.move(lips.x + 6, lips.y, { steps: 6 });
    await page.waitForTimeout(350);
    check(
      `${label} · trait posé sur le visage au repos`,
      await zero(),
      JSON.stringify((await weights()).filter(Boolean)),
    );
    await page.mouse.up();
    await page.waitForFunction(n => window.__makeupLab.snapshot.strokes > n, count).catch(() => {});
    const after = await page.evaluate(() => window.__makeupLab.snapshot.strokes);
    check(`${label} · et enregistré`, after > count, `${count} → ${after}, ${lips.size} points de lèvre`);
    await page.evaluate(() => window.__makeupLab.undo());
    await page.waitForFunction(n => window.__makeupLab.snapshot.strokes === n, count);
    await page.keyboard.press('r');
    await reach(12, 0.5);
    await card.getByRole('button', { name: 'Relâcher la pose' }).click();
    await page.waitForFunction(() => window.__makeupLab.faceDirector.weights.every(v => v + 0 === 0)).catch(() => {});
    check(`${label} · relâchée, repos exact`, await zero());
    await slide('Sourcils levés', 1);
    await reach(11, 1);
    await card.getByRole('button', { name: 'Fermer' }).click();
    check(`${label} · fermer rend le repos`, await zero());
    check(`${label} · étude inchangée`, JSON.parse(await looked())[0] === JSON.parse(study)[0]);
    check(`${label} · aucune erreur`, !errors.length, errors.join(' | '));
    await page.close();
  }
await browser.close();
if (failed) {
  console.error(`${failed} contrôle(s) en échec`);
  process.exit(1);
}
