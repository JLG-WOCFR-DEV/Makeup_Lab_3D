import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { CATALOG, createStudyLook, kitFrom, setLookFlow, type BrushStroke } from '../packages/domain/src';

export async function runContactStudio() {
  let snapshot: StudioSnapshot;
  const options: StudioOptions = {
    tool: 'deposit',
    productId: 'fond-teint-clair',
    radius: 0.045,
    pressure: 0.7,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    brush: 'angled',
    brushAngle: 0.6,
    faceTarget: 'leftCheekbone',
  };
  const active = new Studio(document.querySelector('#stage')!, document.querySelector('#atlas')!, options, value => {
    snapshot = value;
  });
  try {
    await active.init();
    if (snapshot!.error) throw new Error(snapshot!.error);
    await active.load(setLookFlow(createStudyLook(kitFrom(CATALOG, ['fond-teint-clair'])), false));
    active.view('front');
    const canvas = document.querySelector<HTMLCanvasElement>('#stage canvas')!;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const send = (type: string, uv: { u: number; v: number }, buttons = 0) => {
      const point = active.screenPoint(uv);
      if (!point) throw new Error('Point hors surface.');
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    };
    const at = { u: 0.72, v: 0.52 };
    send('pointermove', at);
    send('pointerdown', at, 1);
    send('pointermove', { u: 0.735, v: 0.52 }, 1);
    send('pointerup', { u: 0.735, v: 0.52 });
    const look = active.exportLook(),
      strokes = look.strokes as BrushStroke[];
    if (
      look.schemaVersion !== '0.8.0' ||
      !strokes.length ||
      strokes.some(
        stroke =>
          stroke.contact?.brush !== 'angled' ||
          stroke.contact.target !== 'leftCheekbone' ||
          stroke.samples.some(sample => sample.angleRad !== 0.6),
      )
    )
      throw new Error('Le geste réel ne porte pas son contact.');
    // Undo/redo replay; compare the second redo to the first (live frames have their own chronology).
    await active.undo();
    if (active.exportLook().strokes.length >= strokes.length) throw new Error('Annulation inactive.');
    await active.redo();
    const before = (await active.captureProject()).checkpoint;
    await active.undo();
    await active.redo();
    const after = (await active.captureProject()).checkpoint;
    const a = new Uint32Array(before.material.buffer),
      b = new Uint32Array(after.material.buffer);
    let changed = 0,
      nonEmpty = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) changed++;
      if (a[i]) nonEmpty++;
    }
    if (changed || !nonEmpty) throw new Error(`Historique différent ou vide : ${changed}, ${nonEmpty}`);
    send('pointermove', at);
    await new Promise(resolve => setTimeout(resolve, 180));
    active.screenshot();
    const capture = document.createElement('img');
    capture.id = 'capture';
    capture.alt = 'Curseur du pinceau sur la pommette et zone sélectionnée';
    capture.src = active.screenshot();
    document.body.append(capture);
    return {
      passed: true,
      backend: snapshot!.paintingBackend,
      strokes: strokes.length,
      contact: strokes[0]!.contact,
      angle: strokes[0]!.samples[0]!.angleRad,
      changedAfterRedo: changed,
      nonEmpty,
    };
  } finally {
    active.dispose();
  }
}
