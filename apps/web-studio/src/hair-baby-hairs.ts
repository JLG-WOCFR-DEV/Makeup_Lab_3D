import * as THREE from 'three/webgpu';
import { HEAD_CENTRE, SCALP_RADII, profileSample } from './hair-motion';
import { sample, strips, type FibreGeometry } from './hair-fibres';

/**
 * hair-baby-hairs-v1 (lu par hair-shading-v15) : cheveux courts et fins de la lisière, ajoutés à côté des cartes et des
 * fibres v1/v2, qui restent inchangées.
 * - Les racines des cartes frontales sont souvent à la raie, sous la masse : la lisière visible est plutôt le bord, côté
 *   visage, de la zone où les cartes sont posées sur la peau. Une carte sphérique (azimut × angle polaire depuis le centre
 *   de la tête) marque les cellules couvertes par des cartes à moins de `nearSkin` de la peau, hors pointes de mèche
 *   (une frange posée sur le front ne crée pas de lisière à ses pointes). Une cellule couverte dont la voisine vers le
 *   visage (en descendant) est libre appartient à la lisière.
 * - Les poils naissent sur cette bordure, un peu devant ou dessous, suivent la direction moyenne des cartes de la cellule
 *   tirée vers le visage, avec ouverture et boucle aléatoires, posés à moins d'un millimètre de la peau du profil neutre.
 * - Chaque poil est lié (`binding`, flexions) au point de carte le plus proche de la peau dans sa cellule : il suit
 *   l'ajustement au visage, le crâne, les bijoux et le mouvement comme les fibres. Il ne bloque pas le pinceau.
 * - Graine dans [0 ; 0,5[ : hors du tri des frisottis v14, un peu moins de mélanine que la moyenne.
 * Choix visuels versionnés, non mesurés. Seuls le front et les tempes sont traités (azimut ±`azimuth`).
 */
export const HAIR_BABY_HAIRS = {
  model: 'hair-baby-hairs-v1',
  maxPerStyle: 720,
  samples: 9,
  sides: 3,
  radiusMetres: [0.000018, 0.00003],
  lengthMetres: [0.003, 0.012],
  /** Naissance par rapport à la bordure, vers le visage (négatif : sous les cartes) ; hauteur au-dessus de la peau. */
  forwardMetres: [-0.0015, 0.003],
  liftMetres: [0.00012, 0.0008],
  /** Carte sphérique : pas (radians), zone frontale, cartes près de la peau et hors pointes, voisin testé vers le visage. */
  cell: 0.009,
  azimuth: 1.95,
  polar: [0.55, 1.72],
  nearSkin: 0.005,
  maxAlong: 0.6,
  edgeMetres: 0.003,
  /** Part de la direction vers le visage ; ouverture et boucle totales (radians). */
  faceward: 0.35,
  spread: 0.55,
  curl: 1.5,
  /** Allongement maximal du chemin posé sur la peau par rapport à la longueur tirée. */
  maxStretch: 1.15,
} as const;

const random = (seed: number) => (Math.imul(seed ^ (seed >>> 16), 2654435761) >>> 0) / 4294967296;
const skinRadius = (point: THREE.Vector3) => profileSample(SCALP_RADII, point);
const azimuthOf = (p: THREE.Vector3) => Math.atan2(p.x - HEAD_CENTRE.x, p.z - HEAD_CENTRE.z);
const polarOf = (p: THREE.Vector3) =>
  Math.acos(THREE.MathUtils.clamp((p.y - HEAD_CENTRE.y) / p.distanceTo(HEAD_CENTRE), -1, 1));
const onSkin = (azimuth: number, polar: number, lift = 0) => {
  const n = new THREE.Vector3(
    Math.sin(polar) * Math.sin(azimuth),
    Math.cos(polar),
    Math.sin(polar) * Math.cos(azimuth),
  );
  const probe = HEAD_CENTRE.clone().addScaledVector(n, 0.1);
  return HEAD_CENTRE.clone().addScaledVector(n, skinRadius(probe) + lift);
};

