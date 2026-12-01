import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { FaceMotionRig } from '../apps/web-studio/src/face-motion-rig';
import { surfacePaintUV } from '../apps/web-studio/src/surface-picking';
import { canonicalPoint, landmarkUV, parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { FACE_IDS, loadFace } from './anatomy-metrics';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v5');

it('diagnostique les vrais triangles du ras de cils inférieur et des commissures', async () => {
  const loaded = await loadFace('makeup-neutral', face);
  try {
    const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
    const meta = JSON.parse(readFileSync(directory + 'face-motion.json', 'utf8'));
    const bytes = Uint8Array.from(readFileSync(directory + meta.file));
    const rig = new FaceMotionRig(meta, bytes.buffer);
    rig.bind(loaded.skin, 'skin');
    rig.bindLidUV(loaded.skin);
    const independentProject = (u: number, v: number) => {
      const attr = loaded.skin.geometry.getAttribute('lidUV'),
        index = loaded.skin.geometry.index!;
      const target = new THREE.Vector3(u, 1 - v, 0),
        nearest = new THREE.Vector3();
      let best = Infinity,
        projected: THREE.Vector3 | null = null;
      for (let i = 0; i < index.count; i += 3) {
        const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        if (ids.some(id => attr.getZ(id) < 1)) continue;
        const vertices = ids.map(id => new THREE.Vector3(attr.getX(id), attr.getY(id), 0));
        const triangle = new THREE.Triangle(vertices[0]!, vertices[1]!, vertices[2]!);
        triangle.closestPointToPoint(target, nearest);
        const distance = nearest.distanceTo(target);
        if (distance >= best) continue;
        best = distance;
        const weights = triangle.getBarycoord(nearest, new THREE.Vector3());
        if (!weights) continue;
        projected = new THREE.Vector3();
        ids.forEach((id, n) =>
          projected!.addScaledVector(loaded.skin.getVertexPosition(id, new THREE.Vector3()), weights.toArray()[n]!),
        );
        projected.applyMatrix4(loaded.skin.matrixWorld);
        if (best < 1e-10) break;
      }
      return { distance: best, projected: projected?.toArray() ?? null };
    };
    const sample = (u: number, v: number) => {
      const uv = { u, v },
        point = loaded.surface.paintWorldPoint(uv);
      const hit =
        point &&
        new THREE.Raycaster(point.clone().add(new THREE.Vector3(0, 0, 1)), new THREE.Vector3(0, 0, -1)).intersectObject(
          loaded.skin,
        )[0];
      const picked = hit && surfacePaintUV(hit, false);
      return {
        uv,
        canonical: !!canonicalPoint(face, uv),
        region: classify(uv),
        point: point?.toArray() ?? null,
        picked,
        pickedRegion: picked ? classify(picked) : null,
        error: picked ? Math.hypot(picked.u - u, picked.v - v) : null,
      };
    };
    const original = [
      [0.405, 0.6],
      [0.36, 0.594],
      [0.312, 0.602],
      [0.44, 0.333],
      [0.56, 0.333],
      [0.44, 0.302],
      [0.56, 0.302],
    ].map(([u, v]) => sample(u!, v!));
    const landmarks = [33, 7, 163, 144, 145, 153, 154, 155, 133, 61, 78, 291, 308].map(id => ({
      id,
      ...landmarkUV(face, id),
    }));
    const lowerLid = landmarks.slice(0, 9).map(({ id, u, v }) => ({ id, ...sample(u, v - 0.008) }));
    const lipScan = Array.from({ length: 13 }, (_, i) => 0.38 + i * 0.02).flatMap(u =>
      [0.3, 0.31, 0.32, 0.33].map(v => sample(u, v)),
    );
    const cheekLine = Array.from({ length: 18 }, (_, i) => sample(0.24 + 0.01 * i, 0.4));
    const cheekMargin = cheekLine.flatMap(({ uv }) =>
      Array.from({ length: 16 }, (_, i) =>
        sample(uv.u + 0.045 * Math.cos((2 * Math.PI * i) / 16), uv.v + 0.045 * Math.sin((2 * Math.PI * i) / 16)),
      ),
    );
    mkdirSync('output/surface-contours', { recursive: true });
    writeFileSync('output/surface-contours/cheek-line.json', JSON.stringify({ cheekLine, cheekMargin }, null, 2));
    const nearest = [
      [0.312, 0.602],
      [0.42, 0.3],
    ].map(([u, v]) => ({ u, v, ...independentProject(u!, v!) }));
    const weights = new Float32Array(16);
    weights.fill(1, 0, 4);
    rig.apply(weights);
    const closed = [33, 246, 161, 160, 159, 158, 157, 173, 133].flatMap(id =>
      [0.005, 0.015, 0.03].map(offset => {
        const uv = landmarkUV(face, id);
        uv.v += offset;
        const mapped = independentProject(uv.u, uv.v);
        const point = mapped.projected && new THREE.Vector3(...(mapped.projected as [number, number, number]));
        const hit =
          point &&
          new THREE.Raycaster(
            point.clone().add(new THREE.Vector3(0, 0, 1)),
            new THREE.Vector3(0, 0, -1),
          ).intersectObject(loaded.skin)[0];
        const picked = hit && surfacePaintUV(hit, false);
        return {
          id,
          offset,
          uv,
          region: classify(uv),
          ...mapped,
          picked,
          error: picked ? Math.hypot(picked.u - uv.u, picked.v - uv.v) : null,
        };
      }),
    );
    writeFileSync(
      'output/surface-contours/probe.json',
      JSON.stringify({ original, landmarks, lowerLid, lipScan, nearest, closed }, null, 2),
    );
    expect(original.every(row => row.point && row.pickedRegion === row.region)).toBe(true);
    expect(Math.max(...original.map(row => row.error ?? Infinity))).toBeLessThan(0.002);
    expect(lowerLid.every(row => row.point && row.pickedRegion === 'faceSkin')).toBe(true);
    expect(
      closed.every(
        row => row.region === 'rightEyelid' && row.distance < 1e-10 && row.error !== null && row.error < 1e-10,
      ),
    ).toBe(true);
    expect(cheekLine.every(row => row.point && row.error !== null && row.error < 1e-10)).toBe(true);
    expect(
      cheekMargin.every(row => row.point && row.pickedRegion && ['rightCheek', 'faceSkin'].includes(row.pickedRegion)),
    ).toBe(true);
  } finally {
    loaded.surface.dispose();
  }
});

for (const id of FACE_IDS)
  it(`${id} : ras inférieur, commissures et paupière fermée restent accessibles par de vrais rayons`, async () => {
    const loaded = await loadFace(id, face);
    try {
      const directory = `apps/web-studio/public/assets/avatars/${id}/`;
      const meta = JSON.parse(readFileSync(directory + 'face-motion.json', 'utf8'));
      const rig = new FaceMotionRig(meta, Uint8Array.from(readFileSync(directory + meta.file)).buffer);
      rig.bind(loaded.skin, 'skin');
      rig.bindLidUV(loaded.skin);
      const failures: unknown[] = [];
      const check = (u: number, v: number, expected: string) => {
        const point = loaded.surface.paintWorldPoint({ u, v });
        const hit =
          point &&
          new THREE.Raycaster(
            point.clone().add(new THREE.Vector3(0, 0, 1)),
            new THREE.Vector3(0, 0, -1),
          ).intersectObject(loaded.skin)[0];
        const picked = hit && surfacePaintUV(hit, false);
        // Un pli peut cacher un autre triangle du même atlas : l'accessibilité de la région
        // ne prouve pas que la projection soit bijective sur toute sa surface.
        if (!picked || classify(picked) !== expected)
          failures.push({ u, v, expected, picked, region: picked && classify(picked) });
      };
      for (const landmark of [33, 7, 163, 144, 145, 153, 154, 155, 133]) {
        const uv = landmarkUV(face, landmark);
        for (const u of [uv.u, 1 - uv.u]) check(u, uv.v - 0.008, 'faceSkin');
      }
      // Approches intérieures des commissures et coordonnées réellement employées dans les recettes.
      for (const u of [0.4, 0.44, 0.56, 0.6]) {
        check(u, 0.32, 'upperLip');
        check(u, u === 0.4 || u === 0.6 ? 0.3 : 0.284, 'lowerLip');
      }
      // Contre-exemple anatomique : sur Aoi, le bord haut de la lèvre inférieure est
      // réellement caché par la lèvre supérieure au neutre. Ne pas élargir son masque.
      if (id === 'aoi') {
        check(0.44, 0.3, 'upperLip');
        check(0.56, 0.3, 'upperLip');
      }
      const weights = new Float32Array(16);
      weights.fill(1, 0, 4);
      rig.apply(weights);
      for (const landmark of [33, 246, 161, 160, 159, 158, 157, 173, 133]) {
        const uv = landmarkUV(face, landmark);
        for (const offset of [0.005, 0.015, 0.03]) {
          check(uv.u, uv.v + offset, 'rightEyelid');
          check(1 - uv.u, uv.v + offset, 'leftEyelid');
        }
      }
      expect(failures).toEqual([]);
    } finally {
      loaded.surface.dispose();
    }
  });
