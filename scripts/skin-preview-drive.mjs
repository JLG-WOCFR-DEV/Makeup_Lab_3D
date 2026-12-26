// skin-preview-v1 : la peau réduite du premier visage est bien remplacée par la définitive, sur les neuf visages.
// PROOF_URL, MBPS (20 par défaut), FACES=tuya,aoi. À la seconde visite, fichiers en cache, la définitive doit être là dès la première image. Aucune image n'est écrite.
import { address, DESKTOP, launchStudio } from './studio-ui.mjs';
const mbps = Number(process.env.MBPS ?? 20),
  faces = (process.env.FACES ?? 'makeup-neutral,vivian,tuya,asha,zuri,ada,aera,aoi,lani').split(',');
const sizes = () => {
  const surface = window.__makeupLab.surface,
    skin = surface.paintMesh.material,
    backend = window.__makeupLab.renderer.backend;
  return [skin.roughnessMap, skin.normalMap].map(map => backend.get(map).texture?.width ?? 0).join();
};
const browser = await launchStudio();
let failed = 0;
const visit = async (page, cdp, throughput) => {
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: throughput > 0 ? 20 : 0,
    downloadThroughput: throughput,
    uploadThroughput: throughput,
  });
  const started = Date.now();
  await page.goto(address('?step=makeup'), { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__makeupLab?.snapshot.ready, null, { timeout: 120000, polling: 30 });
  const face = Date.now() - started;
  await page.waitForTimeout(60);
  const first = await page.evaluate(sizes);
  // Octets réellement transférés pour les versions réduites : quelques en-têtes seulement quand le cache a servi.
  const previews = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter(entry => entry.name.endsWith('.preview.webp'))
      .map(entry => entry.transferSize / entry.encodedBodySize),
  );
  await page.waitForFunction(() => !window.__makeupLab.arriving, null, { timeout: 120000 });
  await page.waitForTimeout(400);
  return {
    face,
    first,
    cached: previews.length === 3 && previews.every(part => part < 0.5),
    last: await page.evaluate(sizes),
    complete: Date.now() - started,
  };
};
try {
  for (const face of faces) {
    const context = await browser.newContext(DESKTOP),
      page = await context.newPage(),
      errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.addInitScript(id => {
      localStorage.setItem('makeup-lab.face.v1', id);
      // Le navigateur ne retient que 250 fichiers : les modules du serveur de développement en chassaient les versions réduites.
      performance.setResourceTimingBufferSize(4000);
    }, face);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    const slow = await visit(page, cdp, mbps * 125000),
      again = await visit(page, cdp, -1),
      shown = await page.evaluate(() => window.__makeupLab.surface.metahumanFace),
      ok =
        shown === face &&
        slow.first === '512,1024' &&
        slow.last === '2048,2048' &&
        !slow.cached &&
        again.cached &&
        again.first === '2048,2048' &&
        again.last === '2048,2048' &&
        !errors.length &&
        !(await page.evaluate(() => window.__makeupLab.snapshot.skinError));
    if (!ok) failed++;
    console.log(ok ? '✓' : '✗', shown, JSON.stringify({ slow, again, errors }));
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `peau réduite : ${failed} en échec` : 'peau réduite : OK');
process.exitCode = failed ? 1 : 0;
