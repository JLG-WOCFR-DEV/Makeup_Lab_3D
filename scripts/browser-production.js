async (page) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:5194/?step=makeup');
  await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready);
  const point = await page.evaluate(() => window.__makeupLab.screenPoint({ u: .74, v: .47 }));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:5196/');
  await page.getByRole('button', { name: /^Blush poudre/ }).waitFor();
  await page.waitForFunction(() => !document.querySelector('button[aria-label="Importer un look"]').disabled);
  if (await page.evaluate(() => Boolean(window.__makeupLab))) throw new Error('Le hook de test ne doit pas être exposé dans le build de production.');
  await page.mouse.click(point.x, point.y);
  await page.getByText('1 geste', { exact: true }).waitFor();
  await page.getByRole('button', { name: '¾ gauche', exact: true }).click();
  await page.getByRole('button', { name: 'Diagnostics', exact: true }).click();
  await page.getByText('Vérifié', { exact: false }).waitFor();
  await page.getByText('Calcul WebGPU · état sur GPU', { exact: true }).waitFor();
  await page.screenshot({ path: 'output/playwright/10-production.png' });
  if (errors.length) throw new Error(errors.join('; '));
  const result = { build: 'Production Vite', checks: ['Initialisation WebGPU', 'Compute vérifié', 'Peinture WebGPU active', 'Pinceau par événement souris', 'Rotation du visage', 'Hook de test absent'], errors };
  await page.goto('http://127.0.0.1:5194/?step=makeup');
  await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready);
  return result;
}
