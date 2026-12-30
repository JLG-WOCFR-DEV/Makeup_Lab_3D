// OP-29, points 3 et 4. Chrome sans fenêtre, nombres seulement : aucune image écrite ni regardée.
// place   : les ombres du visage tombent là où un lancer de rayons sur le maillage les attend, la peau éclairée ne bouge
//           pas, pas de points isolés, et l'option éteinte rend l'image d'origine au bit près.
// touch   : Douceur élargit la pénombre, Débouchage éclaire ou assombrit le côté opposé, sans shader créé en glissant.
// sources : une source seule ou retirée dans le guide, puis le studio retrouve son image.
// start   : option gardée d'une visite à l'autre : le studio s'ouvre avec, sans erreur, et se replie sur l'image d'origine.
// cost    : coût de l'ombre en gros plan 1080p.
// FACE=makeup-neutral  PART=place,touch,sources,start,cost
import { loadavg } from 'node:os';
import { address, DESKTOP, goToStep, interactive, launchStudio } from './studio-ui.mjs';
const parts = (process.env.PART ?? 'place,touch,sources,start,cost').split(','),
  face = process.env.FACE ?? 'makeup-neutral',
  browser = await launchStudio();
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const open = async (size, step = 'makeup') => {
  const page = await browser.newPage(size),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', m => m.type() === 'error' && /TSL|WebGPU|shader/i.test(m.text()) && errors.push(m.text()));
  await page.addInitScript(face => {
    localStorage.setItem('makeup-lab.welcome.v1', 'closed');
    localStorage.setItem('makeup-lab.face.v1', face);
    localStorage.setItem('makeup-lab.lighting.v1', JSON.stringify({ preset: 'clamshell' }));
  }, face);
  await page.goto(address(`?step=${step}`), { waitUntil: 'commit' });
  await interactive(page);
  await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const lab = window.__makeupLab,
      canvas = lab.renderer.domElement,
      { device } = lab.renderer.backend,
      flat = document.createElement('canvas');
    window.__made = 0;
    for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
      const make = device[name].bind(device);
      device[name] = (...a) => (window.__made++, make(...a));
    }
    window.__frames = n => new Promise(done => (n ? requestAnimationFrame(() => __frames(n - 1).then(done)) : done()));
    lab.pinFaceMotion(new Float32Array(16));
    window.__set = async patch => {
      lab.setOptions({ ...lab.options, ...patch });
      await __frames(6);
      // Le filtre d'ombre arrive par `import()` : sous forte charge il manquait encore après six images.
      while (lab.faceShadowOn !== (lab.options.faceShadow === 'face-shadow-v1')) await __frames(2);
      while (lab.needsShaderPreparation || lab.snapshot.preparingShaders) await __frames(2);
      await __frames(8);
    };
    // Le canevas WebGPU se vide après l'affichage : la lecture suit le rendu, dans la même image du navigateur.
    window.__grab = async () => {
      flat.width = canvas.width;
      flat.height = canvas.height;
      const context = flat.getContext('2d', { willReadFrequently: true });
      await __frames(3);
      return new Promise(done =>
        requestAnimationFrame(now => {
          lab.renderRequested = true;
          lab.frame(now);
          context.drawImage(canvas, 0, 0);
          done(context.getImageData(0, 0, flat.width, flat.height).data);
        }),
      );
    };
    const linear = v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    window.__light = (data, i) =>
      0.2126 * linear(data[i]) + 0.7152 * linear(data[i + 1]) + 0.0722 * linear(data[i + 2]);
    window.__apart = (a, b) => {
      let most = 0;
      for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
      return most;
    };
  });
  return { page, errors };
};
try {
  if (parts.includes('place')) {
    const { page, errors } = await open(DESKTOP);
    const rows = await page.evaluate(async () => {
      const { sourceSpread, lightingPreset, LIGHT_TOUCH } = await import('/src/lighting.ts');
      const lab = window.__makeupLab,
        { mesh, camera, keyLight, surface } = lab,
        out = [];
      await __set({ hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit' });
      // Triangles de la peau dans le monde, sur processeur : la vérité du lancer de rayons.
      const { geometry } = mesh,
        position = geometry.attributes.position,
        { index } = geometry,
        world = new Float32Array(position.count * 3),
        m = mesh.matrixWorld.elements;
      for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        for (let k = 0; k < 3; k++) world[i * 3 + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
      }
      // Distance au premier triangle au-delà de `from`, sinon l'infini.
      const count = index.count / 3,
        tri = new Float64Array(count * 9);
      for (let t = 0; t < count; t++) {
        const [a, b, c] = [0, 1, 2].map(n => index.getX(t * 3 + n) * 3);
        for (let k = 0; k < 3; k++) {
          tri[t * 9 + k] = world[a + k];
          tri[t * 9 + 3 + k] = world[b + k] - world[a + k];
          tri[t * 9 + 6 + k] = world[c + k] - world[a + k];
        }
      }
      const cast = ([ox, oy, oz], [dx, dy, dz], from, first = false) => {
        let near = Infinity;
        for (let t = 0; t < tri.length; t += 9) {
          const ax = tri[t + 3],
            ay = tri[t + 4],
            az = tri[t + 5],
            bx = tri[t + 6],
            by = tri[t + 7],
            bz = tri[t + 8],
            px = dy * bz - dz * by,
            py = dz * bx - dx * bz,
            pz = dx * by - dy * bx,
            det = ax * px + ay * py + az * pz;
          if (Math.abs(det) < 1e-12) continue;
          const sx = ox - tri[t],
            sy = oy - tri[t + 1],
            sz = oz - tri[t + 2],
            u = (sx * px + sy * py + sz * pz) / det;
          if (u < 0 || u > 1) continue;
          const qx = sy * az - sz * ay,
            qy = sz * ax - sx * az,
            qz = sx * ay - sy * ax,
            v = (dx * qx + dy * qy + dz * qz) / det;
          if (v < 0 || u + v > 1) continue;
          const at = (bx * qx + by * qy + bz * qz) / det;
          if (at > from && at < near) {
            near = at;
            if (first) break;
          }
        }
        return near;
      };
      // Au-delà du biais du modèle : un pli plus fin que lui ne compte pas.
      const blocked = (o, d) => cast(o, d, 0.25, true) < Infinity;
      const canvas = lab.renderer.domElement,
        W = canvas.width,
        H = canvas.height;
      // La peau seule, comme le lancer de rayons : cils, sourcils et yeux n'y sont pas.
      const skinOnly = () =>
        lab.scene.traverse(o => {
          if (o.isMesh && o.receiveShadow && o !== mesh && !/tshirt/.test(o.name)) o.visible = false;
        });
      for (const lighting of ['butterfly', 'sun', 'rembrandt', 'sidelight']) {
        await __set({ lighting, faceShadow: 'off' });
        skinOnly();
        const before = await __grab();
        // La lumière principale seule, source la plus petite : ce que la carte d'ombre doit reproduire.
        lab.setLightTouch({ softness: -1, fill: 0 });
        await __frames(4);
        lab.scene.environmentIntensity = 0;
        const off = await __grab();
        lab.scene.environmentIntensity = 1;
        await __set({ faceShadow: 'face-shadow-v1' });
        skinOnly();
        lab.setLightTouch({ softness: -1, fill: 0 });
        await __frames(4);
        lab.scene.environmentIntensity = 0;
        const on = await __grab();
        lab.scene.environmentIntensity = 1;
        const toward = keyLight.getWorldPosition(new keyLight.position.constructor()).normalize(),
          d = [toward.x, toward.y, toward.z];
        // Seuil de clarté propre à chaque peau, pris sur ses points les mieux éclairés : un seuil fixe
        // écartait presque tous les points des peaux foncées, un seuil pris sur l'image lit le fond.
        const GRID = 48,
          points = [];
        for (let i = 0; i < GRID; i++)
          for (let j = 0; j < GRID; j++) {
            const at = surface.worldPoint({ u: 0.2 + (0.6 * i) / (GRID - 1), v: 0.12 + (0.72 * j) / (GRID - 1) });
            if (!at) continue;
            const p = at.clone().project(camera),
              x = Math.round(((p.x + 1) / 2) * W),
              y = Math.round(((1 - p.y) / 2) * H);
            if (x < 2 || y < 2 || x > W - 3 || y > H - 3) continue;
            const k = (y * W + x) * 4;
            points.push({ o: [at.x, at.y, at.z], k, lit: __light(off, k) });
          }
        const floor = 0.15 * points.map(p => p.lit).sort((a, b) => a - b)[Math.floor(points.length * 0.9)];
        let right = 0,
          dark = 0,
          wrongDark = 0,
          wrongLit = 0,
          tested = 0;
        for (const { o, k, lit } of points) {
          if (lit < floor) continue;
          const e = 0.12,
            seen = [
              [0, 0, 0],
              [e, 0, 0],
              [-e, 0, 0],
              [0, e, 0],
              [0, -e, 0],
            ].map(s => blocked([o[0] + s[0] + d[0] * 0.05, o[1] + s[1] + d[1] * 0.05, o[2] + s[2] + d[2] * 0.05], d));
          if (seen.some(s => s !== seen[0])) continue;
          tested++;
          const share = __light(on, k) / lit,
            hidden = seen[0];
          if (hidden) dark++;
          if (hidden === share < 0.5) right++;
          else if (hidden) wrongLit++;
          else wrongDark++;
        }
        // Points isolés : pixels assombris dont presque aucun voisin ne l'est (acné de la carte d'ombre).
        // Le lancer de rayons tranche : un détail d'une paupière peut vraiment être à l'ombre.
        const Vector = keyLight.position.constructor,
          spread = sourceSpread(lightingPreset(lighting)) / LIGHT_TOUCH.scale,
          eye = new Vector().setFromMatrixPosition(camera.matrixWorld),
          wrong = (x, y) => {
            const to = new Vector((2 * (x + 0.5)) / W - 1, 1 - (2 * (y + 0.5)) / H, 0.5)
                .unproject(camera)
                .sub(eye)
                .normalize(),
              v = [to.x, to.y, to.z],
              t = cast([eye.x, eye.y, eye.z], v, 0);
            if (t === Infinity) return true;
            const o = [0, 1, 2].map(k => [eye.x, eye.y, eye.z][k] + v[k] * t + d[k] * 0.02);
            // La source a une taille : à l'ombre d'un seul de ses bords, la peau est déjà en pénombre.
            const side = new Vector(-d[2], 0, d[0]).normalize(),
              rise = new Vector(...d).cross(side),
              aims = [
                [0, 0],
                ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]),
              ];
            return aims.every(([a, b]) => {
              const aim = new Vector(...d)
                .addScaledVector(side, a * spread)
                .addScaledVector(rise, b * spread)
                .normalize();
              return cast(o, [aim.x, aim.y, aim.z], 0.05, true) === Infinity;
            });
          };
        let shaded = 0,
          alone = 0,
          acne = 0;
        const down = i => __light(off, i) > floor && __light(on, i) < 0.8 * __light(off, i);
        for (let y = 1; y < H - 1; y++)
          for (let x = 1; x < W - 1; x++) {
            const i = (y * W + x) * 4;
            if (!down(i)) continue;
            shaded++;
            let near = 0;
            for (const s of [-4, 4, -W * 4, W * 4, -W * 4 - 4, -W * 4 + 4, W * 4 - 4, W * 4 + 4]) near += down(i + s);
            if (near < 2) {
              alone++;
              if (wrong(x, y)) acne++;
            }
          }
        lab.setLightTouch(null);
        await __set({ faceShadow: 'off' });
        skinOnly();
        out.push({
          lighting,
          tested,
          dark,
          right,
          wrongDark,
          wrongLit,
          shaded,
          alone,
          acne,
          floor,
          back: __apart(before, await __grab()),
        });
      }
      return out;
    });
    for (const r of rows)
      say(
        r.tested > 150 && r.right / r.tested >= 0.97 && r.acne / Math.max(1, r.shaded) <= 0.01 && r.back === 0,
        `${face} · ${r.lighting} : ${r.right}/${r.tested} points comme le lancer de rayons, dont ${r.dark} à l'ombre (${r.wrongDark} assombris à tort, ${r.wrongLit} oubliés) · pixels isolés ${r.alone} sur ${r.shaded}, dont ${r.acne} sans cache réel · seuil ${r.floor.toFixed(3)} · option éteinte, écart ${r.back}`,
      );
    say(rows.reduce((n, r) => n + r.dark, 0) >= 20 && !errors.length, `des ombres à vérifier ${errors.join(' | ')}`);
    await page.close();
  }
  if (parts.includes('touch')) {
    const { page, errors } = await open(DESKTOP);
    const r = await page.evaluate(async () => {
      const lab = window.__makeupLab;
      await __set({ hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit', lighting: 'butterfly' });
      const base = await __grab();
      await __set({ faceShadow: 'off' });
      const off = await __grab();
      await __set({ faceShadow: 'face-shadow-v1' });
      const start = await __grab(),
        penumbra = async softness => {
          lab.setLightTouch({ softness, fill: 0 });
          await __frames(4);
          const data = await __grab();
          let some = 0,
            part = 0;
          for (let i = 0; i < data.length; i += 4) {
            const lit = __light(off, i),
              share = lit > 0.05 ? __light(data, i) / lit : 1;
            if (share < 0.95) some++;
            if (share < 0.95 && share > 0.7) part++;
          }
          return +(part / Math.max(1, some)).toFixed(3);
        },
        soft = [await penumbra(-1), await penumbra(0), await penumbra(1)];
      lab.setLightTouch(null);
      const back = __apart(start, await __grab());
      await __set({ faceShadow: 'off', lighting: 'rembrandt' });
      // Joue à l'ombre : à droite de l'image, le long d'une grille de points de la peau.
      const canvas = lab.renderer.domElement,
        cheek = data => {
          let sum = 0,
            n = 0;
          for (let u = 0.68; u < 0.78; u += 0.01)
            for (let v = 0.4; v < 0.56; v += 0.01) {
              const p = lab.surface.worldPoint({ u, v })?.project(lab.camera);
              if (!p) continue;
              const x = Math.round(((p.x + 1) / 2) * canvas.width),
                y = Math.round(((1 - p.y) / 2) * canvas.height);
              sum += __light(data, (y * canvas.width + x) * 4);
              n++;
            }
          return sum / n;
        },
        plain = await __grab(),
        none = cheek(plain);
      lab.setLightTouch({ softness: 0, fill: 1 });
      const white = cheek(await __grab());
      lab.setLightTouch({ softness: 0, fill: -1 });
      const black = cheek(await __grab()),
        made = window.__made;
      for (let i = 0; i < 12; i++) {
        lab.setLightTouch({ softness: -1 + i / 6, fill: 1 - i / 6 });
        await __frames(2);
      }
      const created = window.__made - made;
      lab.setLightTouch(null);
      const reset = __apart(plain, await __grab());
      return { base: __apart(base, off), soft, back, none, white, black, created, reset };
    });
    say(
      r.soft[0] < r.soft[1] && r.soft[1] < r.soft[2] && r.back === 0 && r.base === 0,
      `douceur : part de l'ombre en pénombre ${r.soft.join(' → ')} · remise à zéro, écart ${r.back}`,
    );
    say(
      r.white > r.none * 1.1 && r.black < r.none && r.reset === 0 && r.created === 0 && !errors.length,
      `débouchage, joue à l'ombre : panneau noir ${r.black.toFixed(4)}, aucun ${r.none.toFixed(4)}, réflecteur ${r.white.toFixed(4)} · shaders en glissant ${r.created} · remise à zéro, écart ${r.reset} ${errors.join(' | ')}`,
    );
    await page.close();
  }
  if (parts.includes('sources')) {
    const { page, errors } = await open(DESKTOP);
    await page.addStyleTag({ content: 'canvas, .lighting-portrait { visibility: hidden !important }' });
    // Le moteur d'abord : après un aperçu à une seule source, le studio retrouve son image et ses réglages.
    const kept = await page.evaluate(async () => {
      const lab = window.__makeupLab,
        touch = { softness: 0.5, fill: 0.5 };
      await __set({ hairStyle: 'none', hairMotion: false, jewelryMotion: false, tool: 'orbit' });
      lab.setLightTouch(touch);
      await __frames(4);
      const before = await __grab(),
        [preset] = [lab.options.lighting];
      let seen = 0;
      for (const sources of [{ alone: 0 }, { without: 0 }, { alone: 1 }])
        await lab.captureLightingPreviews({
          signal: new AbortController().signal,
          presets: [preset],
          sources,
          onPreview: () => seen++,
        });
      await __frames(20);
      return {
        seen,
        preset,
        gap: __apart(before, await __grab()),
        touch: JSON.stringify(lab.lighting.lightTouch) === JSON.stringify(touch),
      };
    });
    say(
      kept.seen === 3 && kept.preset === 'clamshell' && kept.gap === 0 && kept.touch,
      `après trois aperçus à une source (${kept.preset}), écart d'image ${kept.gap}, réglages ${kept.touch ? 'gardés' : 'PERDUS'}`,
    );
    await goToStep(page, 'Éclairage');
    await page.locator('.studio-guide-toggle').click();
    await page.locator('button.lighting-preview').click();
    await page.getByRole('button', { name: 'Schémas' }).click();
    const caption = page.locator('.lighting-guide-visuals figcaption').nth(1),
      print = () =>
        page.evaluate(async () => {
          const img = document.querySelector('.lighting-guide-portrait img');
          if (!img) return null;
          await img.decode();
          const flat = new OffscreenCanvas(48, 60).getContext('2d');
          flat.drawImage(img, 0, 0, 48, 60);
          const { data } = flat.getImageData(12, 10, 24, 40);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) sum += __light(data, i);
          return sum / (data.length / 4);
        }),
      settled = async () => {
        await page.waitForFunction(() => document.querySelector('.lighting-guide-portrait img'), null, {
          timeout: 60_000,
        });
        return print();
      };
    await page.waitForFunction(
      () => /Même look/.test(document.querySelector('.lighting-reference-note')?.textContent),
      null,
      {
        timeout: 90_000,
      },
    );
    const chosen = await page.locator('.lighting-guide-detail h3').textContent(),
      all = await settled(),
      group = page.locator('.lighting-source-actions'),
      count = await group.count(),
      seen = [];
    for (let i = 0; i < count; i++)
      for (const name of ['Seule', 'Sans elle']) {
        const button = group.nth(i).getByRole('button', { name });
        await button.click();
        seen.push({
          name,
          i,
          text: await caption.textContent(),
          light: await settled(),
          height: (await button.boundingBox()).height,
        });
      }
    await group
      .nth(count - 1)
      .getByRole('button', { name: 'Sans elle' })
      .click();
    const again = await settled(),
      word = await caption.textContent();
    await page.getByRole('button', { name: 'Fermer le guide des éclairages' }).click();
    say(
      count === 2 &&
        seen.every(s => s.light < all && s.light > 0 && s.height >= 44) &&
        seen[0].light > seen[1].light &&
        Math.abs(again - all) < 1e-6 &&
        word === 'Résultat sur votre look' &&
        !errors.length,
      `guide, « ${chosen} » : ensemble ${all.toFixed(3)} · ${seen.map(s => `${s.text} ${s.light.toFixed(3)}`).join(' · ')} ${errors.join(' | ')}`,
    );
    await page.close();
  }
  if (parts.includes('start')) {
    const { page, errors } = await open(DESKTOP);
    await page.evaluate(() => localStorage.setItem('makeup-lab.face-shadow.v1', 'face-shadow-v1'));
    await page.reload({ waitUntil: 'commit' });
    await interactive(page);
    await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
    const r = await page.evaluate(() => {
      const lab = window.__makeupLab;
      return { on: lab.faceShadowOn, casts: lab.mesh.castShadow, strength: lab.keyLight.shadow.intensity };
    });
    await goToStep(page, 'Éclairage');
    const toggle = page.getByRole('button', { name: 'Ombres du visage' }),
      pressed = await toggle.getAttribute('aria-pressed'),
      sizes = await page.evaluate(() =>
        [...document.querySelectorAll('.lighting-touch input')].map(input => input.getBoundingClientRect().height),
      );
    await toggle.click();
    await page.waitForFunction(() => !window.__makeupLab.faceShadowOn && !window.__makeupLab.mesh.castShadow);
    say(
      r.on &&
        r.casts &&
        r.strength === 1 &&
        pressed === 'true' &&
        sizes.length === 2 &&
        sizes.every(h => h >= 44) &&
        !errors.length,
      `ouverture avec l'option : active ${r.on}, bouton ${pressed}, curseurs ${sizes.join(' et ')} px, puis éteinte d'un appui ${errors.join(' | ')}`,
    );
    await page.close();
  }
  if (parts.includes('cost')) {
    const load = loadavg()[0],
      { page, errors } = await open({ viewport: { width: 1920, height: 1080 } });
    const r = await page.evaluate(async () => {
      const lab = window.__makeupLab,
        { queue } = lab.renderer.backend.device,
        mid = list => list.toSorted((a, b) => a - b)[list.length >> 1],
        run = async () => {
          const list = [];
          for (let k = 0; k < 12; k++) {
            await queue.onSubmittedWorkDone();
            const from = performance.now();
            for (let i = 0; i < 10; i++) {
              lab.renderRequested = true;
              lab.lighting.render();
            }
            await queue.onSubmittedWorkDone();
            list.push((performance.now() - from) / 10);
          }
          return mid(list);
        };
      await __set({ lighting: 'softbox', hairMotion: false, jewelryMotion: false, tool: 'orbit' });
      // Gros plan : le visage remplit l'image, le cas le plus cher.
      lab.camera.position.multiplyScalar(0.45);
      lab.controls.update();
      const off = [],
        on = [];
      let opening = 0;
      for (let i = 0; i < 3; i++) {
        await __set({ faceShadow: 'off' });
        off.push(await run());
        const at = performance.now();
        await __set({ faceShadow: 'face-shadow-v1' });
        if (!i) opening = performance.now() - at;
        on.push(await run());
      }
      return { off: mid(off), on: mid(on), opening };
    });
    say(
      r.on - r.off <= 1 && !errors.length,
      `gros plan 1080p, coiffure affichée : ${r.off.toFixed(2)} → ${r.on.toFixed(2)} ms · première activation ${r.opening.toFixed(0)} ms · charge ${load.toFixed(1)}${load < 4 ? '' : ' : INDICATIF'} ${errors.join(' | ')}`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `ombres et sources : ${failed} en échec` : 'ombres et sources : OK');
process.exitCode = failed ? 1 : 0;
