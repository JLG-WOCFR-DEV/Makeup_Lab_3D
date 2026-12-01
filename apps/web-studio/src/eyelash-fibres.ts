import * as THREE from 'three/webgpu';
import { cardComponents } from './fiber-groom';
import { curlFiberGuide, fiberGuideRows } from './fiber-guides';
import { SURFACE_ISLANDS } from '../../../packages/domain/src/surface-cosmetics';
import {
  DEFAULT_EYELASHES,
  EYELASH_STYLES,
  EYELASH_STYLE_MODEL,
  eyelashSettings,
  eyelashGeometryKey,
  type EyelashSettings,
} from './eyelash-styles';
import { EYELASH_FIBRES_V2, EYELASH_FIBRES_V3 } from './legacy/eyelash-fibres-v2-v3';

export { EYELASH_FIBRES_V2, EYELASH_FIBRES_V3 };
export const EYELASH_FIBRES = { ...EYELASH_FIBRES_V3, model: 'eyelash-fibres-v4' } as const;
type LashModel = typeof EYELASH_FIBRES_V2 | typeof EYELASH_FIBRES_V3 | typeof EYELASH_FIBRES;
/** Origine de chaque section dans la carte source, pour rejouer les morphs du rig sur les brins. */
export interface EyelashBinding {
  sides: number;
  rows: Uint32Array;
  weights: Float32Array;
  roots: Uint32Array;
  scales: Float32Array;
}
const sources = new WeakMap<THREE.Mesh, Pick<THREE.Mesh, 'geometry' | 'matrixWorld'>>();
/** Source neutre en mémoire CPU ; jamais reconstruire à partir d'un brin déjà brossé. */
export function rememberEyelashSource(mesh: THREE.Mesh) {
  sources.set(mesh, { geometry: mesh.geometry, matrixWorld: mesh.matrixWorld.clone() });
}
export const eyelashSource = (mesh: THREE.Mesh) => sources.get(mesh);

