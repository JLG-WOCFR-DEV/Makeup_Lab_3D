async (page) => {
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const report = { checks: [] };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:5194/?backend=webgl&step=makeup');
  await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready);
  report.fallback = await page.evaluate(() => { const { frameTimesMs, ...info } = window.__makeupLab.diagnostics(); return info; });
  assert(report.fallback.backend === 'WebGL2', 'Le backend forcé doit être WebGL2.');
  assert(report.fallback.compute.status === 'unavailable', 'WebGL2 ne doit pas prétendre exécuter du compute.');
  const count = await page.evaluate(() => window.__makeupLab.exportLook().strokes.length);
  const screen = await page.evaluate(() => window.__makeupLab.screenPoint({ u: .74, v: .47 }));
  await page.mouse.click(screen.x, screen.y);
  await page.waitForFunction(count => window.__makeupLab.diagnostics().strokes > count, count);
  await page.screenshot({ path: 'output/playwright/08-webgl-fallback.png' });
  report.checks.push('WebGL2 réel : rendu et dépôt CPU utilisables, compute annoncé indisponible');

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
