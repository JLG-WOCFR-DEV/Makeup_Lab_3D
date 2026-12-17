import * as THREE from 'three/webgpu';
import { cardComponents } from './fiber-groom';
import { fiberJacobian } from './fiber-geometry';
import { fiberGuideRows } from './fiber-guides';

/** Fibres procédurales guidées par les cartes ajustées ; aucune extraction du groom Epic. */
export const BROW_FIBRES_V1 = {
  model: 'brow-fibres-v1',
  sections: 12,
  sides: 4,
  radius: 0.000031,
  spacing: 0.00023,
  maxPerCard: 4,
} as const;
export const BROW_FIBRES = { ...BROW_FIBRES_V1, model: 'brow-fibres-v2' } as const;

export function buildBrowFibres(mesh: THREE.Mesh) {
  const source = mesh.geometry,
    p = source.getAttribute('position'),
    uv = source.getAttribute('uv'),
    mapped = source.getAttribute('browCanonicalUV'),
    // brow-mapping-v2 : point de la bande lu par le gel, interpolé comme les autres attributs ; absent = v1.
    reach = source.getAttribute('browCosmeticUV');
  if (!mapped) throw new Error('Les fibres exigent le mapping neutre des sourcils.');
  const positions: number[] = [],
    normals: number[] = [],
    tangents: number[] = [],
    native: number[] = [],
    makeup: number[] = [],
    cosmetic: number[] = [],
    along: number[] = [],
    indices: number[] = [];
  let count = 0;
  for (const [card, ids] of cardComponents(source).entries()) {
    const map = fiberJacobian(
      ids.map(i => new THREE.Vector3().fromBufferAttribute(p, i)),
      ids.map(i => ({ u: mapped.getX(i), v: mapped.getY(i) })),
    );
    if (!map) continue;
    const determinant = map.ux * map.vy - map.vx * map.uy;
    if (Math.abs(determinant) < 1e-10) continue;
    const ordered = fiberGuideRows(source, ids);
    if (ordered.length < 2) continue;
    const edges = ordered.map(row => [row[0]!, row.at(-1)!] as const);
    const width =
      edges.reduce(
        (sum, [a, b]) =>
          sum + new THREE.Vector3().fromBufferAttribute(p, a).distanceTo(new THREE.Vector3().fromBufferAttribute(p, b)),
        0,
      ) / edges.length;
    const strands = Math.min(BROW_FIBRES.maxPerCard, Math.max(1, Math.round(width / BROW_FIBRES.spacing)));
    for (let strand = 0; strand < strands; strand++) {
      const seed = ((card * 73 + strand * 31) % 101) / 100;
      const fraction = (strand + 0.35 + seed * 0.3) / strands;
      const path = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, dimensions: 2 | 3) =>
        edges.map(([a, b]) => {
          const point = new THREE.Vector3(
            attribute.getX(a),
            attribute.getY(a),
            dimensions === 3 ? attribute.getZ(a) : 0,
          );
          return point.lerp(
            new THREE.Vector3(attribute.getX(b), attribute.getY(b), dimensions === 3 ? attribute.getZ(b) : 0),
            fraction,
          );
        });
      const points = path(p, 3),
        curve = new THREE.CatmullRomCurve3(points),
        texture = new THREE.CatmullRomCurve3(path(uv, 2)),
        canonical = new THREE.CatmullRomCurve3(path(mapped, 2)),
        gel = reach ? new THREE.CatmullRomCurve3(path(reach, 2)) : null;
      const base = positions.length / 3,
        extent = 0.94 + 0.06 * seed;
      const normal = new THREE.Vector3(),
        across = new THREE.Vector3(),
        tangent = new THREE.Vector3();
      for (let ring = 0; ring <= BROW_FIBRES.sections; ring++) {
        const t = ring / BROW_FIBRES.sections,
          at = t * extent,
          point = curve.getPoint(at),
          tex = texture.getPoint(at),
          paint = canonical.getPoint(at),
          reached = gel?.getPoint(at);
        tangent.copy(curve.getTangent(at)).normalize();
        across.set(0, 0, 1).addScaledVector(tangent, -tangent.z).normalize();
        if (across.lengthSq() < 0.1) across.set(0, 1, 0).addScaledVector(tangent, -tangent.y).normalize();
        const side = tangent.clone().cross(across).normalize(),
          radius = BROW_FIBRES.radius * (0.8 + 0.4 * seed) * (0.03 + 0.97 * (1 - t) ** 0.65);
        for (let spoke = 0; spoke < BROW_FIBRES.sides; spoke++) {
          const angle = (spoke / BROW_FIBRES.sides) * Math.PI * 2;
          normal.copy(across).multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
          positions.push(...point.clone().addScaledVector(normal, radius).toArray());
          normals.push(...normal.toArray());
          tangents.push(...tangent.toArray(), 1);
          native.push(tex.x, tex.y);
          makeup.push(
            paint.x + (radius * (normal.x * map.vy - normal.y * map.vx)) / determinant,
            paint.y + (radius * (normal.y * map.ux - normal.x * map.uy)) / determinant,
          );
          if (reached) cosmetic.push(reached.x, reached.y);
          along.push(t);
          if (ring < BROW_FIBRES.sections) {
            const a = base + ring * BROW_FIBRES.sides + spoke,
              b = base + ring * BROW_FIBRES.sides + ((spoke + 1) % BROW_FIBRES.sides);
            indices.push(a, b, a + BROW_FIBRES.sides, b, b + BROW_FIBRES.sides, a + BROW_FIBRES.sides);
          }
        }
      }
      count++;
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [
    ['position', positions, 3],
    ['normal', normals, 3],
    ['tangent', tangents, 4],
    ['uv', native, 2],
    ['browCanonicalUV', makeup, 2],
    ['fiberT', along, 1],
  ] as const)
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  if (reach) geometry.setAttribute('browCosmeticUV', new THREE.Float32BufferAttribute(cosmetic, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData.browFibres = {
    model: BROW_FIBRES.model,
    count,
    sections: BROW_FIBRES.sections,
    sides: BROW_FIBRES.sides,
  };
  return geometry;
}