/** Géométrie dérivée au chargement ; les assets et leurs UV ne sont jamais modifiés. */
export function buildEyelashFibres(
  mesh: Pick<THREE.Mesh, 'geometry' | 'matrixWorld'>,
  model: LashModel = EYELASH_FIBRES,
  requested?: EyelashSettings,
) {
  const settings = eyelashSettings(requested),
    customized = eyelashGeometryKey(settings) !== eyelashGeometryKey(DEFAULT_EYELASHES);
  const inverse = mesh.matrixWorld.clone().invert();
  const source = mesh.geometry,
    p = source.getAttribute('position'),
    uv = source.getAttribute('uv'),
    makeup = source.getAttribute('makeupUV');
  if (!makeup) throw new Error('Le mapping des cils doit précéder la construction des brins.');
  const scale = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).length() / Math.sqrt(3);
  const bounds = [new THREE.Box3(), new THREE.Box3()];
  for (let i = 0; i < p.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    bounds[point.x < 0 ? 0 : 1]!.expandByPoint(point);
  }
  const positions: number[] = [],
    normals: number[] = [],
    nativeUV: number[] = [],
    atlasUV: number[] = [],
    makeupUV: number[] = [],
    indices: number[] = [];
  const strandRows: number[] = [],
    boundRows: number[] = [],
    boundWeights: number[] = [],
    boundRoots: number[] = [],
    boundScales: number[] = [];
  let count = 0,
    upper = 0,
    lower = 0;
  for (const [card, ids] of cardComponents(source).entries()) {
    const ordered = fiberGuideRows(source, ids, model.model !== EYELASH_FIBRES.model);
    if (ordered.length < 3) continue;
    const edge = (last: boolean) =>
      ordered.map(row => new THREE.Vector3().fromBufferAttribute(p, row[last ? row.length - 1 : 0]!));
    const left = edge(false),
      right = edge(true);
    const roots = left[0]!.clone().add(right[0]!).multiplyScalar(0.5),
      tips = left.at(-1)!.clone().add(right.at(-1)!).multiplyScalar(0.5);
    const rootWorld = roots.clone().applyMatrix4(mesh.matrixWorld),
      tipWorld = tips.clone().applyMatrix4(mesh.matrixWorld);
    const isUpper = tipWorld.y > rootWorld.y;
    const row = settings[isUpper ? 'upper' : 'lower'];
    const style = EYELASH_STYLES.find(entry => entry.id === row.style)!;
    // Une modification de l'autre rangée ne doit même pas changer le chemin numérique de celle-ci.
    const styled =
      style.id !== 'natural' || row.length !== 1 || row.thickness !== 1 || row.density !== 1 || row.curl !== 1;
    const width = (left.reduce((sum, point, i) => sum + point.distanceTo(right[i]!), 0) / left.length) * scale;
    const originalStrands = isUpper && width > model.doubleWidth ? model.maxFibresPerCard : 1;
    const desired = originalStrands * row.density * style.density;
    const strands = Math.floor(desired) + (((card * 47 + 17) % 101) / 101 < desired % 1 ? 1 : 0);
    for (let strand = 0; strand < strands; strand++) {
      // Une densité accrue ajoute des brins sans déplacer ceux déjà présents.
      const fraction =
        strand < originalStrands
          ? originalStrands === 1
            ? 0.5
            : 0.28 + strand * 0.44
          : originalStrands === 1
            ? [0.28, 0.72, 0.1, 0.9, 0.4, 0.6][strand - 1]!
            : [0.5, 0.1, 0.9, 0.39, 0.61, 0.18][strand - 2]!;
      const points = left.map((point, i) => point.clone().lerp(right[i]!, fraction));
      const neutralCurve = new THREE.CatmullRomCurve3(points);
      const eyeBox = bounds[rootWorld.x < 0 ? 0 : 1]!;
      const outer = THREE.MathUtils.clamp(
        (Math.abs(rootWorld.x) - Math.min(Math.abs(eyeBox.min.x), Math.abs(eyeBox.max.x))) /
          (eyeBox.max.x - eyeBox.min.x),
        0,
        1,
      );
      const wisp = 1 - style.wisps * (card % 5 === 0 ? 0 : 0.55 + (strand % 3) * 0.2);
      const length = row.length * (style.length + style.outer * outer) * wisp;
      const root = points[0]!;
      const curve = styled
        ? new THREE.CatmullRomCurve3(
            points.map((point, i) => {
              const t = i / (points.length - 1),
                next = point.clone().sub(root).multiplyScalar(length).add(root);
              if (isUpper || style.id !== 'natural') {
                next.applyMatrix4(mesh.matrixWorld);
                next.y += (isUpper ? 1 : -1) * style.curl * t * t;
                next.x += Math.sign(rootWorld.x) * style.outer * 0.0015 * outer * t * t;
                next.applyMatrix4(inverse);
              }
              return next;
            }),
          )
        : neutralCurve;
      const texturePath = new THREE.CatmullRomCurve3(
        ordered.map(
          row =>
            new THREE.Vector3(
              THREE.MathUtils.lerp(uv.getX(row[0]!), uv.getX(row.at(-1)!), fraction),
              uv.getY(row[0]!),
              0,
            ),
        ),
      );
      // Faible variation déterministe de longueur/diamètre, sans jitter de sommet ou d’orientation.
      const variation = ((card * 73 + strand * 31) % 101) / 100;
      const extent = 1 - Math.min(strand, 2) * (0.025 + variation * 0.035);
      // Courber les sections réellement rendues préserve leur longueur, indépendamment de l'interpolation des guides.
      const curled =
        row.curl === 1
          ? null
          : curlFiberGuide(
              Array.from({ length: model.sections + 1 }, (_, ring) => curve.getPoint((ring / model.sections) * extent)),
              row.curl,
            );
      const base = positions.length / 3;
      const axis = new THREE.Vector3(),
        across = new THREE.Vector3(),
        normal = new THREE.Vector3(),
        up = new THREE.Vector3(0, 0, 1);
      for (let ring = 0; ring <= model.sections; ring++) {
        const t = ring / model.sections,
          along = t * extent;
        const point = curled?.[ring] ?? curve.getPoint(along),
          texturePoint = texturePath.getPoint(along);
        const guide = along * (ordered.length - 1),
          guideRow = Math.min(Math.floor(guide), ordered.length - 2);
        const [near, far] = [ordered[guideRow]!, ordered[guideRow + 1]!];
        boundRows.push(near[0]!, near.at(-1)!, far[0]!, far.at(-1)!);
        boundWeights.push(fraction, guide - guideRow);
        boundRoots.push(ordered[0]![0]!, ordered[0]!.at(-1)!);
        boundScales.push(length);
        if (curled && ring > 0)
          axis
            .copy(curled[Math.min(ring + 1, model.sections)]!)
            .sub(curled[ring - 1]!)
            .normalize();
        else axis.copy(curve.getTangent(along)).normalize();
        across.copy(up).addScaledVector(axis, -up.dot(axis)).normalize();
        if (across.lengthSq() < 0.1) across.set(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
        const side = axis.clone().cross(across).normalize();
        // Pointe continue de 3 % du diamètre ; le pied conserve une section discrète.
        const tapered = Math.max(0, (t - model.taperStart) / (1 - model.taperStart));
        const taper = Math.pow(1 - tapered, model.taperPower) * 0.97 + 0.03;
        const neutralRadius =
          ((isUpper ? model.upperRadius : model.lowerRadius) * (0.88 + 0.24 * variation) * taper) / scale;
        const radius = neutralRadius * row.thickness * style.thickness;
        const neutralPoint = styled ? neutralCurve.getPoint(along) : point;
        const neutralAxis = styled ? neutralCurve.getTangent(along).normalize() : axis;
        const neutralAcross = styled
          ? up.clone().addScaledVector(neutralAxis, -up.dot(neutralAxis)).normalize()
          : across;
        if (neutralAcross.lengthSq() < 0.1)
          neutralAcross.set(0, 1, 0).addScaledVector(neutralAxis, -neutralAxis.y).normalize();
        const neutralSide = styled ? neutralAxis.clone().cross(neutralAcross).normalize() : side;
        for (let spoke = 0; spoke < model.sides; spoke++) {
          const angle = (spoke / model.sides) * Math.PI * 2;
          normal.copy(across).multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
          const vertex = point.clone().addScaledVector(normal, radius);
          // L'adresse du maquillage reste celle du brin neutre, même sur un faux cil allongé.
          const mappingNormal = styled
            ? neutralAcross.clone().multiplyScalar(Math.cos(angle)).addScaledVector(neutralSide, Math.sin(angle))
            : normal;
          const world = neutralPoint
            .clone()
            .addScaledVector(mappingNormal, neutralRadius)
            .applyMatrix4(mesh.matrixWorld);
          const box = bounds[world.x < 0 ? 0 : 1]!,
            island = SURFACE_ISLANDS[world.x < 0 ? 'rightEyelashes' : 'leftEyelashes'];
          positions.push(...vertex.toArray());
          normals.push(...normal.toArray());
          nativeUV.push(spoke / model.sides, t);
          // Même repère neutre que les cartes ; la section garde sa largeur UV, nécessaire au goupillon.
          makeupUV.push(
            island.u0 + island.width * (0.01 + (0.98 * (world.x - box.min.x)) / (box.max.x - box.min.x)),
            island.v0 + island.height * (0.01 + (0.98 * (world.y - box.min.y)) / (box.max.y - box.min.y)),
          );
          atlasUV.push(texturePoint.x, texturePoint.y);
          if (ring < model.sections) {
            const a = base + ring * model.sides + spoke,
              b = base + ring * model.sides + ((spoke + 1) % model.sides);
            indices.push(a, b, a + model.sides, b, b + model.sides, a + model.sides);
          }
        }
      }
      strandRows.push(isUpper ? 1 : 0);
      count++;
      if (isUpper) upper++;
      else lower++;
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, values, size] of [
    ['position', positions, 3],
    ['normal', normals, 3],
    ['uv', nativeUV, 2],
    ['lashAtlasUV', atlasUV, 2],
    ['makeupUV', makeupUV, 2],
  ] as const)
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData.eyelashes = {
    model: customized ? EYELASH_STYLE_MODEL : model.model,
    settings,
    count,
    upper,
    lower,
    triangles: indices.length / 3,
  };
  // Étiquette anatomique depuis le guide source : une pointe recourbée peut repasser sous sa racine.
  geometry.userData.eyelashRows = Uint8Array.from(strandRows);
  const rowAttribute = new Float32Array(positions.length / 3),
    stride = (model.sections + 1) * model.sides;
  strandRows.forEach((row, strand) => rowAttribute.fill(row, strand * stride, (strand + 1) * stride));
  geometry.setAttribute('lashRow', new THREE.BufferAttribute(rowAttribute, 1));
  geometry.userData.eyelashBinding = {
    sides: model.sides,
    rows: Uint32Array.from(boundRows),
    weights: Float32Array.from(boundWeights),
    roots: Uint32Array.from(boundRoots),
    scales: Float32Array.from(boundScales),
  } satisfies EyelashBinding;
  return geometry;
}
