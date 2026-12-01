import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import profile from '../apps/web-studio/src/hair-profile.json';
import { applyFaceHairFit, parseFaceHairFit, type FaceHairFit } from '../apps/web-studio/src/face-hair-fit';
import { HEAD_CENTRE, SCALP_RADII, profileSample, scalpGap } from '../apps/web-studio/src/hair-motion';
import { METAHUMAN_FACES, faceDirectory, isMetaHumanFace } from '../apps/web-studio/src/metahuman-faces';

function fit(offset: number, transform = new THREE.Matrix4()): FaceHairFit {
  return {
    model: 'face-hair-fit-v1',
    sha256: 'abc',
    transform: transform.toArray(),
    columns: profile.columns,
    rows: profile.rows,
    maxPolar: profile.maxPolar,
    clearanceMetres: 0.0015,
    radialOffsetMetres: SCALP_RADII.map(() => offset),
  };
}
/** One vertex in the neutral hair space at `height` metres above the neutral scalp, straight up. */
function strand(height: number) {
  const top = new THREE.Vector3(0, 1, 0)
    .multiplyScalar(profileSample(SCALP_RADII, HEAD_CENTRE.clone().add(new THREE.Vector3(0, 1, 0))) + height)
    .add(HEAD_CENTRE);
  const geometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(top.toArray()), 3),
  );
  geometry.boundingBox = new THREE.Box3(top.clone().subScalar(0.01), top.clone().addScalar(0.01));
  const mesh = new THREE.Mesh(geometry),
    root = new THREE.Group();
  root.add(mesh);
  return { mesh, root, point: () => new THREE.Vector3().fromBufferAttribute(geometry.getAttribute('position'), 0) };
}

it('propose MakeupNeutral et au moins quatre presets, chacun dans son dossier', () => {
  expect(METAHUMAN_FACES[0].id).toBe('makeup-neutral');
  expect(METAHUMAN_FACES.length).toBeGreaterThanOrEqual(5);
  expect(faceDirectory('makeup-neutral')).toBe('/assets/avatars/makeup-neutral/');
  expect(isMetaHumanFace('zuri')).toBe(true);
  expect(isMetaHumanFace('../hair')).toBe(false);
});

it('refuse un ajustement pour un autre GLB ou une autre grille', () => {
  expect(parseFaceHairFit(fit(0), 'abc').model).toBe('face-hair-fit-v1');
  expect(() => parseFaceHairFit(fit(0), 'other')).toThrow();
  expect(() => parseFaceHairFit({ ...fit(0), rows: 8 }, 'abc')).toThrow();
  expect(() => parseFaceHairFit({ ...fit(0), radialOffsetMetres: [0] }, 'abc')).toThrow();
  expect(() => parseFaceHairFit({ ...fit(0), transform: [...fit(0).transform.slice(1), Number.NaN] }, 'abc')).toThrow();
});

it('suit l’écart du crâne et ressort les mèches qui le traverseraient', () => {
  // A wider skull (+4 mm): a card 10 mm above the neutral scalp keeps its 10 mm gap to the face scalp.
  const high = strand(0.01);
  applyFaceHairFit(high.root, [high.mesh], fit(0.004));
  expect(scalpGap(high.point()) - 0.004).toBeCloseTo(0.01, 5);
  // A card 1 mm above the neutral scalp would sit 3 mm inside a +4 mm scalp: pushed to the clearance.
  const low = strand(0.001);
  expect(applyFaceHairFit(low.root, [low.mesh], fit(0.004))).toBe(1);
  expect(scalpGap(low.point()) - 0.004).toBeCloseTo(0.0015, 5);
});

it('pose la similitude sur la racine et élargit les bornes du mouvement', () => {
  const card = strand(0.01),
    transform = new THREE.Matrix4()
      .makeTranslation(0, -0.08, 0.01)
      .multiply(new THREE.Matrix4().makeScale(1.05, 1.05, 1.05));
  const before = card.mesh.geometry.boundingBox!.clone();
  applyFaceHairFit(card.root, [card.mesh], fit(0.002, transform));
  expect(card.root.matrixAutoUpdate).toBe(false);
  expect(card.root.matrix.equals(transform)).toBe(true);
  expect(card.mesh.geometry.boundingBox!.containsBox(before)).toBe(true);
  expect(card.mesh.geometry.boundingBox!.containsPoint(card.point())).toBe(true);
});
