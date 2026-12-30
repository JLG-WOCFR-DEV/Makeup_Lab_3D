// « Mon profil beauté » (beauty-profile-v1) : questions, mémoire, conseils par étape, emplacement en pointillé.
// Chrome sans fenêtre, nombres seulement, aucune image. PROOF_URL  PROFILE=desktop|mobile  PART=ui,faces  FACES=tuya,ada
// ui    : le parcours complet, tailles des cibles, peinture à travers les pointillés, look et projet inchangés.
// faces : chaque conseil sur chaque visage ; points accrochés à la peau, tracés visibles à l'écran, côtés symétriques.
import { address, currentStep, DESKTOP, goToStep, interactive, launchStudio, MOBILE, profiles } from './studio-ui.mjs';
const parts = (process.env.PART ?? 'ui,faces').split(','),
  faces = (process.env.FACES ?? 'makeup-neutral,vivian,tuya,asha,zuri,ada,aera,aoi,lani').split(',');
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${detail === '' ? '' : ` : ${detail}`}`);
};
const browser = await launchStudio();
const open = async (options, face, answers) => {
  const page = await browser.newPage(options),
    errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(
    ([id, given]) => {
      if (localStorage.getItem('makeup-lab.welcome.v1')) return;
      localStorage.setItem('makeup-lab.welcome.v1', 'closed');
      localStorage.setItem('makeup-lab.face.v1', id);
      if (given)
        localStorage.setItem(
          'makeup-lab.beauty-profile.v1',
          JSON.stringify({ model: 'beauty-profile-v1', answers: given }),
        );
    },
    [face, answers],
  );
  // Pipelines créés pendant l'essai : l'affichage n'en demande aucun.
  await page.addInitScript(() => {
    window.__made = 0;
    for (const name of [
      'createRenderPipeline',
      'createRenderPipelineAsync',
      'createComputePipeline',
      'createComputePipelineAsync',
    ]) {
      const make = GPUDevice.prototype[name];
      GPUDevice.prototype[name] = function (...args) {
        window.__made++;
        return make.apply(this, args);
      };
    }
  });
  page.setDefaultTimeout(10_000);
  await page.goto(address());
  await interactive(page);
  return { page, errors };
};
/** Tracés de l'écran : nombre, étendue, part dans la fenêtre. */
const drawn = page =>
  page.evaluate(() =>
    [...document.querySelectorAll('.placement-layer g')].map(group => {
      const path = group.querySelector('.placement-line'),
        box = path.getBoundingClientRect();
      return {
        blend: 'blend' in group.dataset,
        d: path.getAttribute('d')?.length ?? 0,
        x: box.x,
        y: box.y,
        w: box.width,
        h: box.height,
      };
    }),
  );
/** Aucune préparation en cours, et plus de pipeline créé depuis une seconde. */
const settled = page =>
  page.waitForFunction(
    () => {
      const now = performance.now();
      if (window.__seen !== window.__made || window.__makeupLab.intake.gate.locks) {
        window.__seen = window.__made;
        window.__since = now;
      }
      return now - window.__since > 1000;
    },
    null,
    { timeout: 20_000 },
  );
const study = page =>
  page.evaluate(() => {
    const lab = window.__makeupLab,
      { strokes, faceProfile } = lab.snapshot;
    return JSON.stringify({ strokes, faceProfile, history: lab.snapshot.canUndo });
  });

if (parts.includes('ui'))
  for (const mobile of profiles()) {
    const label = mobile ? 'mobile' : 'bureau',
      { page, errors } = await open(mobile ? MOBILE : DESKTOP, 'makeup-neutral'),
      card = page.locator('.beauty-profile'),
      visit = async step => {
        await goToStep(page, step);
        // Sur mobile, une étape ouvre son panneau ; sinon l'ouvrir par la capsule.
        const open = await card.waitFor({ timeout: 2500 }).then(
          () => true,
          () => false,
        );
        if (mobile && !open) await page.locator('.tool-capsule .capsule-product').click();
        await card.waitFor();
      },
      small = () =>
        card.evaluate(root =>
          [...root.querySelectorAll('summary, button, a, label')]
            .filter(node => node.checkVisibility())
            .map(node => [node.textContent.trim().slice(0, 30), node.getBoundingClientRect().height])
            .filter(([, height]) => height < 43.5),
        );
    const before = await study(page);
    await visit('Yeux');
    await card.locator('summary').click();
    await card.locator('fieldset').first().waitFor();
    check(`${label} · cinq questions`, (await card.locator('fieldset').count()) === 5);
    check(`${label} · cibles de 44 px, questions`, !(await small()).length, JSON.stringify(await small()));
    check(
      `${label} · rien de choisi d'avance`,
      await card.getByRole('button', { name: 'Voir mes conseils' }).isDisabled(),
    );
    for (const name of [/^Rond\b/, /^Tombante/, /^Écartés/, /^Fines/]) await card.getByRole('radio', { name }).check();
    await card.getByRole('button', { name: 'Voir mes conseils' }).click();
    // La carte s'ouvre par un événement asynchrone : attendre un conseil avant de lire la liste.
    const ids = async () => {
      await card
        .locator('article')
        .first()
        .waitFor()
        .catch(() => {});
      return card.locator('article').evaluateAll(list => list.map(node => node.dataset.advice).join());
    };
    check(`${label} · conseils de l'étape Yeux`, (await ids()) === 'shadow-hooded,shadow-wide', await ids());
    check(`${label} · cibles de 44 px, conseils`, !(await small()).length, JSON.stringify(await small()));
    check(`${label} · étude inchangée par les réponses`, (await study(page)) === before);
    await settled(page);
    const pipelines = await page.evaluate(() => window.__made);
    await card.locator('article').first().getByRole('button', { name: 'Montrer où' }).click();
    await page.locator('.placement-card').waitFor();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.placement-line')].some(path => path.getAttribute('d')),
    );
    await page.waitForTimeout(1200); // fin du mouvement de caméra, puis recul sur écran étroit
    const shown = await drawn(page),
      size = page.viewportSize();
    check(
      `${label} · tracés dans la fenêtre`,
      shown.length === 2 &&
        shown.every(s => s.d && s.x > 0 && s.y > 0 && s.x + s.w < size.width && s.y + s.h < size.height),
      shown.map(s => `${s.w.toFixed(0)}×${s.h.toFixed(0)} px`).join(', '),
    );
    check(`${label} · aucun shader ajouté`, pipelines === (await page.evaluate(() => window.__made)), pipelines);
    if (mobile) check(`${label} · panneau refermé`, !(await card.isVisible()));
    check(`${label} · étude inchangée par l'affichage`, (await study(page)) === before);
    // Peindre dans les pointillés : le geste passe au travers.
    const { x, y, w, h } = shown[0],
      hit = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName, [x + w / 2, y + h / 2]);
    check(`${label} · le geste atteint la scène`, hit === 'CANVAS', hit);
    const strokes = () => page.evaluate(() => window.__makeupLab.snapshot.strokes);
    const start = await strokes();
    await page.mouse.move(x + w * 0.35, y + h / 2);
    await page.mouse.down();
    await page.mouse.move(x + w * 0.65, y + h / 2, { steps: 8 });
    await page.mouse.up();
    await page
      .waitForFunction(from => window.__makeupLab.snapshot.strokes > from, start, { timeout: 20_000 })
      .catch(() => {});
    check(`${label} · un trait posé dans la zone`, (await strokes()) > start, `${start} → ${await strokes()}`);
    check(`${label} · pointillés toujours là`, (await page.locator('.placement-card').count()) === 1);
    const close = await page.locator('.placement-card button').boundingBox();
    check(`${label} · fermer, 44 px`, close.width >= 43.5 && close.height >= 43.5);
    await visit('Lèvres');
    check(`${label} · changer d'étape referme`, (await page.locator('.placement-layer').count()) === 0);
    if (!(await card.getAttribute('open'))?.length && (await card.getAttribute('open')) === null)
      await card.locator('summary').click();
    check(`${label} · conseil de l'étape Lèvres`, (await ids()) === 'lips-thin', await ids());
    // S'exercer sur ces traits, puis revenir, après un changement d'étape.
    await settled(page);
    const shape = () => page.evaluate(() => JSON.stringify(window.__makeupLab.snapshot.faceProfile)),
      own = await shape();
    await card.getByRole('button', { name: 'Donner ces traits au visage' }).click();
    await page.waitForFunction(from => JSON.stringify(window.__makeupLab.snapshot.faceProfile) !== from, own);
    await visit('Styles');
    if ((await card.getAttribute('open')) === null) await card.locator('summary').click();
    check(`${label} · Styles : tous les conseils`, (await ids()).split(',').length === 5, await ids());
    // Changer d'étape prépare un produit : l'atelier refuse alors ce bouton, et le dit.
    await settled(page);
    await card.getByRole('button', { name: 'Rendre le visage d’avant' }).click();
    await page
      .waitForFunction(from => JSON.stringify(window.__makeupLab.snapshot.faceProfile) === from, own, {
        timeout: 10_000,
      })
      .catch(() => {});
    check(
      `${label} · visage d'avant rendu`,
      (await shape()) === own,
      await page.evaluate(() => {
        const { snapshot, intake } = window.__makeupLab;
        return `prêt ${snapshot.ready}, verrou ${intake.gate.locks}`;
      }),
    );
    // D'un conseil des Styles, « Montrer où » mène à la bonne étape.
    await card.locator('[data-advice="blush-round"]').getByRole('button', { name: 'Montrer où' }).click();
    await page.locator('.placement-card').waitFor();
    check(`${label} · mène à l'étape du conseil`, (await currentStep(page)) === 'sculpt', await currentStep(page));
    await page.locator('.placement-card button').click();
    check(`${label} · fermé`, (await page.locator('.placement-layer').count()) === 0);
    await page.reload();
    await interactive(page);
    await visit('Yeux');
    await card.locator('summary').click();
    check(`${label} · réponses retrouvées`, (await ids()) === 'shadow-hooded,shadow-wide', await ids());
    check(`${label} · aucune erreur`, !errors.length, errors.join(' | '));
    await page.close();
  }

