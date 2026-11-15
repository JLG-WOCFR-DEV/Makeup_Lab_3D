async (page) => {
  await page.goto('http://127.0.0.1:5194/?step=makeup');
  await page.waitForFunction(() => window.__makeupLab?.diagnostics().ready);
  const qualification = await page.evaluate(async () => {
    const module = await import('/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/gpu-qualification.ts');
    return await module.qualifyGPUPaint(window.__makeupLab.renderer);
  });
  const benchmark = await page.evaluate(async () => {
    const module = await import('/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/gpu-qualification.ts');
    return await module.benchmarkGPUPaint();
  });
  return { qualification, benchmark };
}
