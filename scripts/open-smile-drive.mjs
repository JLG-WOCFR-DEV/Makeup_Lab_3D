// Sourire à dents visibles (open-smile-v2), pose tenue et scène « Grand sourire » du mode Shooting.
// Chrome sans fenêtre, nombres seulement, aucune image écrite ni montrée.
// PART=face : par visage : repos identique au bit près à un studio sans ce sourire ; dents et gencive visibles à l'écran ;
//             aucun shader ajouté en souriant ; retour exact.
// PART=ui   : curseur et scène, bureau et mobile ; le pinceau fait céder le sourire avant son dépôt ; visage sans ce sourire.
// FACES=makeup-neutral,zuri  PROFILE=desktop|mobile  PAINT=cpu : repli sur processeur.
import { address, DESKTOP, goToStep, interactive, launchStudio, MOBILE, moreItem, profiles } from './studio-ui.mjs';

const parts = (process.env.PART ?? 'face,ui').split(','),
  faces = (process.env.FACES ?? 'makeup-neutral').split(','),
  cpu = process.env.PAINT === 'cpu';
let failed = 0;
const say = (ok, text) => {
  if (!ok) failed++;
  console.log(ok ? '✓' : '✗', text);
};
const browser = await launchStudio();
const open = async (face, { size = { viewport: { width: 1600, height: 900 } }, without = false, hair = true } = {}) => {
  const page = await browser.newPage(size),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', line => line.type() === 'error' && errors.push(line.text().slice(0, 300)));
  if (without)
    await page.route('**/open-smile-v2.json', route => route.fulfill({ status: 200, contentType: 'text/html' }));
  await page.addInitScript(
    ([face, hair]) => {
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab.face.v1', face);
      if (!hair) localStorage.setItem('makeup-lab-hair-v1', 'none');
    },
    [face, hair],
  );
  // Mouvement réduit : aucune micro-vie, donc un repos exact et comparable.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(address(`?step=lips${cpu ? '&paint=cpu' : ''}`), { waitUntil: 'commit' });
  await interactive(page);
  await page.waitForFunction(() => !window.__makeupLab.snapshot.skinLoading, null, { timeout: 60_000 });
  return { page, errors };
};
const tools = page =>
  page.evaluate(async () => {
    const lab = window.__makeupLab,
      canvas = lab.renderer.domElement,
      { device } = lab.renderer.backend,
      flat = document.createElement('canvas'),
      { float, materialColor, vec4, uv, select } = await import('/@id/three/tsl');
    window.__made = 0;
    for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
      const make = device[name].bind(device);
      device[name] = (...a) => (window.__made++, make(...a));
    }
    const frames = n => new Promise(done => (n ? requestAnimationFrame(() => frames(n - 1).then(done)) : done())),
      settle = async () => {
        await frames(4);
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
      };
    // Une image isolée diffère parfois sur un Mac chargé : une égalité se juge sur une image vue deux fois.
    window.__still = async () => {
      const seen = [];
      while (seen.length < 8) {
        const now = await grab();
        if (seen.some(old => old.every((v, i) => v === now[i]))) return now;
        seen.push(now);
      }
      throw new Error('Aucune image identique en huit prises.');
    };
    window.__hash = async data =>
      [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
        .map(v => v.toString(16).padStart(2, '0'))
        .join('');
    window.__smileAt = async share => {
      const weights = new Float32Array(17);
      weights[16] = share;
      lab.pinFaceMotion(share ? weights : new Float32Array(16));
      await settle();
    };
    window.__ready = async () => {
      lab.setOptions({ ...lab.options, eyeContact: false, lighting: 'softbox', tool: 'orbit' });
      await window.__smileAt(0);
      lab.view('mouth-front');
      await settle();
    };
    let teeth = null;
    lab.surface.root.traverse(mesh => {
      if (mesh.isMesh && mesh.material?.userData?.makeupSurface === 'teeth') teeth = mesh;
    });
    /**
     * Pixels d'émail en haut et en bas, le reste étant de la gencive ou de la langue. L'émail se reconnaît à sa couleur
     * (vert sur rouge) : la rangée des dents de l'atlas porte aussi de la gencive.
     */
    window.__teeth = async shares => {
      const { material } = teeth,
        paint = async node => {
          material.outputNode = node;
          material.needsUpdate = true;
          lab.needsShaderPreparation = lab.renderRequested = true;
          await settle();
        },
        row = uv(0).y,
        white = materialColor.g.greaterThan(materialColor.r.mul(0.59)),
        one = float(1),
        nil = float(0),
        seen = [];
      const views = {};
      for (const [name, node] of [
        ['none', vec4(0, 0, 0, 1)],
        ['all', vec4(1, 1, 1, 1)],
        ['upper', vec4(select(row.lessThan(0.2).and(white), one, nil), 0, 0, 1)],
        ['lower', vec4(select(row.greaterThanEqual(0.2).and(row.lessThan(0.39)).and(white), one, nil), 0, 0, 1)],
      ]) {
        await paint(node);
        views[name] = [];
        for (const share of shares) {
          await window.__smileAt(share);
          views[name].push(await grab());
        }
      }
      material.outputNode = null;
      material.needsUpdate = true;
      lab.needsShaderPreparation = lab.renderRequested = true;
      await settle();
      shares.forEach((share, i) => {
        const count = { all: 0, upper: 0, lower: 0 },
          total = views.none[i].length / 4;
        for (let p = 0; p < views.none[i].length; p += 4)
          for (const key of ['all', 'upper', 'lower']) if (views[key][i][p] - views.none[i][p] > 60) count[key]++;
        seen.push({ share, all: count.all, upper: count.upper, lower: count.lower, part: count.all / total });
      });
      return seen;
    };
  });
