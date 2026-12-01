/** Browser proof: dispatch through the production controls, without a Studio or storage. */
export async function verifyLightingZoom() {
  const check = (value: boolean, message: string) => {
    if (!value) throw new Error(message);
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 35));
  const waitFor = async (test: () => boolean) => {
    const start = performance.now();
    while (!test()) {
      if (performance.now() - start > 15000) throw new Error('Interface de preuve indisponible');
      await settle();
    }
  };
  const button = (name: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      node => (node.getAttribute('aria-label') ?? node.textContent?.trim()) === name,
    )!;
  const click = async (name: string) => {
    button(name).click();
    await settle();
  };
  const report = document.createElement('pre');
  report.id = 'zoom-report';
  document.body.append(report);
  try {
    await waitFor(() => !!button('Voir les 15 éclairages'));
    await click('Voir les 15 éclairages');
    await click('Comparer à deux');
    await click('Studio doux');
    await click('Rembrandt');
    await click('Comparer en grand');
    await waitFor(() => document.querySelectorAll('.lighting-zoom-image img').length === 2);
    const panels = Array.from(document.querySelectorAll<HTMLDivElement>('.lighting-zoom-viewport'));
    const scale = () => Number(document.querySelector<HTMLInputElement>('.lighting-zoom-range input')!.value);
    const transforms = () =>
      panels.map(node => node.querySelector<HTMLElement>('.lighting-zoom-image')!.style.transform);
    const same = () => check(transforms()[0] === transforms()[1], 'Les deux cadrages divergent');
    const sources = () =>
      Array.from(document.querySelectorAll<HTMLImageElement>('.lighting-zoom-image img'))
        .map(image => image.src)
        .join('|');
    const originalSources = sources(),
      captureCount = document.documentElement.dataset.captureCount;
    const key = async (panel: HTMLElement, value: string, ctrlKey = false) => {
      const event = new KeyboardEvent('keydown', { key: value, ctrlKey, bubbles: true, cancelable: true });
      panel.dispatchEvent(event);
      await settle();
      return event;
    };
    await click('Yeux');
    check(scale() === 250, 'Le raccourci yeux ne zoome pas');
    same();
    await click('Lèvres');
    check(scale() === 350, 'Le raccourci lèvres ne zoome pas');
    same();
    await click('Vue entière');
    check(scale() === 100, 'Le retour à la vue entière échoue');
    const box = panels[0]!.getBoundingClientRect(),
      x = box.left + box.width * 0.55,
      y = box.top + box.height * 0.45;
    const wheel = new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: -200, bubbles: true, cancelable: true });
    panels[0]!.dispatchEvent(wheel);
    await settle();
    check(wheel.defaultPrevented && scale() > 100, 'La molette ne zoome pas localement');
    same();
    const outside = new WheelEvent('wheel', { deltaY: -200, bubbles: true, cancelable: true });
    button('Vue entière').dispatchEvent(outside);
    check(!outside.defaultPrevented, 'La molette hors portrait est capturée');
    await key(panels[1]!, 'Home');
    await key(panels[1]!, '+');
    check(scale() === 125, 'Le clavier ne zoome pas depuis le second portrait');
    same();
    const protectedKey = await key(panels[1]!, '+', true);
    check(!protectedKey.defaultPrevented && scale() === 125, 'Le raccourci navigateur est détourné');
    await click('Yeux');
    const beforePan = transforms()[0];
    await key(panels[1]!, 'ArrowRight');
    check(transforms()[0] !== beforePan, 'Le déplacement clavier est inactif');
    same();
    const panel = panels[0]!,
      capture = panel.setPointerCapture,
      release = panel.releasePointerCapture,
      has = panel.hasPointerCapture,
      captured = new Set<number>();
    // Browser capture rejects synthetic pointer IDs. Only the isolated fixture substitutes it.
    panel.setPointerCapture = id => {
      captured.add(id);
    };
    panel.hasPointerCapture = id => captured.has(id);
    panel.releasePointerCapture = id => {
      captured.delete(id);
      panel.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: id, bubbles: true }));
    };
    const pointer = async (type: string, id: number, dx: number, dy = 0, pointerType = 'mouse') => {
      panel.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType,
          clientX: x + dx,
          clientY: y + dy,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          bubbles: true,
        }),
      );
      await settle();
    };
    try {
      const beforeDrag = transforms()[0];
      await pointer('pointerdown', 1, 0);
      await pointer('pointermove', 1, 40, 20);
      await pointer('pointerup', 1, 40, 20);
      check(transforms()[0] !== beforeDrag && !captured.size, 'Le glisser ou sa libération échoue');
      same();
      await pointer('pointerdown', 2, 0);
      await pointer('pointercancel', 2, 0);
      const cancelled = transforms()[0];
      await pointer('pointermove', 2, 80);
      check(transforms()[0] === cancelled, 'Un pointeur annulé continue à déplacer');
      await pointer('pointerdown', 3, 0);
      panel.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 3, bubbles: true }));
      const lost = transforms()[0];
      await pointer('pointermove', 3, 80);
      check(transforms()[0] === lost, 'La perte de capture laisse un glisser actif');
      await pointer('pointerdown', 4, 0);
      window.dispatchEvent(new Event('blur'));
      const blurred = transforms()[0];
      await pointer('pointermove', 4, 80);
      check(transforms()[0] === blurred, 'Le flou laisse un glisser actif');
      await click('Vue entière');
      await key(panel, '+');
      await key(panel, '+');
      await key(panel, '+');
      await key(panel, '+');
      await pointer('pointerdown', 5, -50, 0, 'touch');
      await pointer('pointerdown', 6, 50, 0, 'touch');
      await pointer('pointermove', 6, 100, 0, 'touch');
      check(scale() === 300, 'Le pincement ne zoome pas à 300 %');
      same();
      await pointer('pointerup', 6, 100, 0, 'touch');
      const remaining = transforms()[0];
      await pointer('pointermove', 5, -40, 0, 'touch');
      check(transforms()[0] !== remaining, 'Le doigt restant ne déplace plus');
      await pointer('pointerup', 5, -40, 0, 'touch');
      same();
    } finally {
      panel.setPointerCapture = capture;
      panel.releasePointerCapture = release;
      panel.hasPointerCapture = has;
    }
    await key(panels[1]!, 'Home');
    check(scale() === 100, 'Début ne réinitialise pas');
    same();
    check(
      sources() === originalSources && document.documentElement.dataset.captureCount === captureCount,
      'Le zoom relance les captures',
    );
    report.textContent = JSON.stringify(
      {
        passed: true,
        synchronized: true,
        wheel: true,
        keyboard: true,
        drag: true,
        pinch: true,
        cancellation: true,
        blur: true,
        protectedContexts: true,
        noRecapture: true,
      },
      null,
      2,
    );
  } catch (error) {
    report.textContent = JSON.stringify({ passed: false, error: String(error) }, null, 2);
  }
}
