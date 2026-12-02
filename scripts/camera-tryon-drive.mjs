// Lot 6 (camera-tryon-v1) : essayage à la caméra de bout en bout, sans caméra réelle ni fenêtre visible.
// Chrome for Testing sans écran reçoit une FAUSSE caméra (--use-fake-device-for-media-stream) qui lit la vidéo
// synthétique de scripts/camera-tryon-video.mjs (rendus du studio). Toutes les instances de Chrome portent ce drapeau :
// la caméra du Mac n'est jamais ouverte. Bundle figé (scripts/camera-tryon.vite.config.mjs, avec la politique de
// connexion de production) servi par Portly ; profils jetables ; aucune écriture dans l'étude courante.
// Usage : node scripts/camera-tryon-drive.mjs http://127.0.0.1:5462/ output/lot6-camera/video-makeup-neutral.y4m
// MEASURE_SECONDS (10 par défaut) : durée de la mesure de cadence. OUT : dossier des captures.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadavg } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const base = process.argv[2] ?? 'http://127.0.0.1:5462/',
  video = resolve(process.argv[3] ?? 'output/lot6-camera/video-makeup-neutral.y4m');
const out = resolve(process.env.OUT ?? 'output/lot6-camera'),
  measure = Number(process.env.MEASURE_SECONDS ?? 10) * 1000;
await mkdir(out, { recursive: true });
const executablePath = `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const gpu = ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'];
const fake = ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`];
const report = { charge: loadavg().map(v => +v.toFixed(1)), parcours: {} },
  errors = [];

/** Compte les appels à getUserMedia et garde les pistes obtenues pour vérifier leur libération ; option : refus simulé. */
function instrument(refusal) {
  window.__camera = { calls: 0, tracks: [] };
  const original = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  if (!original) return;
  navigator.mediaDevices.getUserMedia = async constraints => {
    window.__camera.calls++;
    if (refusal) throw new DOMException('simulé', refusal);
    const stream = await original(constraints);
    window.__camera.tracks.push(...stream.getTracks());
    return stream;
  };
  window.__blocked = [];
  document.addEventListener('securitypolicyviolation', event => window.__blocked.push(event.blockedURI));
}

async function open(browser, { mobile = false, refusal = null, permission = true } = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    acceptDownloads: true,
    reducedMotion: 'reduce',
  });
  if (permission) await context.grantPermissions(['camera'], { origin: new URL(base).origin });
  const external = [];
  // Filet de sécurité : rien ne doit partir hors de 127.0.0.1. Chaque tentative est notée puis interrompue.
  await context.route(
    request => new URL(request).hostname !== '127.0.0.1',
    route => {
      external.push(route.request().url());
      return route.abort();
    },
  );
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
  page.on('console', m => {
    if (
      m.type() === 'error' &&
      m.text() !== 'INFO: Created TensorFlow Lite XNNPACK delegate for CPU.' &&
      !/Content Security Policy|odml\.pa\.googleapis/.test(m.text())
    )
      errors.push(m.text().slice(0, 300));
  });
  await page.addInitScript(instrument, refusal);
  await page.goto(new URL('?step=styles&example=soft-glam', base).href);
  await page.waitForFunction(() => window.__makeupLab?.exportLook?.().strokes.length > 100, null, { timeout: 240000 });
  await page.waitForFunction(() => window.__makeupLab.canMutate(), null, { timeout: 240000 });
  return { page, context, external };
}
const status = page => page.locator('.camera-tryon [role=status]').textContent();
const tracks = page => page.evaluate(() => window.__camera.tracks.map(track => track.readyState));
const dataset = page => page.evaluate(() => ({ ...document.querySelector('.camera-tryon').dataset }));