try {
  if (parts.includes('face'))
    for (const face of faces) {
      const name = `${face}${cpu ? ' (processeur)' : ''}`,
        shot = async without => {
          const { page, errors } = await open(face, { without, hair: false });
          await tools(page);
          const hash = await page.evaluate(async () => (await window.__ready(), window.__hash(await window.__still())));
          return { page, errors, hash };
        },
        [plain, whole] = await Promise.all([shot(true), shot(false)]);
      say(plain.hash === whole.hash, `${name} · repos identique au bit près à un studio sans ce sourire`);
      await plain.page.close();
      const { page, errors } = whole,
        result = await page.evaluate(async () => {
          const before = await window.__still(),
            made = window.__made;
          await window.__smileAt(1);
          const smile = await window.__still(),
            added = window.__made - made;
          await window.__smileAt(0);
          const back = await window.__still();
          let apart = 0,
            moved = 0;
          for (let i = 0; i < before.length; i++) {
            apart = Math.max(apart, Math.abs(before[i] - back[i]));
            if (Math.abs(before[i] - smile[i]) > 8) moved++;
          }
          return { added, apart, moved: moved / before.length, teeth: await window.__teeth([0, 0.5, 1]) };
        }),
        [rest, half, full] = result.teeth;
      say(result.moved > 0.02, `${name} · le sourire change ${(result.moved * 100).toFixed(1)} % de l'image`);
      say(result.added === 0, `${name} · aucun shader ajouté en souriant (${result.added})`);
      say(result.apart === 0, `${name} · retour au repos ${result.apart}/255`);
      say(rest.all === 0, `${name} · bouche fermée au repos (${rest.all} pixels de dents)`);
      say(
        full.upper > 10_000 && half.upper > 2000 && half.upper < full.upper,
        `${name} · dents du haut visibles : ${half.upper} pixels à mi-course, ${full.upper} en plein sourire`,
      );
      const soft = full.all - full.upper - full.lower;
      say(
        soft < full.upper * 0.05 && full.lower + soft < full.upper * 0.25,
        `${name} · gencive et langue ${soft} pixels (${((soft / full.upper) * 100).toFixed(1)} % de l'émail), dents du bas ${full.lower}`,
      );
      say(!errors.length, `${name} · aucune erreur ${errors.slice(0, 3).join(' | ')}`);
      await page.close();
    }
  if (parts.includes('ui'))
    for (const mobile of profiles()) {
      const face = faces[0],
        label = `${mobile ? 'mobile' : 'bureau'}, ${face}`,
        size = mobile ? MOBILE : DESKTOP;
      const panel = async page => {
        if (mobile) {
          const close = page.getByRole('button', { name: 'Fermer les réglages' });
          if (await close.isVisible()) await close.click();
          await (await moreItem(page, 'Shooting')).click();
        } else {
          await page.keyboard.press('ControlOrMeta+k');
          await page.locator('.command-palette input').fill('Mode Shooting');
          await page.locator('.command-palette .command-list button', { hasText: 'Mode Shooting' }).first().click();
        }
        const card = page.locator('.shooting-card');
        await card.waitFor();
        return card;
      };
      const { page, errors } = await open(face, { size });
      await goToStep(page, 'Lèvres');
      await page.waitForFunction(() => window.__makeupLab.options.tool !== 'orbit');
      const card = await panel(page),
        slider = card.getByRole('slider', { name: 'Dents visibles' }),
        smile = () => page.evaluate(() => window.__makeupLab.faceDirector.weights[16]);
      await slider.scrollIntoViewIfNeeded();
      const box = await slider.boundingBox();
      say(box.height >= 43.5, `${label} · curseur de ${Math.round(box.height)} px`);
      await slider.fill('1');
      await page.waitForFunction(() => window.__makeupLab.faceDirector.weights[16] === 1);
      say(true, `${label} · pose tenue`);
      say((await slider.getAttribute('aria-valuetext')) === '100 %', `${label} · valeur annoncée`);
      // Pinceau repris : le visage revient au repos, puis un appui dépose sur des lèvres fermées.
      const before = await page.evaluate(() => {
        const lab = window.__makeupLab;
        lab.setOptions({ ...lab.options, tool: 'brush' });
        return lab.snapshot.strokes;
      });
      const at = await page.evaluate(() => {
        const p = window.__makeupLab.screenPoint({ u: 0.5, v: 0.29 }, 'skin');
        window.__deposit = null;
        const lab = window.__makeupLab,
          watch = () => {
            if (lab.snapshot.strokes > window.__from) window.__deposit = lab.faceDirector.weights[16];
            else requestAnimationFrame(watch);
          };
        window.__from = lab.snapshot.strokes;
        watch();
        return p;
      });
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + 12, at.y, { steps: 4 });
      await page.mouse.up();
      await page
        .waitForFunction(from => window.__makeupLab.snapshot.strokes > from, before, { timeout: 15_000 })
        .catch(() => {});
      say((await page.evaluate(() => window.__deposit)) === 0, `${label} · le trait se pose bouche au repos`);
      await page.evaluate(() => {
        const lab = window.__makeupLab;
        lab.setOptions({ ...lab.options, tool: 'orbit' });
      });
      await page.waitForFunction(() => window.__makeupLab.faceDirector.weights[16] === 1, null, { timeout: 8000 });
      say(true, `${label} · la pose reprend avec l'outil Rotation`);
      await card.getByRole('button', { name: 'Relâcher la pose' }).click();
      await page.waitForFunction(() => window.__makeupLab.faceDirector.weights.every(v => v === 0), null, {
        timeout: 8000,
      });
      say(true, `${label} · pose relâchée, repos exact`);
      const scene = card.getByRole('button', { name: 'Grand sourire', exact: true });
      await page.evaluate(() => {
        window.__peak = 0;
        const watch = () => {
          window.__peak = Math.max(window.__peak, window.__makeupLab.faceDirector.weights[16]);
          window.__watch = requestAnimationFrame(watch);
        };
        watch();
      });
      await scene.click();
      await page.waitForFunction(() => window.__makeupLab.faceDirector.stageHead);
      await page.waitForFunction(() => !window.__makeupLab.faceDirector.stageHead, null, { timeout: 12_000 });
      const peak = await page.evaluate(() => (cancelAnimationFrame(window.__watch), window.__peak));
      await page.waitForFunction(() => window.__makeupLab.faceDirector.weights.every(v => v === 0));
      say(
        peak > 0.95 && (await smile()) === 0,
        `${label} · scène « Grand sourire » : ${peak.toFixed(2)} puis repos exact`,
      );
      say(!errors.length, `${label} · aucune erreur ${errors.slice(0, 3).join(' | ')}`);
      await page.close();

      const bare = await open(face, { size, without: true }),
        other = await panel(bare.page);
      say(
        !(await other.getByRole('slider', { name: 'Dents visibles' }).count()) &&
          !(await other.getByRole('button', { name: 'Grand sourire' }).count()) &&
          (await other.getByRole('slider', { name: 'Sourire', exact: true }).count()) === 1,
        `${label} · sans ce fichier, ni curseur ni scène, le reste demeure`,
      );
      await bare.page.close();
    }
} finally {
  await browser.close();
}
console.log(failed ? `${failed} échec(s)` : 'Tout est vert.');
if (failed) process.exitCode = 1;
