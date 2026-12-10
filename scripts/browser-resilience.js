async (page) => {
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const report = { checks: [] };
  await page.setViewportSize({ width: 1440, height: 900 });
  // Sans WebGPU, le studio refuse de démarrer avec un message clair (plus de repli WebGL2 depuis le 10 décembre 2026).
  const noGPU = await page.context().newPage();
  await noGPU.addInitScript(() => { delete Navigator.prototype.gpu; });
  await noGPU.goto('http://127.0.0.1:5194/?step=makeup');
  await noGPU.waitForFunction(() => window.__makeupLab?.diagnostics().error);
  report.noWebGPU = await noGPU.evaluate(() => window.__makeupLab.diagnostics().error);
  assert(report.noWebGPU.includes('WebGPU'), 'Sans WebGPU, le studio doit le dire au lieu de basculer en WebGL2.');
  await noGPU.close();
  report.checks.push('Sans WebGPU : refus explicite, aucun repli WebGL2');

  await page.goto('http://127.0.0.1:5194/?step=makeup');
  await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready);
  report.deviceLoss = await page.evaluate(async () => {
    // Destroy only this test page's real GPU device; this exercises the renderer callback.
    const instance = window.__makeupLab;
    instance.renderer.backend.device.destroy();
    await new Promise(resolve => setTimeout(resolve, 150));
    return { error: instance.diagnostics().error, savedStrokes: instance.exportLook().strokes.length };
  });
  assert(report.deviceLoss.error?.includes('GPU perdue'), 'La perte réelle du device doit produire un état explicite.');
  await page.getByRole('alert').waitFor();
  assert(await page.getByRole('button', { name: 'Exporter', exact: true }).isEnabled(), 'Les gestes doivent rester exportables après la perte GPU.');
  await page.screenshot({ path: 'output/playwright/09-device-lost.png' });
  await page.getByRole('button', { name: 'Recharger le studio', exact: true }).click();
  await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready && !window.__makeupLab.diagnostics().error);
  report.checks.push('Perte réelle du GPU : message, données exportables, récupération par rechargement');

  await page.route('**/assets/canonical/canonical_face_model.obj', route => route.fulfill({ status: 404, body: 'Missing test asset' }));
  await page.reload();
  await page.getByRole('alert').waitFor();
  assert((await page.getByRole('alert').innerText()).includes('404'), 'Un asset absent doit être signalé.');
  await page.unroute('**/assets/canonical/canonical_face_model.obj');
  await page.reload(); await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready);
  report.checks.push('Asset manquant : erreur contrôlée et reprise après restauration');
  return report;
}