async function live(browser, mobile) {
  const name = mobile ? 'mobile' : 'bureau',
    { page, context, external } = await open(browser, { mobile }),
    entry = (report.parcours[name] = {});
  const button = page.getByRole('button', { name: /^(Essayer|Caméra)$/ });
  const box = await button.boundingBox();
  entry.bouton = `${Math.round(box.width)}×${Math.round(box.height)}`;
  assert.ok(box.height >= 44 && box.width >= 44, 'cible du bouton Caméra');
  const opened = Date.now();
  const chooseSource = (await button.textContent())?.trim() === 'Essayer';
  await button.click();
  if (chooseSource) await page.getByRole('dialog').getByRole('button', { name: 'Caméra', exact: true }).click();
  await page.locator('dialog.camera-tryon[open]').waitFor();
  entry.focusInitial = await page.evaluate(() => document.activeElement?.textContent);
  assert.equal(await page.evaluate(() => window.__camera.calls), 0, 'aucune demande de caméra avant le clic');
  await page.getByRole('button', { name: 'Activer la caméra' }).click();
  await page.waitForFunction(() => Number(document.querySelector('.camera-tryon')?.dataset.frames) > 10, null, {
    timeout: 120000,
  });
  entry.premièreImageMs = Date.now() - opened;
  entry.statut = await status(page);
  // Cadence : relevés espacés pendant la vidéo (face, rotations, profils).
  const samples = [],
    started = Date.now();
  while (Date.now() - started < measure) {
    await page.waitForTimeout(1000);
    samples.push(await dataset(page));
  }
  const median = key => samples.map(s => +s[key]).sort((a, b) => a - b)[Math.floor(samples.length / 2)],
    fps = samples.map(s => +s.fps),
    last = samples.at(-1);
  entry.cadence = {
    min: Math.min(...fps),
    médiane: median('fps'),
    max: Math.max(...fps),
    images: +last.frames,
    imagesAvecVisage: +last.faceFrames,
    détectionMsMédiane: median('detectMs'),
    compositionMsMédiane: median('composeMs'),
    taille: last.size,
  };
  entry.pixelsModifiésParImage = { médiane: median('changed'), visageMédian: median('pixels') };
  // Image maquillée puis « Avant » (images de la vidéo à des instants différents : captures illustratives).
  await page.locator('.camera-tryon-canvas').screenshot({ path: `${out}/camera-${name}-maquille.png` });
  await page.getByRole('button', { name: 'Avant', exact: true }).click();
  await page.waitForTimeout(1200);
  await page.locator('.camera-tryon-canvas').screenshot({ path: `${out}/camera-${name}-avant.png` });
  // En mode « Avant », aucune image n'est composée.
  entry.avant = await dataset(page).then(d => ({ pixelsModifiés: +d.changed }));
  assert.equal(entry.avant.pixelsModifiés, 0);
  await page.getByRole('button', { name: 'Voir le maquillage' }).click();
  // Capture PNG d'une image.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Enregistrer l’image' }).click(),
  ]);
  const file = `${out}/camera-${name}-capture.png`;
  await download.saveAs(file);
  const png = await readFile(file);
  entry.capture = {
    nom: download.suggestedFilename(),
    octets: png.length,
    largeur: png.readUInt32BE(16),
    hauteur: png.readUInt32BE(20),
  };
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  // Arrêt : la piste est libérée, la vidéo détachée.
  await page.getByRole('button', { name: 'Arrêter la caméra' }).click();
  entry.aprèsArrêt = {
    pistes: await tracks(page),
    vidéo: await page.evaluate(() => document.querySelector('.camera-tryon-video').srcObject === null),
    statut: await status(page),
  };
  assert.ok(entry.aprèsArrêt.pistes.every(state => state === 'ended'));
  // Reprise puis fermeture par Échap : nouvelle piste libérée, focus rendu au bouton Caméra.
  await page.getByRole('button', { name: 'Activer la caméra' }).click();
  await page.getByRole('button', { name: 'Avant', exact: true }).waitFor({ timeout: 60000 });
  await page.keyboard.press('Escape');
  await page.locator('dialog.camera-tryon').waitFor({ state: 'detached' });
  entry.aprèsFermeture = {
    pistes: await tracks(page),
    focus: await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
  };
  assert.ok(entry.aprèsFermeture.pistes.every(state => state === 'ended'));
  entry.appelsCaméra = await page.evaluate(() => window.__camera.calls);
  entry.connexionsBloquéesParLaPolitique = await page.evaluate(() => window.__blocked);
  entry.requêtesExternes = external;
  await context.close();
}

