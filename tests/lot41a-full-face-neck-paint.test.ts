import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { loadNeckMapping } from '../apps/web-studio/src/neck-mapping';
import { FaceMotionRig } from '../apps/web-studio/src/face-motion-rig';
import { prepareAlarMapping } from '../apps/web-studio/src/alar-mapping';
import {
  prepareNeckSeam,
  prepareSkinBoundary,
  setNeckSeam,
  setSkinBoundary,
} from '../apps/web-studio/src/skin-boundary';
import { surfacePaintUV } from '../apps/web-studio/src/surface-picking';
import { placeBrushCursor } from '../apps/web-studio/src/brush-cursor';
import { HairPicker } from '../apps/web-studio/src/hair-picking';
import { applicationKit } from '../apps/web-studio/src/kit';
import {
  CATALOG,
  createStudyLook,
  deferredLayersLook,
  cosmeticSurfaceLook,
  withProductLayers,
  type BrushStroke,
} from '../packages/domain/src';
import {
  allowsPaintRegion,
  inOuterSkinDomain,
  outerSkinLook,
  outerSkinRadius,
  supportsOuterSkin,
} from '../packages/domain/src/outer-skin';
import { SURFACE_ISLANDS } from '../packages/domain/src/surface-cosmetics';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ, regionAt, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { Studio } from '../apps/web-studio/src/studio';
import { LayerSession } from '../apps/web-studio/src/layer-session';
import { PendingPointerStroke } from '../apps/web-studio/src/pending-pointer-stroke';
import { HoverReservations } from '../apps/web-studio/src/hover-reservations';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { StrokeStabilizer } from '../apps/web-studio/src/brush-assist';
import { outerSkinUV } from '../packages/domain/src/outer-skin';
import { sameBits } from './same-bits';

const canonical = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

const validAttr = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) =>
  a.getX(i) >= 0 && a.getX(i) <= 1 && a.getY(i) >= 0 && a.getY(i) <= 1;

async function loadMetaHumanSkin(id: string) {
  const folder = `apps/web-studio/public/assets/avatars/${id}/`;
  const manifest = JSON.parse(await readFile(folder + 'manifest.json', 'utf8'));
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(await readFile(folder + manifest.geometry)).buffer,
    '',
  );
  let mesh!: THREE.Mesh;
  scene.traverse(o => {
    if (o instanceof THREE.Mesh && (o.material as THREE.Material).userData.makeupSurface === 'skin') mesh = o;
  });
  vi.stubGlobal('fetch', async (p: string) => new Response(Uint8Array.from(await readFile(p))));
  try {
    await loadNeckMapping(mesh, folder, manifest.sha256);
  } finally {
    vi.unstubAllGlobals();
  }
  const meta = JSON.parse(readFileSync(folder + 'face-motion.json', 'utf8'));
  const rig = new FaceMotionRig(meta, Uint8Array.from(readFileSync(folder + meta.file)).buffer);
  rig.bind(mesh, 'skin');
  rig.bindLidUV(mesh);
  prepareAlarMapping(mesh.geometry);
  prepareSkinBoundary(mesh.geometry);
  prepareNeckSeam(mesh.geometry);
  scene.updateMatrixWorld(true);
  return { scene, mesh };
}