if (parts.includes('faces'))
  for (const face of faces) {
    const { page, errors } = await open(DESKTOP, face),
      {
        rows: result,
        over,
        eyes,
      } = await page.evaluate(async () => {
        const [{ BEAUTY_ADVICE }, { PlacementOverlay }] = await Promise.all([
            import('/src/beauty-profile.ts'),
            import('/src/placement-overlay.ts'),
          ]),
          { PaintAnchorIndex, anchorPoint } = await import('/src/surface-picking.ts'),
          lab = window.__makeupLab,
          rows = [];
        let view = '';
        for (const advice of BEAUTY_ADVICE) {
          if (view !== advice.view) {
            lab.view((view = advice.view));
            await new Promise(done => setTimeout(done, 900));
          }
          const overlay = new PlacementOverlay(lab, advice),
            paths = overlay.paths(0, 0),
            anchors = overlay.anchors.flat(),
            sides = paths.length / 2,
            width = d => {
              const xs = [...d.matchAll(/[ML](-?[\d.]+) /g)].map(m => +m[1]);
              return Math.max(...xs) - Math.min(...xs);
            };
          rows.push({
            id: advice.id,
            points: anchors.length,
            found: anchors.filter(Boolean).length,
            empty: paths.filter(d => !d).length,
            skew: Math.max(
              ...paths
                .slice(0, sides)
                .map((d, i) => Math.abs(width(d) - width(paths[i + sides])) / Math.max(width(d), 8)),
            ),
          });
        }
        // Conseils d'œil : entre le vrai repli, mesuré sur ce visage, et le sourcil, visibles œil ouvert.
        const guide = await import('/src/crease-guide.ts'),
          { CREASE_BOXES, creaseSkins } = await import('/src/crease-overlay.ts'),
          skins = creaseSkins(new PaintAnchorIndex(lab.guideSurface.mesh, CREASE_BOXES)),
          eyes = { fold: Infinity, brow: Infinity, low: '', high: '' };
        for (const { id, bands } of BEAUTY_ADVICE.filter(({ fold }) => fold))
          for (const side of ['right', 'left'])
            for (const { path, radius } of bands)
              for (const point of guide.foldOutline(path, radius * 2, 'right', skins[side])) {
                const skin = skins[side],
                  { fold } = skin,
                  // La ligne va vers la tempe : u décroît.
                  next = fold.findIndex(({ u }) => u <= point.u),
                  length = (from, to) => {
                    let mm = 0;
                    for (let k = 0; k < 10; k++)
                      mm += skin.span(
                        { u: point.u, v: from + ((to - from) * k) / 10 },
                        { u: point.u, v: from + ((to - from) * (k + 1)) / 10 },
                      );
                    return mm * Math.sign(to - from);
                  };
                if (next > 0) {
                  const [a, b] = [fold[next - 1], fold[next]],
                    base = a.v + ((b.v - a.v) * (a.u - point.u)) / Math.max(1e-9, a.u - b.u),
                    mm = length(base, point.v);
                  if (mm < eyes.fold) [eyes.fold, eyes.low] = [mm, id];
                }
                const mm = length(point.v, guide.browAbove(point.u));
                if (mm < eyes.brow) [eyes.brow, eyes.high] = [mm, id];
              }
        // Débord du crayon « lèvres fines », en millimètres : du bord naturel au bord extérieur de la bande.
        const { mesh } = lab.guideSurface,
          index = new PaintAnchorIndex(mesh, [{ u0: 0.38, u1: 0.62, v0: 0.24, v1: 0.37 }]),
          Vector = lab.camera.position.constructor,
          at = (u, v) => anchorPoint(mesh, index.find({ u, v }), new Vector(), new Vector()).clone(),
          thin = BEAUTY_ADVICE.find(({ id }) => id === 'lips-thin').bands,
          // Bord naturel : zone « contour_levres » des modèles de look.
          natural = [0.345, 0.269],
          over = thin.map(({ path, radius }, i) => {
            const [u, v] = path[1];
            return at(u, natural[i]).distanceTo(at(u, v + (i ? -radius : radius))) * 10;
          });
        return { rows, over, eyes };
      }),
      points = result.reduce((sum, row) => sum + row.points, 0),
      found = result.reduce((sum, row) => sum + row.found, 0),
      worst = result.reduce((a, b) => (a.found / a.points < b.found / b.points ? a : b));
    check(
      `${face} · points accrochés`,
      worst.found / worst.points >= 0.95,
      `${((found / points) * 100).toFixed(1)} % de ${points}, pire ${worst.id} ${((worst.found / worst.points) * 100).toFixed(0)} %`,
    );
    check(
      `${face} · tracés visibles de face`,
      result.every(row => !row.empty),
      result
        .filter(row => row.empty)
        .map(row => `${row.id} (${row.empty})`)
        .join(', '),
    );
    check(
      `${face} · deux côtés semblables`,
      result.every(row => row.skew < 0.25),
      result
        .filter(row => row.skew >= 0.25)
        .map(row => `${row.id} ${row.skew.toFixed(2)}`)
        .join(', '),
    );
    check(
      `${face} · conseils d’œil au-dessus du vrai repli, sous le sourcil`,
      eyes.fold >= 0 && eyes.brow >= 1,
      `repli ${eyes.fold.toFixed(1)} mm (${eyes.low}), sourcil ${eyes.brow.toFixed(1)} mm (${eyes.high})`,
    );
    check(
      `${face} · crayon à 1 mm au plus du bord`,
      over.every(mm => mm > 0.3 && mm <= 1.1),
      `${over.map(mm => mm.toFixed(2)).join(' et ')} mm`,
    );
    check(`${face} · aucune erreur`, !errors.length, errors.join(' | '));
    await page.close();
  }
await browser.close();
console.log(failed ? `${failed} échec(s)` : 'Tout est vert.');
process.exit(failed ? 1 : 0);
