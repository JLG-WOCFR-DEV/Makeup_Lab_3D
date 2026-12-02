import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { applicationKit } from '../apps/web-studio/src/kit';
import { createStudyLook, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { prepareAlarMapping } from '../apps/web-studio/src/alar-mapping';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const require = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
export async function run() {
  let snapshot: StudioSnapshot;
  const options: StudioOptions = {
    tool: 'deposit',
    productId: 'fond-teint-clair-free',
    brush: 'kabuki',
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
    controls: { target: THREE.Vector3; update(): void };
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
    await wait(80);
    while (!studio.canMutate() || runtime.layerJob) {
      if (snapshot!.error || performance.now() > until) throw new Error(snapshot!.error ?? 'Attente expirée.');
      await wait(30);
    }
  };
  try {
    progress('Chargement de l’ancien look de contrôle');
    await studio.init();
    await settled();
    const old = createStudyLook(applicationKit(['fond-teint-clair']));
    const layer = old.layers.find(layer => layer.region === 'faceSkin')!;
    for (let row = 0; row < 7; row++)
      old.strokes.push({
        id: `legacy-${row}`,
        layerId: layer.id,
        mode: 'deposit',
        applicator: 'soft-brush',
        radiusUV: 0.045,
        load: 0.8,
        seed: row,
        samples: Array.from({ length: 23 }, (_, i) => ({
          uv: { u: 0.39 + i * 0.01, v: 0.405 + row * 0.015 },
          tMs: i * 16,
          pressure: 0.8,
          angleRad: 0,
        })),
      } as BrushStroke);
    parseLook(JSON.stringify(old));
    await studio.load(old);
    studio.setOptions({ ...options });
    studio.pinFaceMotion(new Float32Array(16));
    await settled();
    const prefix = JSON.stringify(old.strokes),
      mesh = runtime.surface.paintMesh,
      geometry = mesh.geometry,
      index = geometry.index!;
    const mapping = prepareAlarMapping(geometry),
      selected = new Set(mapping.ids);
    const patches: { triangle: number; ids: number[]; point: THREE.Vector3 }[][] = [[], []];
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (!ids.some(id => selected.has(id))) continue;
      const point = ids
        .reduce((sum, id) => sum.add(mesh.getVertexPosition(id, new THREE.Vector3())), new THREE.Vector3())
        .multiplyScalar(1 / 3)
        .applyMatrix4(mesh.matrixWorld);
      patches[point.x < 0 ? 0 : 1]!.push({ triangle: i / 3, ids, point });
    }
    const canvas = runtime.renderer.domElement;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const screen = (point: THREE.Vector3) => {
      const p = point.clone().project(runtime.camera),
        rect = canvas.getBoundingClientRect();
      return { x: rect.left + ((p.x + 1) * rect.width) / 2, y: rect.top + ((1 - p.y) * rect.height) / 2 };
    };
    const event = (type: string, point: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 55,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    const frame = async (side: number) => {
      const target = patches[side]!.reduce((sum, entry) => sum.add(entry.point), new THREE.Vector3()).multiplyScalar(
        1 / patches[side]!.length,
      );
      runtime.camera.position.copy(target).add(new THREE.Vector3(side ? 6 : -6, 2, 13));
      runtime.controls.target.copy(target);
      runtime.controls.update();
      await wait(150);
    };
    const shadeState = () =>
      mapping.ids.reduce((sum, id) => sum + (geometry.getAttribute('lidUV').getZ(id) >= 1 ? 1 : 0), 0);
    require(shadeState() === 0, 'L’ancien look ne doit pas activer le raccord sans retouche.');
    for (const side of [0, 1]) {
      await frame(side);
      captures[`before-${side}`] = studio.screenshot();
    }
    const gestures = [];
    for (const side of [0, 1]) {
      progress(`Retouche réelle du pli ${side}`);
      await frame(side);
      await settled();
      const visible = patches[side]!.filter(entry => {
        const at = screen(entry.point),
          hit = runtime.hit(at.x, at.y);
        return hit?.object === mesh && hit.point.distanceTo(entry.point) < 0.0001 && runtime.surface.paintUV(hit);
      }).sort((a, b) => a.point.y - b.point.y);
      require(visible.length > 10, 'Poche alaire non accessible avant le premier geste.');
      const points = Array.from({ length: 16 }, (_, i) =>
        screen(visible[Math.floor((i * (visible.length - 1)) / 15)]!.point),
      );
      const before = studio.exportLook().strokes.length;
      event('pointermove', points[0]!);
      event('pointerdown', points[0]!, 1);
      for (const at of points) {
        await wait(22);
        event('pointermove', at, 1);
      }
      event('pointerup', points.at(-1)!);
      await settled();
      const look = studio.exportLook(),
        strokes = look.strokes.slice(before);
      require(strokes.length > 0 &&
        strokes.every(
          stroke => stroke.surface?.boundary === 'skin-boundary-v1',
        ), 'Retouche non enregistrée avec le raccord versionné.');
      require(JSON.stringify(look.strokes.slice(0, old.strokes.length)) ===
        prefix, 'Un ancien geste a été réinterprété.');
      require(shadeState() === mapping.ids.length, 'Le shader n’a pas activé la poche.');
      gestures.push({
        side,
        visible: visible.length,
        strokes: strokes.length,
        regions: [...new Set(strokes.map(stroke => look.layers.find(layer => layer.id === stroke.layerId)!.region))],
      });
      event('pointerleave', { x: -100, y: -100 });
      await wait(100);
      captures[`after-${side}`] = studio.screenshot();
    }
    progress('Restauration de l’ancien look et rejeu de la retouche');
    const retouched = studio.exportLook();
    await studio.load(old);
    await settled();
    require(shadeState() === 0, 'L’ouverture de l’ancien look doit restaurer le mapping initial.');
    await frame(0);
    captures.restored = studio.screenshot();
    await studio.load(retouched);
    await settled();
    require(shadeState() === mapping.ids.length, 'Le rejeu doit retrouver le raccord.');
    await frame(0);
    captures.replayed = studio.screenshot();
    Object.assign(report, {
      passed: true,
      backend: snapshot!.paintingBackend,
      renderBackend: snapshot!.backend,
      oldVersion: old.schemaVersion,
      newVersion: retouched.schemaVersion,
      components: mapping.components,
      patchedVertices: mapping.ids.length,
      gestures,
      oldPrefixUnchanged: true,
      oldMappingRestored: true,
      retouchedMappingRestored: true,
    });
    Object.assign(window, { alarCaptures: captures, alarStudio: studio });
    return report;
  } catch (error) {
    Object.assign(window, { alarCaptures: captures });
    studio.dispose();
    return { ...report, passed: false, error: String(error) };
  }
}