async function refused(browser, label, options) {
  const { page, context, external } = await open(browser, options);
  if (await page.getByRole('button', { name: 'Essayer', exact: true }).isVisible())
    await page.getByRole('button', { name: 'Essayer', exact: true }).click();
  await page.getByRole('button', { name: 'Caméra', exact: true }).click();
  await page.getByRole('button', { name: 'Activer la caméra' }).click();
  await page.waitForFunction(
    () =>
      /refusé|Aucune caméra|ne répond|indisponible|ne donne pas/.test(
        document.querySelector('.camera-tryon [role=status]')?.textContent ?? '',
      ),
    null,
    { timeout: 60000 },
  );
  report.parcours[label] = {
    statut: await status(page),
    boutonRéessayer: await page.getByRole('button', { name: 'Réessayer' }).count(),
    requêtesExternes: external,
  };
  await context.close();
}

// Suspend la remise du flux pour reproduire une réponse d’autorisation après le masquage de l’onglet.
async function interruptions(browser) {
  const { page, context } = await open(browser);
  try {
    if (await page.getByRole('button', { name: 'Essayer', exact: true }).isVisible())
      await page.getByRole('button', { name: 'Essayer', exact: true }).click();
    await page.getByRole('button', { name: 'Caméra', exact: true }).click();
    await page.evaluate(() => {
      const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async constraints => {
        const media = await acquire(constraints);
        await new Promise(resolve => {
          window.releaseCamera = resolve;
        });
        navigator.mediaDevices.getUserMedia = acquire;
        return media;
      };
    });
    const activate = page.getByRole('button', { name: 'Activer la caméra' });
    await activate.click();
    await page.waitForFunction(() => !!window.releaseCamera);
    const lateTrack = await page.evaluate(async () => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.releaseCamera();
      await new Promise(resolve => setTimeout(resolve, 0));
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      return window.__camera.tracks[0].readyState;
    });
    assert.equal(lateTrack, 'ended', 'la piste autorisée en arrière-plan doit être libérée');
    await activate.click();
    const dialog = page.locator('.camera-tryon');
    await page.waitForFunction(() => +document.querySelector('.camera-tryon').dataset.frames > 0);
    await page.evaluate(() => {
      const track = window.__camera.tracks.at(-1);
      track.stop();
      track.dispatchEvent(new Event('ended'));
    });
    await dialog.getByRole('button', { name: 'Réessayer' }).click({ timeout: 5000 });
    await dialog.getByRole('button', { name: 'Avant', exact: true }).waitFor();
    await page.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        if (args[0] instanceof HTMLVideoElement && this.canvas.matches('.camera-tryon-input, .camera-tryon-canvas'))
          throw new Error('Image de test interrompue');
        return draw.apply(this, args);
      };
    });
    await dialog.getByRole('button', { name: 'Réessayer' }).waitFor({ timeout: 5000 });
    assert.ok((await tracks(page)).every(state => state === 'ended'));
    report.parcours.interruptions = {
      autorisationTardive: lateTrack,
      repriseAprèsDéconnexion: true,
      arrêtSurErreurImage: true,
    };
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: [...gpu, ...fake, '--use-fake-ui-for-media-stream'],
});
try {
  if (!process.argv.includes('--interruptions-only')) await live(browser, false);
  await interruptions(browser);
  if (!process.argv.includes('--desktop-only')) await live(browser, true);
  await refused(browser, 'refus simulé', { refusal: 'NotAllowedError' });
  await refused(browser, 'absence simulée', { refusal: 'NotFoundError' });
} catch (error) {
  report.échec = String(error).slice(0, 600);
} finally {
  await browser.close();
}
// Refus réel du navigateur : permission non accordée et pas d'interface automatique (toujours une fausse caméra).
const strict = await chromium.launch({ headless: true, executablePath, args: [...gpu, ...fake] });
try {
  await refused(strict, 'refus du navigateur', { permission: false });
} catch (error) {
  report.échecRefus = String(error).slice(0, 400);
} finally {
  await strict.close();
}
report.chargeFin = loadavg().map(v => +v.toFixed(1));
report.erreurs = errors;
await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 1));
assert.ok(!report.échec && !report.échecRefus, report.échec ?? report.échecRefus);
assert.deepEqual(errors, []);
