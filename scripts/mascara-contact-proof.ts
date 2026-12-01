import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { applicationKit } from '../apps/web-studio/src/kit';
import { EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const require = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
export async function run() {
  let snapshot: StudioSnapshot;
  const options: StudioOptions = {
    tool: 'deposit',
    productId: 'mascara-brun-free',
    brush: 'spoolie',
    radius: 0.018,
    pressure: 0.6,
    flow: 0.8,
    brushLoad: 0.7,
    brushUnlimited: true,
    before: false,
    view: 'material',
    lighting: 'ring',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'none',
    ambientOcclusion: false,
  };
  const studio = new Studio(document.querySelector('#stage')!, document.querySelector('#atlas')!, options, value => {
    snapshot = value;
  });
  const runtime = studio as unknown as {
    surface: AvatarSurface;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGPURenderer;
    layerJob: Promise<void> | null;
    hit(x: number, y: number): THREE.Intersection | undefined;
  };
  const report: Record<string, unknown> = {},
    captures: Record<string, string> = {};
  const progress = (text: string) => {
    document.querySelector('#status')!.textContent = text;
    console.log(text);
  };
  const settled = async () => {
    const until = performance.now() + 120000;
    await wait(60);
    while (!studio.canMutate() || runtime.layerJob || runtime.surface?.fiberContactsPending) {
      if (snapshot!.error || performance.now() > until) throw new Error(snapshot!.error ?? 'Attente Studio expirée.');
      await wait(30);
    }
  };
  try {
    progress('Initialisation mascara');
    await studio.init();
    await settled();
    await studio.setKit(applicationKit(['mascara-brun']));
    await settled();
    // Comme la sélection UI après changement de trousse : le produit choisi active ses cils.
    studio.setOptions({ ...options });
    await settled();
    studio.pinFaceMotion(new Float32Array(16));
    studio.view('eyes');
    await wait(200);
    const canvas = runtime.renderer.domElement;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const event = (type: string, point: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 41,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    const screen = (point: THREE.Vector3) => {
      const p = point.clone().project(runtime.camera),
        rect = canvas.getBoundingClientRect();
      return { x: rect.left + ((p.x + 1) * rect.width) / 2, y: rect.top + ((1 - p.y) * rect.height) / 2 };
    };
    const pick = (point: { x: number; y: number }) => {
      const start = performance.now(),
        hit = runtime.hit(point.x, point.y);
      times.push(performance.now() - start);
      return (
        hit && {
          surface:
            (hit.object as THREE.Mesh).material &&
            ((hit.object as THREE.Mesh).material as THREE.Material).userData.makeupSurface,
          uv: runtime.surface.paintUV(hit),
        }
      );
    };
    const times: number[] = [];
    let lashes!: THREE.Mesh;
    runtime.surface.root.traverse(object => {
      if (object instanceof THREE.Mesh && (object.material as THREE.Material).userData.makeupSurface === 'eyelashes')
        lashes = object;
    });
    require(lashes, 'Cils absents.');
    const stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides;
    const point = (fibre: number, ring: number) => {
      const p = new THREE.Vector3();
      for (let s = 0; s < EYELASH_FIBRES.sides; s++)
        p.add(lashes.getVertexPosition(fibre * stride + ring * EYELASH_FIBRES.sides + s, new THREE.Vector3()));
      return p.multiplyScalar(1 / EYELASH_FIBRES.sides).applyMatrix4(lashes.matrixWorld);
    };
    const groups: number[][] = [[], [], [], []];
    for (let f = 0; f < lashes.geometry.userData.eyelashes.count; f++) {
      const p = point(f, 3),
        at = screen(p),
        hit = pick(at);
      if (hit?.surface === 'eyelashes')
        groups[(p.x > 0 ? 2 : 0) + (lashes.geometry.userData.eyelashRows[f] ? 0 : 1)]!.push(f);
    }
    const anchors = groups.flatMap((list, group) =>
      [0.25, 0.5, 0.75].map(fraction => ({ group, fibre: list[Math.floor((list.length - 1) * fraction)]! })),
    );
    require(anchors.every(anchor => Number.isInteger(anchor.fibre)), 'Une rangée sans ancre visible.');
    captures.before = studio.screenshot();
    progress('Refus peau et globe');
    const forbidden = [
      { u: 0.27, v: 0.48 },
      { u: 0.5, v: 0.8 },
    ].map(uv => studio.screenPoint(uv, 'skin')!);
    runtime.surface.root.traverse(object => {
      if (object instanceof THREE.Mesh && (object.material as THREE.Material).userData.makeupSurface === 'eyes') {
        object.geometry.computeBoundingBox();
        forbidden.push(
          screen(object.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(object.matrixWorld)),
        );
      }
    });
    const beforeRefusals = studio.exportLook().strokes.length;
    for (const at of forbidden) {
      require(!pick(at), 'Le goupillon atteint une surface sans cil.');
      event('pointermove', at);
      event('pointerdown', at, 1);
      await wait(40);
      event('pointerup', at);
    }
    require(studio.exportLook().strokes.length === beforeRefusals, 'Un raté a peint la peau.');
    const passes = [];
    for (let pass = 0; pass < 2; pass++) {
      progress(`Dépôt réel sur les quatre rangées, passage ${pass + 1}`);
      if (pass) {
        const weights = new Float32Array(16);
        weights.fill(0.25, 0, 4);
        studio.pinFaceMotion(weights);
        await wait(150);
      }
      const before = studio.exportLook().strokes.length;
      let hits = 0,
        missing = 0;
      for (const anchor of anchors) {
        await settled();
        const start = screen(point(anchor.fibre, 3));
        start.x += 1;
        event('pointermove', start);
        event('pointerdown', start, 1);
        for (let ring = 3; ring <= 14; ring++) {
          await wait(20);
          const at = screen(point(anchor.fibre, ring));
          at.x += 1;
          if (pick(at)?.surface === 'eyelashes') hits++;
          else missing++;
          event('pointermove', at, 1);
        }
        event('pointerup', screen(point(anchor.fibre, 14)));
        await settled();
      }
      const look = studio.exportLook(),
        strokes = look.strokes.slice(before),
        regions = [...new Set(strokes.map(stroke => look.layers.find(layer => layer.id === stroke.layerId)!.region))];
      require(regions.includes('rightEyelashes') &&
        regions.includes('leftEyelashes') &&
        regions.every(region =>
          region.endsWith('Eyelashes'),
        ), 'Le mascara doit rester exclusivement sur les deux yeux.');
      require(strokes.every(stroke => stroke.grooming), 'Le coiffage doit accompagner le dépôt.');
      require(hits / (hits + missing) > 0.9, 'Contacts trop souvent perdus sur les fibres mobiles.');
      passes.push({ pass, hits, missing, strokes: strokes.length, regions });
      captures[`pass${pass + 1}`] = studio.screenshot();
    }
    progress('Contrôle des champs, de l’arrière et du coût');
    const { look, checkpoint } = await studio.captureProject();
    const painted = checkpoint.layout.tiles
      .filter(tile =>
        checkpoint.material
          .subarray(tile.offset * 4, (tile.offset + tile.width * tile.height) * 4)
          .some(value => value > 0),
      )
      .map(tile => look.layers.find(layer => layer.id === tile.id)!.region);
    require(painted.length === 2 &&
      painted.every(region =>
        region.endsWith('Eyelashes'),
      ), 'Les champs doivent enduire les deux surfaces de cils uniquement.');
    const pose = runtime.camera.position.clone(),
      target = point(anchors[0]!.fibre, 8);
    runtime.camera.position.set(0, target.y, -50);
    runtime.camera.lookAt(target);
    runtime.camera.updateMatrixWorld(true);
    require(!pick(screen(target)), 'Capture des cils à travers le crâne.');
    runtime.camera.position.copy(pose);
    studio.view('eyes');
    studio.pinFaceMotion(new Float32Array(16));
    await wait(200);
    times.sort((a, b) => a - b);
    Object.assign(report, {
      passed: true,
      passes,
      painted,
      anchors,
      refusedTargets: forbidden.length,
      backend: snapshot!.paintingBackend,
      renderBackend: snapshot!.backend,
      contacts: runtime.surface.fiberContacts,
      contactErrors: runtime.surface.fiberContactErrors,
      pickingMs: {
        samples: times.length,
        median: times[Math.floor(times.length / 2)],
        p95: times[Math.floor(times.length * 0.95)],
        max: times.at(-1),
      },
    });
    require(!runtime.surface.fiberContactErrors.length, 'Erreur de résolution des contacts de fibres.');
    captures.after = studio.screenshot();
    Object.assign(window, { mascaraCaptures: captures, mascaraStudio: studio });
    return report;
  } catch (error) {
    Object.assign(window, { mascaraCaptures: captures });
    studio.dispose();
    return { ...report, passed: false, error: String(error) };
  }
}
