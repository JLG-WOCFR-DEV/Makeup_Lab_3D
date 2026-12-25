// avatar-tshirt-v1, hair-probe-v1 et ?textures=astc8x8 dans le vrai studio, sans écran ni lecture d'image.
// Les images ne sont comparées qu'en nombres de pixels changés, calculés dans la page.
// Prérequis : serveur Vite via Portly (PROOF_URL). PART=tshirt|probe|astc (défaut : les trois).
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE ?? '/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright',
);
const url = process.env.PROOF_URL ?? 'http://127.0.0.1:5194/';
const parts = (process.env.PART ?? 'tshirt,probe,astc').split(',');
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ??
    `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-features=WebGPU'],
});
const checks = [];
const check = (name, ok, value) => {
  checks.push(ok);
  console.log(`${ok ? 'ok ' : 'KO '} ${name} ${value === undefined ? '' : JSON.stringify(value)}`);
};
async function open(query, face) {
  const context = await browser.newContext({
    viewport: { width: 1000, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', error => page.errors.push(String(error.message).slice(0, 200)));
  if (face) await page.addInitScript(id => localStorage.setItem('makeup-lab.face.v1', id), face);
  await page.goto(`${url}?layout=classic&step=complexion${query}`);
  await page.waitForFunction(
    () =>
      window.__makeupLab?.snapshot?.error ||
      (window.__makeupLab?.snapshot?.interactive && !window.__makeupLab.arriving),
    null,
    { timeout: 120_000 },
  );
  await page.evaluate(() => {
    const lab = window.__makeupLab;
    lab.setOptions({ ...lab.options, faceMotion: undefined, hairMotion: false, jewelryMotion: false });
    window.__settle = async (ms = 900) => {
      lab.renderRequested = true;
      await new Promise(r => setTimeout(r, ms));
    };
    window.__pixels = async () => {
      await window.__settle();
      const source = lab.renderer.domElement,
        shot = await lab.screenshot(),
        blob = typeof shot === 'string' ? await (await fetch(shot)).blob() : shot,
        image = await createImageBitmap(blob),
        canvas = new OffscreenCanvas(image.width, image.height),
        context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      return { data: context.getImageData(0, 0, image.width, image.height), source };
    };
  });
  return page;
}
const close = async (page, label) => {
  check(`${label} : aucune erreur de page`, page.errors.length === 0, page.errors);
  await page.context().close();
};

async function tshirt(face) {
  const page = await open('', face);
  const result = await page.evaluate(async () => {
    const lab = window.__makeupLab,
      mesh = lab.mesh,
      V = lab.camera.position.constructor;
    const shirt = () => lab.scene.getObjectByName('MakeupNeutral_tshirt');
    const fit = shirt()?.userData.tshirtFit;
    const rect = lab.renderer.domElement.getBoundingClientRect();
    lab.view('neck');
    await window.__settle(1500);
    const at = (x, y, z) => {
      const p = mesh.localToWorld(new V(x * fit.width, y + fit.dy, z)).project(lab.camera);
      return [rect.left + ((p.x + 1) / 2) * rect.width, rect.top + ((1 - p.y) / 2) * rect.height];
    };
    const bust = at(0, 139.5, 8),
      neck = at(0, 146, 6);
    const hits = () => ({ bust: !!lab.hit(...bust), neck: !!lab.hit(...neck) });
    const worn = { visible: shirt()?.visible, hits: hits() };
    const a = await window.__pixels(),
      a2 = await window.__pixels();
    lab.setOptions({ ...lab.options, tshirt: 'off' });
    await window.__settle(1500);
    const off = { visible: shirt()?.visible, hits: hits() };
    const b = await window.__pixels();
    lab.setOptions({ ...lab.options, tshirt: 'avatar-tshirt-v1' });
    await window.__settle(1500);
    const c = await window.__pixels();
    // Ligne du col la plus haute : au-dessus, aucune différence n'est permise.
    const collarRow = ((at(0, 150.5, 0)[1] - rect.top) / rect.height) * a.data.height;
    const diff = (p, q) => {
      let below = 0,
        above = 0;
      for (let i = 0; i < p.data.data.length; i += 4) {
        const d = Math.max(...[0, 1, 2].map(k => Math.abs(p.data.data[i + k] - q.data.data[i + k])));
        if (d <= 2) continue;
        if (i / 4 / p.data.width < collarRow) above++;
        else below++;
      }
      return { above, below };
    };
    return { fit, worn, off, noise: diff(a, a2), removed: diff(a, b), back: diff(a, c), collarRow };
  });
  const label = face ?? 'makeup-neutral';
  check(`${label} : t-shirt porté par défaut`, result.worn.visible === true, result.fit);
  check(`${label} : buste refusé, cou accepté`, !result.worn.hits.bust && result.worn.hits.neck, result.worn.hits);
  check(`${label} : buste accepté sans t-shirt`, result.off.visible === false && result.off.hits.bust, result.off.hits);
  check(
    `${label} : seul le buste change`,
    result.removed.below > 5000 && result.removed.above <= result.noise.above + 50,
    {
      bruit: result.noise,
      retiré: result.removed,
      remis: result.back,
    },
  );
  await close(page, label);
}

async function probe() {
  const page = await open('');
  const result = await page.evaluate(async () => {
    const lab = window.__makeupLab,
      hair = lab.surface.visibleHair;
    const bytes = () => {
      let sum = 0;
      for (const mesh of hair.movingMeshes) {
        const a = mesh.geometry.getAttribute('position').array,
          ints = new Uint32Array(a.buffer, a.byteOffset, a.length);
        for (const value of ints) sum = (Math.imul(sum, 31) + value) | 0;
      }
      return sum;
    };
    const before = bytes();
    const shown = await lab.setHairProbe(true);
    const start = lab.hairProbe.center.clone();
    // Vers l'axe de la tête, dans la masse des cheveux.
    for (let i = 1; i <= 10; i++) {
      lab.hairProbe.mesh.position.set(start.x * (1 - i * 0.05), start.y, start.z);
      await window.__settle(120);
    }
    const during = { moved: hair.probeDeform?.moved, maximum: hair.probeDeform?.maximum, changed: bytes() !== before };
    await lab.setHairProbe(false);
    await window.__settle(600);
    return { shown, during, exact: bytes() === before, left: !!lab.scene.getObjectByName('hair-probe') };
  });
  check(
    'sphère affichée et mèches écartées',
    result.shown && result.during.changed && result.during.moved > 0,
    result.during,
  );
  check('retrait : cheveux au bit près, sphère partie', result.exact && !result.left);
  await close(page, 'sphère');
}

async function astc() {
  const page = await open('&textures=astc8x8');
  const files = await page.evaluate(() => {
    const found = new Set();
    for (const texture of window.__makeupLab.surface.textures)
      if (texture.userData.avatarKtx2) found.add(texture.userData.avatarKtx2);
    return { files: [...found], error: window.__makeupLab.snapshot.error };
  });
  check(
    'ASTC 8×8 : peau et yeux chargés',
    !files.error && files.files.filter(f => f.includes('.astc8x8.')).length === 2,
    files,
  );
  await close(page, 'ASTC');
}
const faces = (process.env.FACES ?? 'makeup-neutral,tuya,zuri').split(',');
if (parts.includes('tshirt')) for (const face of faces) await tshirt(face);
await Promise.all([parts.includes('probe') && probe(), parts.includes('astc') && astc()]);
await browser.close();
const failed = checks.filter(ok => !ok).length;
console.log(failed ? `${failed} contrôle(s) en échec` : `${checks.length} contrôles réussis`);
process.exit(failed ? 1 : 0);