interface Cell {
  growth: THREE.Vector3;
  height: number;
  mesh: number;
  indices: number[];
  weights: number[];
}

/** Une géométrie par maillage de cartes (alignée sur `meshes`), après prepareHairMotion et avant face-hair-fit. */
export function buildBabyHairs(
  meshes: readonly THREE.Mesh[],
  budget: number = HAIR_BABY_HAIRS.maxPerStyle,
): FibreGeometry[] {
  const { cell, azimuth, polar, nearSkin, maxAlong, samples, sides } = HAIR_BABY_HAIRS;
  const columns = Math.ceil((2 * azimuth) / cell),
    rows = Math.ceil((polar[1] - polar[0]) / cell);
  const cells: (Cell | null)[] = new Array(columns * rows).fill(null);
  const cellOf = (p: THREE.Vector3) => {
    const a = azimuthOf(p),
      q = polarOf(p);
    if (Math.abs(a) >= azimuth || q < polar[0] || q >= polar[1]) return -1;
    return Math.floor((a + azimuth) / cell) + columns * Math.floor((q - polar[0]) / cell);
  };
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    p = new THREE.Vector3();
  meshes.forEach((mesh, meshIndex) => {
    const position = mesh.geometry.getAttribute('position'),
      uv = mesh.geometry.getAttribute('uv');
    for (const strip of strips(mesh.geometry)) {
      if (strip.maxV - strip.minV < 1e-5 || strip.maxU - strip.minU < 1e-5) continue;
      const u = (strip.minU + strip.maxU) / 2,
        first = sample(mesh, strip, u, strip.minV + (strip.maxV - strip.minV) * 0.001),
        last = sample(mesh, strip, u, strip.maxV - (strip.maxV - strip.minV) * 0.001);
      if (!first || !last) continue;
      const fw = first.point.clone().applyMatrix4(mesh.matrixWorld),
        lw = last.point.clone().applyMatrix4(mesh.matrixWorld);
      const fBend = first.bends.reduce((s, x) => s + x.lengthSq(), 0),
        lBend = last.bends.reduce((s, x) => s + x.lengthSq(), 0);
      const reversed =
        Math.abs(fBend - lBend) > 1e-12
          ? lBend < fBend
          : lw.distanceToSquared(HEAD_CENTRE) < fw.distanceToSquared(HEAD_CENTRE);
      for (const [ia, ib, ic] of strip.triangles as [number, number, number][]) {
        a.fromBufferAttribute(position, ia).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(position, ib).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(position, ic).applyMatrix4(mesh.matrixWorld);
        const v = (uv.getY(ia) + uv.getY(ib) + uv.getY(ic)) / 3,
          along = (reversed ? strip.maxV - v : v - strip.minV) / (strip.maxV - strip.minV);
        if (along > maxAlong) continue;
        // Direction de la mèche sur ce triangle : gradient de V, orienté de la racine vers la pointe.
        const va = uv.getY(ia),
          vb = uv.getY(ib),
          vc = uv.getY(ic),
          e1 = b.clone().sub(a),
          e2 = c.clone().sub(a);
        const growth = e1
          .clone()
          .multiplyScalar(vb - va)
          .add(e2.clone().multiplyScalar(vc - va))
          .multiplyScalar(reversed ? -1 : 1);
        if (growth.lengthSq() < 1e-16) continue;
        growth.normalize();
        const edges = Math.min(6, Math.max(1, Math.ceil(Math.max(e1.length(), e2.length()) / 0.001)));
        for (let i = 0; i < edges; i++)
          for (let j = 0; j < edges - i; j++) {
            const s = (i + 1 / 3) / edges,
              t = (j + 1 / 3) / edges,
              w = 1 - s - t;
            p.copy(a).multiplyScalar(w).addScaledVector(b, s).addScaledVector(c, t);
            const at = cellOf(p);
            if (at < 0) continue;
            const height = p.distanceTo(HEAD_CENTRE) - skinRadius(p);
            if (height > nearSkin) continue;
            const current = cells[at];
            if (!current)
              cells[at] = {
                growth: growth.clone(),
                height,
                mesh: meshIndex,
                indices: [ia, ib, ic],
                weights: [w, s, t],
              };
            else {
              current.growth.add(growth);
              if (height < current.height)
                Object.assign(current, { height, mesh: meshIndex, indices: [ia, ib, ic], weights: [w, s, t] });
            }
          }
      }
    }
  });
  // Bordure côté visage : couverte, et libre à `edgeMetres` plus bas.
  const edge: number[] = [],
    step = Math.max(1, Math.round(HAIR_BABY_HAIRS.edgeMetres / 0.09 / cell));
  for (let row = 0; row + step < rows; row++)
    for (let column = 0; column < columns; column++) {
      const at = column + columns * row;
      if (cells[at] && !cells[at + step * columns]) edge.push(at);
    }
  const keep = Math.min(1, budget / Math.max(1, edge.length));
  const outputs = meshes.map(() => ({
    positions: [] as number[],
    normals: [] as number[],
    tangents: [] as number[],
    uvs: [] as number[],
    indices: [] as number[],
    cardIndices: [] as number[],
    cardWeights: [] as number[],
    bends: [] as number[][],
    count: 0,
  }));
  outputs.forEach((out, i) => {
    out.bends = (meshes[i]!.geometry.morphAttributes.position ?? []).map(() => []);
  });
  const down = new THREE.Vector3(0, -1, 0),
    axis = new THREE.Vector3(),
    side = new THREE.Vector3(),
    cross = new THREE.Vector3();
  for (const at of edge) {
    const seed = random(at * 2654435761 + 977);
    if (seed >= keep) continue;
    const r = (n: number) => random(at * 40503 + n * 2246822519 + 31);
    const info = cells[at]!,
      mesh = meshes[info.mesh]!,
      out = outputs[info.mesh]!;
    const column = at % columns,
      row = Math.floor(at / columns);
    const start = onSkin((column + r(1)) * cell - azimuth, polar[0] + (row + r(2)) * cell);
    const normal = start.clone().sub(HEAD_CENTRE).normalize();
    const faceward = down.clone().addScaledVector(normal, -down.dot(normal)).normalize();
    start.addScaledVector(faceward, THREE.MathUtils.lerp(...HAIR_BABY_HAIRS.forwardMetres, r(3)));
    const growth = info.growth.clone().addScaledVector(normal, -info.growth.dot(normal));
    let direction = (growth.lengthSq() > 1e-12 ? growth.normalize() : faceward.clone())
      .multiplyScalar(1 - HAIR_BABY_HAIRS.faceward)
      .addScaledVector(faceward, HAIR_BABY_HAIRS.faceward)
      .normalize();
    direction.applyAxisAngle(normal, (r(4) * 2 - 1) * HAIR_BABY_HAIRS.spread);
    const length = THREE.MathUtils.lerp(...HAIR_BABY_HAIRS.lengthMetres, r(5)),
      curl = (r(6) * 2 - 1) * HAIR_BABY_HAIRS.curl,
      stride = length / (samples - 1);
    const path: THREE.Vector3[] = [],
      current = start.clone();
    for (let i = 0; i < samples; i++) {
      const t = i / (samples - 1),
        n = current.clone().sub(HEAD_CENTRE).normalize();
      path.push(
        HEAD_CENTRE.clone().addScaledVector(
          n,
          skinRadius(current) + THREE.MathUtils.lerp(...HAIR_BABY_HAIRS.liftMetres, t),
        ),
      );
      direction = direction
        .addScaledVector(n, -direction.dot(n))
        .normalize()
        .applyAxisAngle(n, curl / (samples - 1));
      current.copy(path[i]!).addScaledVector(direction, stride);
    }
    // Un saut du profil de peau (oreille, bord de la grille) allongerait le poil : on l'écarte, comme les fibres.
    let travelled = 0;
    for (let i = 1; i < samples; i++) travelled += path[i]!.distanceTo(path[i - 1]!);
    if (travelled > length * HAIR_BABY_HAIRS.maxStretch) continue;
    // Liaison et flexions : le point de carte le plus proche de la peau dans la cellule.
    const g = mesh.geometry,
      bends = (g.morphAttributes.position ?? []).map(morph =>
        [0, 1, 2].reduce(
          (sum, k) =>
            sum.addScaledVector(new THREE.Vector3().fromBufferAttribute(morph, info.indices[k]!), info.weights[k]!),
          new THREE.Vector3(),
        ),
      );
    const inverse = mesh.matrixWorld.clone().invert(),
      normalInverse = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld).invert();
    const scale = mesh.matrixWorld.getMaxScaleOnAxis(),
      radius = THREE.MathUtils.lerp(...HAIR_BABY_HAIRS.radiusMetres, r(7)) / scale;
    const base = out.positions.length / 3;
    for (let i = 0; i < samples; i++) {
      const t = i / (samples - 1);
      axis
        .copy(path[Math.min(i + 1, samples - 1)]!)
        .sub(path[Math.max(0, i - 1)]!)
        .applyMatrix3(normalInverse)
        .normalize();
      const n = path[i]!.clone().sub(HEAD_CENTRE).applyMatrix3(normalInverse).normalize();
      cross.copy(n).addScaledVector(axis, -n.dot(axis)).normalize();
      side.copy(axis).cross(cross).normalize();
      const taper =
        (0.55 + 0.45 * THREE.MathUtils.smoothstep(t, 0, 0.15)) * (1 - 0.95 * THREE.MathUtils.smoothstep(t, 0.5, 1));
      const point = path[i]!.clone().applyMatrix4(inverse);
      out.cardIndices.push(...info.indices);
      out.cardWeights.push(...info.weights);
      for (let j = 0; j < sides; j++) {
        const angle = (j / sides) * Math.PI * 2,
          offset = cross.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
        out.positions.push(
          ...point
            .clone()
            .addScaledVector(offset, radius * taper)
            .toArray(),
        );
        out.normals.push(...offset.toArray());
        out.tangents.push(axis.x, axis.y, axis.z, 1);
        out.uvs.push(t, (seed / keep) * 0.5);
        bends.forEach((bend, mode) => out.bends[mode]!.push(...bend.toArray()));
        if (i < samples - 1) {
          const v0 = base + i * sides + j,
            v1 = base + i * sides + ((j + 1) % sides);
          out.indices.push(v0, v1, v0 + sides, v1, v1 + sides, v0 + sides);
        }
      }
    }
    out.count++;
  }
  return outputs.map(out => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(out.normals, 3));
    geometry.setAttribute('tangent', new THREE.Float32BufferAttribute(out.tangents, 4));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(out.uvs, 2));
    geometry.setAttribute(
      'hairStrand',
      new THREE.Float32BufferAttribute(new Float32Array(out.positions.length / 3).fill(1), 1),
    );
    geometry.setIndex(out.indices);
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = out.bends.map(values => new THREE.Float32BufferAttribute(values, 3));
    if (out.count) geometry.computeBoundingBox();
    else geometry.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
    let envelope = 0;
    for (let i = 0; i < out.positions.length; i += 3)
      envelope = Math.max(
        envelope,
        out.bends.reduce((sum, values) => sum + Math.hypot(values[i]!, values[i + 1]!, values[i + 2]!), 0),
      );
    geometry.boundingBox!.expandByScalar(envelope);
    geometry.boundingSphere = geometry.boundingBox!.getBoundingSphere(new THREE.Sphere());
    return {
      geometry,
      count: out.count,
      hairline: out.count,
      interior: 0,
      samples,
      trianglesPerFibre: (samples - 1) * sides * 2,
      binding: { indices: new Uint32Array(out.cardIndices), weights: new Float32Array(out.cardWeights) },
    };
  });
}
