async (page) => {
  const percentile = (data, p) => { const sorted = [...data].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]; };
  const report = { method: 'Chromium headed, événements souris Playwright réels. Les durées CPU excluent le transfert GPU et la latence écran. La cadence de peinture inclut le rythme du pilote de test.', viewport: { width: 1440, height: 900 } };
  await page.setViewportSize(report.viewport);
  await page.goto('http://127.0.0.1:5194/?step=makeup'); await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready);
  await page.waitForTimeout(4200);
  report.idle = await page.evaluate(() => {
    const { frameTimesMs, ...data } = window.__makeupLab.diagnostics();
    return { ...data, frameTimesMs };
  });
  const reset = page.getByRole('button', { name: 'Effacer tous les gestes', exact: true });
  if (await reset.isEnabled()) await reset.click();
  await page.waitForFunction(() => window.__makeupLab.diagnostics().strokes === 0);
  const points = Array.from({ length: 80 }, (_, i) => ({ u: .7 + .08 * i / 79, v: .47 + .012 * Math.sin(i / 79 * Math.PI * 2) }));
  const screen = await page.evaluate(points => points.map(uv => window.__makeupLab.screenPoint(uv)), points);
  const paints = [], compositions = [], frameTimes = [];
  await page.mouse.move(screen[0].x, screen[0].y); await page.mouse.down();
  for (const point of screen) {
    await page.mouse.move(point.x, point.y);
    const data = await page.evaluate(() => { const d = window.__makeupLab.diagnostics(); return { paint: d.lastPaintMs, compose: d.lastComposeMs, frame: d.frameTimesMs.at(-1) }; });
    paints.push(data.paint); compositions.push(data.compose); if (data.frame) frameTimes.push(data.frame);
  }
  await page.mouse.up(); await page.mouse.move(700, 30);
  report.painting = { samples: paints.length, paintCpuP50Ms: percentile(paints, .5), paintCpuP95Ms: percentile(paints, .95), composeCpuP50Ms: percentile(compositions, .5), composeCpuP95Ms: percentile(compositions, .95), driverObservedFrameP50Ms: percentile(frameTimes, .5), driverObservedFrameP95Ms: percentile(frameTimes, .95) };
  if (await reset.isEnabled()) await reset.click();
  await page.reload(); await page.waitForFunction(() => window.__makeupLab?.diagnostics().strokes >= 3);
  return report;
}
