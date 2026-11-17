import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { applicationKit } from '../apps/web-studio/src/kit';
import {
  boundaryFinishLook,
  cosmeticSurfaceLook,
  createStudyLook,
  parseLook,
  type BrushStroke,
} from '../packages/domain/src';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { encodeProject, decodeProject } from '../packages/project-io/src/archive';
import type { RegionMasks } from '../apps/web-studio/src/region-masks';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const require = (ok: unknown, text: string) => {
  if (!ok) throw new Error(text);
};
const maxError = (a: Float32Array, b: Float32Array) => {
  let e = 0;
  for (let i = 0; i < a.length; i++) e = Math.max(e, Math.abs(a[i]! - b[i]!));
  return e;
};
const fieldsError = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  Math.max(
    maxError(a.material, b.material),
    maxError(a.scalar, b.scalar),
    maxError(a.brush!.values, b.brush!.values),
  );
export async function run() {
  let snapshot: StudioSnapshot;
  const options: StudioOptions = {
    tool: 'deposit',
    productId: 'fard-taupe-free',
    brush: 'blending',
    radius: 0.03,
    pressure: 0.65,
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
  const studio = new Studio(
    document.querySelector('#stage')!,
    document.querySelector('#atlas')!,
    options,
    (s) => {
      snapshot = s;
    },
  );
  const runtime = studio as unknown as {
    renderer: THREE.WebGPURenderer;
    regions: RegionMasks;
    layerJob: Promise<void> | null;
    surface: AvatarSurface;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
  };
  const captures: Record<string, string> = {},
    report: Record<string, unknown> = {},
    errors: string[] = [];
  (window as unknown as { proofCaptures: typeof captures }).proofCaptures = captures;
  const progress = (s: string) => {
    console.log(s);
    document.querySelector('#status')!.textContent = s;
  };
  const settled = async () => {
    await wait(100);
    const until = performance.now() + 120000;
    while (!studio.canMutate() || runtime.layerJob) {
      if (snapshot!.error) throw new Error(snapshot!.error);
      if (performance.now() > until) throw new Error('Studio indisponible.');
      await wait(30);
    }
  };
  const capture = async (name: string) => {
    await settled();
    runtime.renderer.domElement.dispatchEvent(new PointerEvent('pointerleave'));
    studio.screenshot();
    await wait(100);
    captures[name] = studio.screenshot();
  };
  try {
    progress('Initialisation du témoin poudre');
    await studio.init();
    await settled();
    studio.configureReplay({ scheduler: 'timeout' });
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener(
      'uncapturederror',
      (e) => errors.push(e.error.message),
    );
    const products = applicationKit(['fard-taupe']);
    await studio.setKit(products);
    await settled();
    const pose = new Float32Array(16);
    pose[0] = pose[1] = pose[2] = pose[3] = 1;
    studio.pinFaceMotion(pose);
    studio.view('eyes');
    const old = boundaryFinishLook(createStudyLook(products));
    old.layers = old.layers.filter(
      (l) => l.region === 'rightEyelid' || l.region === 'leftEyelid' || l.region === 'faceSkin',
    );
    if ('simulation' in old)
      old.simulation = { model: 'surface-flow-v1', tick: 120, flowEvents: [{ tick: 0, enabled: false }] };
    const clean = structuredClone(old);
    await studio.load(clean);
    await settled();
    await capture('bare');
    const sample = (u: number, v: number, tMs: number) => ({
      uv: { u, v },
      tMs,
      simulationTick: 0,
      pressure: 0.65,
      angleRad: 0,
    });
    for (let side = 0; side < 2; side++)
      for (let row = 0; row < 3; row++)
        for (let pass = 0; pass < 1; pass++) {
          const layer = old.layers.find((l) => l.region === (side ? 'leftEyelid' : 'rightEyelid'))!;
          const stroke: BrushStroke = {
            id: `powder-${side}-${row}-${pass}`,
            layerId: layer.id,
            mode: 'deposit',
            applicator: 'soft-brush',
            radiusUV: 0.028,
            load: 0.8,
            seed: 42,
            material: { model: 'surface-film-v1' },
            transfer: { model: 'finite-brush-v2', flow: 0.8 },
            contact: { model: 'brush-contact-v2', brush: 'blending', target: 'all' },
            surface: {
              model: 'continuous-skin-v1',
              layerIds: old.layers.map((l) => l.id),
              boundary: 'skin-boundary-v1',
            },
            samples: [
              sample(side ? 0.69 : 0.31, 0.63 + row * 0.015, 0),
              sample(side ? 0.59 : 0.41, 0.63 + row * 0.015, 1200),
            ],
          };
          old.strokes.push(stroke);
        }
    parseLook(JSON.stringify(old));
    progress('Ancienne poudre v0.17');
    await studio.load(old);
    await settled();
    const baseline = await studio.captureProject();
    await capture('v17');
    // Équivalence du shader historique sans specularIntensityNode et du nouveau chemin neutre.
    const material = runtime.surface.paintMesh.material as THREE.MeshPhysicalNodeMaterial,
      node = material.specularIntensityNode;
    material.specularIntensityNode = null;
    material.needsUpdate = true;
    await runtime.renderer.compileAsync(runtime.scene, runtime.camera);
    await capture('legacy-shader');
    require(captures.v17 === captures['legacy-shader'], 'Le nouveau chemin neutre change le rendu v17.');
    material.specularIntensityNode = node;
    material.needsUpdate = true;
    await runtime.renderer.compileAsync(runtime.scene, runtime.camera);
    progress('Même champ, réponse cosmétique v0.18');
    const modern = cosmeticSurfaceLook(old),
      primary = old.layers[0]!;
    const activation: BrushStroke = {
      id: 'finish-only',
      layerId: primary.id,
      mode: 'smudge',
      applicator: 'soft-brush',
      radiusUV: 0.03,
      load: 0,
      seed: 42,
      material: { model: 'surface-film-v1' },
      pickup: { model: 'brush-pickup-v2' },
      contact: { model: 'brush-contact-v2', brush: 'blending', target: 'all' },
      surface: {
        model: 'continuous-skin-v1',
        layerIds: old.layers.map((l) => l.id),
        boundary: 'skin-boundary-v1',
        response: 'cosmetic-surface-v1',
        continuation: true,
      },
      samples: [{ ...sample(0.35, 0.65, 0), simulationTick: 120 }],
    };
    modern.strokes = [...old.strokes, activation];
    parseLook(JSON.stringify(modern));
    await studio.load(modern);
    await settled();
    const finished = await studio.captureProject();
    await capture('v18');
    require(fieldsError(baseline.checkpoint, finished.checkpoint) === 0, 'La réponse a modifié les champs.');
    require(captures.v17 !== captures.v18, 'La poudre reste identique malgré la réponse spéculaire.');
    report.fieldsUnchanged = true;
    report.legacyShaderExact = true;
    await settled(); await studio.undo(); await settled(); await capture('activation-undone');
    require(captures['activation-undone'] === captures.v17, 'Annuler le premier marqueur ne restaure pas v17.');
    await settled(); await studio.redo(); await settled(); await capture('activation-redone');
    require(captures['activation-redone'] === captures.v18, 'Rétablir le premier marqueur ne restaure pas v18.');
    report.activationUndoExact = true;
    const shiny = structuredClone(modern);
    shiny.products[0]!.parameters.specular = 1;
    await studio.load(shiny);
    await settled();
    await capture('specular-one');
    require(captures['specular-one'] !== captures.v18, 'Le paramètre spéculaire est toujours ignoré.');
    await studio.load(modern);
    await settled();
    progress('Appui réel, champs et historique');
    const canvas = runtime.renderer.domElement;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const event = (type: string, p: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 28,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: p.x,
          clientY: p.y,
          bubbles: true,
        }),
      );
    const points = Array.from({ length: 20 }, (_, i) =>
      studio.screenPoint({ u: 0.31 + i * 0.004, v: 0.652 }),
    );
    require(points.every(Boolean), 'Trajet paupière absent.');
    event('pointermove', points[0]!);
    require(snapshot!.hover?.allowed, 'Paupière refusée.');
    event('pointerdown', points[0]!, 1);
    for (let i = 1; i < points.length; i++) {
      await wait(24);
      event('pointermove', points[i]!, 1);
    }
    event('pointerup', points.at(-1)!);
    await settled();
    const painted = await studio.captureProject();
    require(painted.look.strokes.length > modern.strokes.length, 'Appui non enregistré.');
    require(painted.look.strokes
      .slice(modern.strokes.length)
      .every((s) => s.surface?.response === 'cosmetic-surface-v1'), 'Nouveau geste sans réponse.');
    const cpu = new PaintAtlas(
      1024,
      runtime.regions.mask(painted.look),
      runtime.regions.gridsFor(painted.look),
    );
    cpu.replay(painted.look);
    report.fieldError = fieldsError(cpu.checkpoint(painted.look), painted.checkpoint);
    require((report.fieldError as number) < 1e-5, 'Champs CPU/GPU différents.');
    await settled();
    await studio.undo();
    await settled();
    const undone = await studio.captureProject();
    await settled();
    await studio.redo();
    await settled();
    require(fieldsError((await studio.captureProject()).checkpoint, painted.checkpoint) ===
      0, 'Redo différent.');
    await settled();
    await studio.undo();
    await settled();
    require(fieldsError((await studio.captureProject()).checkpoint, undone.checkpoint) ===
      0, 'Undo non répétable.');
    await studio.loadProject(await decodeProject(await encodeProject(finished)));
    await settled();
    await capture('archive');
    require(captures.archive === captures.v18, 'Archive change le rendu.');
    await studio.load(old);
    await settled();
    await capture('restored-v17');
    require(captures['restored-v17'] === captures.v17, 'Rendu historique non restauré.');
    await studio.load(clean);
    await settled();
    await capture('cleared');
    require(captures.cleared === captures.bare, 'La finition a laissé un effet après remise à zéro.');
    report.archiveExact = true;
    report.historyExact = true;
    report.oldRenderExact = true;
    report.emptySkinExact = true;
    report.errors = errors;
    require(!errors.length, 'Erreur GPU.');
    report.passed = true;
    return report;
  } catch (error) {
    return { ...report, passed: false, error: String(error) };
  }
}