describe('Lot 41a — Couverture intégrale visage, menton, mâchoire et cou', () => {
  it.each(METAHUMAN_FACES)(
    '$label : zéro trou menton/mâchoire/bas du cou, parité CPU/GPU stricte et restauration bit à bit',
    async ({ id }) => {
      const { scene, mesh } = await loadMetaHumanSkin(id);
      try {
        const g = mesh.geometry;
        const pos = g.getAttribute('position');
        const uv0 = g.getAttribute('uv');
        const lid = g.getAttribute('lidUV');
        const neck = g.getAttribute('neckUV') as THREE.InterleavedBufferAttribute;
        const neckValid = g.getAttribute('neckPaintValid') as THREE.InterleavedBufferAttribute;
        const idx = g.index!;

        const origNeckArray = Float32Array.from(neck.data.array as Float32Array);
        const origLidArray = Float32Array.from(lid.array as Float32Array);

        // Mesure AVANT activation du raccord cou/menton
        const countMisses = () => {
          let chinJaw = 0,
            lowNeck = 0;
          for (let t = 0; t < idx.count; t += 3) {
            const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
            const cz = (pos.getZ(ids[0]!) + pos.getZ(ids[1]!) + pos.getZ(ids[2]!)) / 3;
            const cu = (uv0.getX(ids[0]!) + uv0.getX(ids[1]!) + uv0.getX(ids[2]!)) / 3;
            const cv = (uv0.getY(ids[0]!) + uv0.getY(ids[1]!) + uv0.getY(ids[2]!)) / 3;
            const isLid = ids.every(i => validAttr(lid, i));
            const isNeck =
              ids.every(i => validAttr(neck, i) && neckValid.getX(i) >= 1) &&
              Math.max(...ids.map(i => neck.getX(i))) - Math.min(...ids.map(i => neck.getX(i))) <= 0.07;
            if (isLid || isNeck || inOuterSkinDomain(cu, cv)) continue;
            if (cv >= 0.63 && cv < 0.72 && cu >= 0.28 && cu <= 0.72) chinJaw++;
            if (cv >= 0.85 && cz > -2) lowNeck++;
          }
          return { chinJaw, lowNeck };
        };

        const before = countMisses();
        expect(before.chinJaw).toBeGreaterThan(0);
        expect(before.lowNeck).toBeGreaterThan(0);

        // Activation complète (boundaryAccess + outerSkinAccess + skinBoundary + neckSeam)
        g.userData.boundaryAccess = true;
        g.userData.outerSkinAccess = true;
        setSkinBoundary(g, true);
        setNeckSeam(g, true);

        const after = countMisses();
        expect(after).toEqual({ chinJaw: 0, lowNeck: 0 });

        // Parité stricte CPU picking ↔ GPU shader sur tous les triangles de raccord menton/mâchoire et bas du cou
        let verifiedParity = 0;
        const { u0, v0, width, height } = SURFACE_ISLANDS.neck;
        for (let t = 0; t < idx.count; t += 3) {
          const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
          const cu = (uv0.getX(ids[0]!) + uv0.getX(ids[1]!) + uv0.getX(ids[2]!)) / 3;
          const cv = (uv0.getY(ids[0]!) + uv0.getY(ids[1]!) + uv0.getY(ids[2]!)) / 3;
          const cz = (pos.getZ(ids[0]!) + pos.getZ(ids[1]!) + pos.getZ(ids[2]!)) / 3;
          const inTarget =
            (cv >= 0.63 && cv < 0.72 && cu >= 0.28 && cu <= 0.72) ||
            (cv >= 0.85 && cz > -2 && cu >= 0.15 && cu <= 0.85);
          if (!inTarget) continue;
          const isLid = ids.every(i => validAttr(lid, i));
          if (isLid) continue;
          const isNeck =
            ids.every(i => validAttr(neck, i) && neckValid.getX(i) >= 1) &&
            Math.max(...ids.map(i => neck.getX(i))) - Math.min(...ids.map(i => neck.getX(i))) <= 0.07;
          if (!isNeck) continue;

          // Point au barycentre du triangle (monde)
          const center = new THREE.Vector3();
          for (const i of ids) center.addScaledVector(mesh.getVertexPosition(i, new THREE.Vector3()), 1 / 3);
          center.applyMatrix4(mesh.matrixWorld);
          const picked = surfacePaintUV(
            {
              object: mesh,
              distance: 0,
              point: center,
              uv: new THREE.Vector2(cu, cv),
              face: { a: ids[0]!, b: ids[1]!, c: ids[2]!, materialIndex: 0, normal: new THREE.Vector3(0, 0, 1) },
            },
            false,
          );
          expect(picked).not.toBeNull();
          const gpuU = (neck.getX(ids[0]!) + neck.getX(ids[1]!) + neck.getX(ids[2]!)) / 3;
          const gpuV = (neck.getY(ids[0]!) + neck.getY(ids[1]!) + neck.getY(ids[2]!)) / 3;
          expect(picked!.u).toBeCloseTo(gpuU, 5);
          expect(picked!.v).toBeCloseTo(gpuV, 5);
          expect(picked!.u).toBeGreaterThanOrEqual(u0);
          expect(picked!.u).toBeLessThanOrEqual(u0 + width);
          expect(picked!.v).toBeGreaterThanOrEqual(v0);
          expect(picked!.v).toBeLessThanOrEqual(v0 + height);
          expect(regionAt(canonical, picked!, 'p1-regions-v9')).toBe('neck');
          verifiedParity++;
        }
        expect(verifiedParity).toBeGreaterThan(200);

        // Vérifier que les poids d'atténuation skin-boundary ne pâlissent JAMAIS le menton ni la mâchoire
        const boundary = prepareSkinBoundary(g);
        let fadedChin = 0;
        for (let i = 0; i < pos.count; i++) {
          if (validAttr(lid, i) && 1 - lid.getY(i) < 0.24 && boundary.weights[i]! < 0.999) fadedChin++;
        }
        expect(fadedChin).toBe(0);

        // Restauration bit à bit à la désactivation (compatibilité looks historiques / vue Avant)
        setNeckSeam(g, false);
        setSkinBoundary(g, false);
        expect(sameBits(Float32Array.from(neck.data.array as Float32Array), origNeckArray)).toBe(true);
        expect(sameBits(Float32Array.from(lid.array as Float32Array), origLidArray)).toBe(true);
      } finally {
        scene.traverse(obj => {
          if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        });
      }
    },
  );

  it('Ada : balayage BVH face, plongée menton/cou et 3/4 gauche/droite sans aucun trou visible sur menton/mâchoire/cou', async () => {
    const { scene, mesh } = await loadMetaHumanSkin('ada');
    try {
      const g = mesh.geometry;
      g.userData.boundaryAccess = true;
      g.userData.outerSkinAccess = true;
      setSkinBoundary(g, true);
      setNeckSeam(g, true);

      const picker = new HairPicker(g, 1.5);
      mesh.raycast = (ray, hits) => picker.raycast(mesh, ray, hits);

      // Normaliser comme loadAvatarSurface
      const bounds = new THREE.Box3();
      const posAttr = g.getAttribute('position'),
        uv1Attr = g.getAttribute('uv1');
      for (let i = 0; i < posAttr.count; i++) {
        if (uv1Attr.getX(i) < 0 || uv1Attr.getX(i) > 1 || uv1Attr.getY(i) < 0 || uv1Attr.getY(i) > 1) continue;
        bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld));
      }
      const height = bounds.getSize(new THREE.Vector3()).y,
        centre = bounds.getCenter(new THREE.Vector3()),
        scale = 18 / height;
      scene.scale.setScalar(scale);
      scene.position
        .copy(centre)
        .multiplyScalar(-scale)
        .add(new THREE.Vector3(0, -0.6, 2));
      scene.updateMatrixWorld(true);

      const lid = g.getAttribute('lidUV'),
        neckValid = g.getAttribute('neckPaintValid');
      const views = [
        { name: 'front', pos: new THREE.Vector3(0, -0.6, 39), target: new THREE.Vector3(0, -0.6, 2) },
        { name: 'low-chin-neck', pos: new THREE.Vector3(0, -16, 36), target: new THREE.Vector3(0, -6, 2) },
        { name: 'left-3/4', pos: new THREE.Vector3(-24, -3, 30), target: new THREE.Vector3(0, -3, 2) },
        { name: 'right-3/4', pos: new THREE.Vector3(24, -3, 30), target: new THREE.Vector3(0, -3, 2) },
      ];
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 150);
      const raycaster = new THREE.Raycaster();

      let totalLowerHits = 0,
        lowerPickMiss = 0,
        lowerGpuMiss = 0,
        lowerRegionMiss = 0;
      const sampleByRegion = new Map<string, { u: number; v: number }>();

      for (const view of views) {
        camera.position.copy(view.pos);
        camera.lookAt(view.target);
        camera.updateMatrixWorld(true);
        for (let gy = -20; gy <= 20; gy++) {
          for (let gx = -20; gx <= 20; gx++) {
            raycaster.setFromCamera(new THREE.Vector2(gx / 22, gy / 22), camera);
            const hit = raycaster.intersectObject(mesh, false)[0];
            if (!hit || !hit.face || !hit.uv) continue;
            const u0 = hit.uv.x,
              v0 = hit.uv.y;
            // Menton, sous-menton, mâchoire et cou visible (v0 >= 0.62, sous la fente buccale)
            if (v0 < 0.62) continue;
            totalLowerHits++;
            const ids = [hit.face.a, hit.face.b, hit.face.c];
            const picked = surfacePaintUV(hit, false);
            const onFace = ids.every(i => validAttr(lid, i) && lid.getZ(i) > 0.99999);
            const onNeck = ids.every(i => neckValid.getX(i) > 0.99999);
            const onOuter = !onFace && !onNeck && inOuterSkinDomain(u0, v0);
            if (!picked) lowerPickMiss++;
            if (!onFace && !onNeck && !onOuter) lowerGpuMiss++;
            const reg = picked ? regionAt(canonical, picked, 'p1-regions-v9') : null;
            if (picked && !reg) lowerRegionMiss++;
            if (picked && reg && !sampleByRegion.has(reg)) sampleByRegion.set(reg, picked);
          }
        }
      }
      expect(totalLowerHits).toBeGreaterThan(1000);
      expect({ lowerPickMiss, lowerGpuMiss, lowerRegionMiss }).toEqual({
        lowerPickMiss: 0,
        lowerGpuMiss: 0,
        lowerRegionMiss: 0,
      });

      // Vérifier le dépôt réel de fond de teint dans l'atlas sur faceSkin, neck (raccord menton/bas cou) et outerSkin
      const [foundation] = applicationKit(['fond-teint-dore']);
      const base = outerSkinLook(cosmeticSurfaceLook(deferredLayersLook(createStudyLook([foundation!]))));
      const look = withProductLayers(base, foundation!, ['faceSkin', 'neck', 'outerSkin']);
      const version = look.atlas.regionMaskVersion as 'p1-regions-v7';
      const atlas = new PaintAtlas(1024, buildMask(canonical, 1024, version), (r, res) =>
        regionGrid(canonical, version, r, res),
      );
      atlas.configureSimulation(look);
      for (const region of ['faceSkin', 'neck', 'outerSkin'] as const) {
        const layer = look.layers.find(l => l.region === region)!;
        const point = sampleByRegion.get(region);
        expect(point, `point échantillon pour ${region}`).toBeDefined();
        const stroke: BrushStroke = {
          id: `deposit-${region}`,
          mode: 'deposit',
          layerId: layer.id,
          applicator: 'soft-brush',
          radiusUV: region === 'outerSkin' ? outerSkinRadius(0.07) : 0.07,
          load: 0.65,
          seed: 41,
          samples: [{ uv: point!, pressure: 0.8, angleRad: 0, tMs: 0, simulationTick: 0 }],
          transfer: { model: 'finite-brush-v2', flow: 1 },
          material: { model: 'surface-film-v1' },
          surface: {
            model: 'continuous-skin-v1',
            layerIds: [layer.id],
            boundary: 'skin-boundary-v1',
            response: 'cosmetic-surface-v1',
          },
          contact: { model: 'brush-contact-v2', brush: 'kabuki', target: 'all' },
        };
        look.strokes.push(stroke);
        atlas.applyStroke(stroke, foundation!, layer);
        expect(
          atlas.materialFields.get(layer.id)!.some(v => v > 0),
          `pigment déposé sur ${region}`,
        ).toBe(true);
      }
      expect(parseLook(JSON.stringify(look)).strokes).toHaveLength(3);
    } finally {
      scene.traverse(obj => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
  });

  it('tous les produits de peau/teint couvrent visage, menton, mâchoire et cou ; taille visuelle cohérente du curseur outerSkin', async () => {
    for (const { product } of CATALOG.entries) {
      const [free] = applicationKit([product.id]);
      const isSkin = !free!.browCosmetic && !free!.surfaceCosmetic && free!.allowedRegions.includes('faceSkin');
      if (isSkin) {
        expect(supportsOuterSkin(free!), product.id).toBe(true);
        expect(allowsPaintRegion(free!, 'faceSkin'), product.id).toBe(true);
        expect(allowsPaintRegion(free!, 'neck'), product.id).toBe(true);
        expect(allowsPaintRegion(free!, 'outerSkin'), product.id).toBe(true);
      } else {
        expect(allowsPaintRegion(free!, 'outerSkin'), product.id).toBe(false);
      }
    }

    // Cohérence de la taille visuelle 3D du pinceau entre visage et outerSkin (mâchoire / bas du cou)
    const { scene, mesh } = await loadMetaHumanSkin('ada');
    try {
      const g = mesh.geometry;
      g.userData.outerSkinAccess = true;
      const pos = g.getAttribute('position'),
        uv0 = g.getAttribute('uv'),
        lid = g.getAttribute('lidUV'),
        neckValid = g.getAttribute('neckPaintValid'),
        idx = g.index!;
      const findTri = (pred: (ids: number[], cu: number, cv: number) => boolean) => {
        for (let t = 0; t < idx.count; t += 3) {
          const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
          const cu = (uv0.getX(ids[0]!) + uv0.getX(ids[1]!) + uv0.getX(ids[2]!)) / 3;
          const cv = (uv0.getY(ids[0]!) + uv0.getY(ids[1]!) + uv0.getY(ids[2]!)) / 3;
          if (pred(ids, cu, cv)) return { ids, cu, cv };
        }
        return null;
      };
      const cheek = findTri(
        (ids, cu, cv) => ids.every(i => validAttr(lid, i)) && cu > 0.35 && cu < 0.42 && cv > 0.45 && cv < 0.5,
      );
      const jaw = findTri(
        (ids, cu, cv) =>
          !ids.every(i => validAttr(lid, i)) &&
          !ids.every(i => neckValid.getX(i) >= 1) &&
          inOuterSkinDomain(cu, cv) &&
          cu > 0.72 &&
          cu < 0.78 &&
          cv > 0.58 &&
          cv < 0.65,
      );
      const neckTri = findTri(
        (ids, cu, cv) => ids.every(i => neckValid.getX(i) >= 1) && cu > 0.48 && cu < 0.52 && cv > 0.78 && cv < 0.82,
      );
      expect(cheek).not.toBeNull();
      expect(jaw).not.toBeNull();
      expect(neckTri).not.toBeNull();
      const measure = (tri: { ids: number[]; cu: number; cv: number }, radius: number) => {
        const cursor = new THREE.Mesh();
        placeBrushCursor(
          cursor,
          {
            object: mesh,
            distance: 1,
            point: new THREE.Vector3(pos.getX(tri.ids[0]!), pos.getY(tri.ids[0]!), pos.getZ(tri.ids[0]!)),
            uv: new THREE.Vector2(tri.cu, tri.cv),
            face: {
              a: tri.ids[0]!,
              b: tri.ids[1]!,
              c: tri.ids[2]!,
              normal: new THREE.Vector3(0, 0, 1),
              materialIndex: 0,
            },
          },
          false,
          radius,
          0,
        );
        const uLen = new THREE.Vector3().setFromMatrixColumn(cursor.matrix, 0).length();
        const vLen = new THREE.Vector3().setFromMatrixColumn(cursor.matrix, 1).length();
        return Math.sqrt(uLen * vLen);
      };
      const faceSize = measure(cheek!, 0.07),
        jawSize = measure(jaw!, 0.07),
        neckSize = measure(neckTri!, 0.07);
      // Même ordre de grandeur visuel entre visage, mâchoire (outerSkin) et cou (neck)
      expect(jawSize / faceSize).toBeGreaterThan(0.5);
      expect(jawSize / faceSize).toBeLessThan(2.0);
      expect(neckSize / faceSize).toBeGreaterThan(0.5);
      expect(neckSize / faceSize).toBeLessThan(2.0);
    } finally {
      scene.traverse(obj => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
  });

  it('Studio : préchauffage au survol outerSkin et glisser continu visage ↔ cou ↔ outerSkin dans un même appui', () => {
    const [foundation] = applicationKit(['fond-teint-dore']);
    const look = deferredLayersLook(createStudyLook([foundation!]));
    const regions = new RegionMasks(canonical);
    const atlas = new PaintAtlas(1024, regions.mask(look), regions.gridsFor(look));
    atlas.configureSimulation(look);
    const studio = Object.assign(Object.create(Studio.prototype), {
      layerSession: new LayerSession(),
      face: canonical,
      regions,
      atlas,
      look,
      gpu: null,
      ioLocks: 0,
      layerJob: null,
      disposed: false,
      pointerId: null,
      press: 0,
      strokeStart: 0,
      segmentStart: 0,
      active: null,
      activeStampCount: 0,
      refilledPress: -1,
      strokeContinuation: null,
      redoStack: [],
      pressOf: new Map<string, number>(),
      pendingStroke: new PendingPointerStroke(),
      hoverReservations: new HoverReservations(),
      stabilizer: new StrokeStabilizer(),
      paintingFace: { strokeReleased: 0, glancePending: false, lipFinishAt: 0 },
      faceClock: { seconds: 0 },
      snapshot: { ready: true, error: null, uv: null },
      options: {
        productId: foundation!.id,
        tool: 'deposit',
        brush: 'kabuki',
        brushAngle: 0,
        faceTarget: 'all',
        radius: 0.07,
        pressure: 0.8,
        flow: 1,
        brushLoad: 0.65,
        brushUnlimited: true,
        brushSymmetry: false,
        brushStabilization: 'medium',
        before: false,
      },
      surface: {
        setPaintUVRepair: () => false,
        setSkinBoundary: () => {},
        setBoundaryAccess: () => {},
        setOuterSkin: () => {},
        setGroom: () => {},
      },
      emit() {},
      inspectGPU() {},
      updateHover() {},
    }) as unknown as {
      exportLook: () => ReturnType<Studio['exportLook']>;
      prewarmZones: (uv: { u: number; v: number }, region: string) => void;
      paintPointer: (e: PointerEvent, hit: null, at: number, frozenUV: { u: number; v: number }) => void;
      finishStroke: (keepContinuation?: boolean, keepTouch?: boolean) => void;
      press: number;
      pointerId: number | null;
      pressOf: Map<string, number>;
      atlas: PaintAtlas;
    };

    // 1. Préchauffage au survol de outerSkin avant même que hasOuterSkin(look) soit vrai (étude v0.14 p1-regions-v5)
    const outerPt = outerSkinUV(0.76, 0.62)!;
    studio.prewarmZones(outerPt, 'outerSkin');
    expect(studio.exportLook().layers.some(l => l.region === 'outerSkin')).toBe(true);
    expect(studio.exportLook().atlas.regionMaskVersion).toBe('p1-regions-v7');

    // 2. Glisser continu visage (faceSkin) → cou (neck) → mâchoire/bas cou (outerSkin) → visage sans relâcher
    studio.pointerId = 1;
    studio.press = 7;
    const fakeEvent = { pointerType: 'mouse', pressure: 0.8 } as PointerEvent;
    const sequence = [
      { uv: { u: 0.5, v: 0.14 }, t: 0 }, // menton (faceSkin)
      { uv: { u: 0.5, v: 0.1 }, t: 16 }, // bas menton (faceSkin)
      { uv: { u: 0.09, v: 0.13 }, t: 32 }, // raccord cou (neck)
      { uv: { u: 0.09, v: 0.09 }, t: 48 }, // milieu cou (neck)
      { uv: outerSkinUV(0.5, 0.94)!, t: 64 }, // bas cou / décolleté (outerSkin)
      { uv: outerSkinUV(0.52, 0.94)!, t: 80 }, // bas cou (outerSkin)
      { uv: { u: 0.52, v: 0.12 }, t: 96 }, // retour menton (faceSkin)
    ];
    for (const step of sequence) studio.paintPointer(fakeEvent, null, step.t, step.uv);
    studio.finishStroke();

    const finalLook = studio.exportLook();
    // Chaque traversée d'îlot clôt proprement le sous-geste précédent et en ouvre un nouveau dans le même appui (press=7)
    expect(finalLook.strokes.length).toBeGreaterThanOrEqual(4);
    for (const stroke of finalLook.strokes) expect(studio.pressOf.get(stroke.id)).toBe(7);

    // Dépôt de pigment vérifié sur les 3 îlots (faceSkin, neck, outerSkin)
    for (const region of ['faceSkin', 'neck', 'outerSkin'] as const) {
      const layer = finalLook.layers.find(l => l.region === region);
      expect(layer, `calque ${region} alloué`).toBeDefined();
      expect(
        studio.atlas.materialFields.get(layer!.id)?.some(v => v > 0),
        `pigment déposé sur ${region}`,
      ).toBe(true);
    }
  });
});
