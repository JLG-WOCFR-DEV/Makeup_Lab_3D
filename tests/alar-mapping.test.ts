import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { parseCanonicalOBJ, landmarkUV, regionClassifier } from '../packages/face-canonical/src/model';
import { loadFace } from './anatomy-metrics';
import { surfacePaintUV } from '../apps/web-studio/src/surface-picking';
import { prepareAlarMapping, setAlarMapping } from '../apps/web-studio/src/alar-mapping';
import { sameBits } from './same-bits';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
it('repère les triangles visibles non maquillables des ailes du nez', async () => {
  const loaded = await loadFace('makeup-neutral', face);
  try {
    const mesh = loaded.skin,
      p = mesh.geometry.getAttribute('position'),
      uv = mesh.geometry.getAttribute('uv1'),
      index = mesh.geometry.index!;
    const merged = new Float32Array(uv.count * 4);
    for (let i = 0; i < uv.count; i++)
      merged.set(
        [uv.getX(i), uv.getY(i), uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1 ? 1 : 0, 0],
        i * 4,
      );
    mesh.geometry.setAttribute('lidUV', new THREE.BufferAttribute(merged, 4));
    const nativeUV = Float32Array.from(uv.array),
      original = merged.slice(),
      mapping = prepareAlarMapping(mesh.geometry);
    setAlarMapping(mesh.geometry, true);
    const nodes: { ids: number[]; point: THREE.Vector3; valid: boolean; edges: Set<number> }[] = [],
      nodeOf = new Uint32Array(p.count),
      weld = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const point = new THREE.Vector3().fromBufferAttribute(p, i),
        key = point
          .toArray()
          .map(v => Math.round(v * 1e7))
          .join('/');
      let n = weld.get(key);
      if (n === undefined) {
        n = nodes.length;
        weld.set(key, n);
        nodes.push({ ids: [], point: point.applyMatrix4(mesh.matrixWorld), valid: false, edges: new Set() });
      }
      nodes[n]!.ids.push(i);
      nodes[n]!.valid ||= uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1;
      nodeOf[i] = n;
    }
    for (let i = 0; i < index.count; i += 3) {
      const ids = [nodeOf[index.getX(i)]!, nodeOf[index.getX(i + 1)]!, nodeOf[index.getX(i + 2)]!];
      for (const a of ids) for (const b of ids) if (a !== b) nodes[a]!.edges.add(b);
    }
    const seen = new Set<number>(),
      components = [];
    for (let n = 0; n < nodes.length; n++)
      if (!nodes[n]!.valid && !seen.has(n)) {
        const list = [n],
          boundary = new Set<number>();
        seen.add(n);
        for (let at = 0; at < list.length; at++)
          for (const other of nodes[list[at]!]!.edges) {
            if (nodes[other]!.valid) boundary.add(other);
            else if (!seen.has(other)) {
              seen.add(other);
              list.push(other);
            }
          }
        const box = new THREE.Box3().setFromPoints(list.map(id => nodes[id]!.point));
        const boundaryUV = [...boundary].flatMap(id =>
          nodes[id]!.ids.filter(i => uv.getX(i) >= 0).map(i => [uv.getX(i), 1 - uv.getY(i)]),
        );
        components.push({
          count: list.length,
          box: [box.min.toArray(), box.max.toArray()],
          boundary: boundary.size,
          uv: boundaryUV.length
            ? [
                Math.min(...boundaryUV.map(v => v[0]!)),
                Math.max(...boundaryUV.map(v => v[0]!)),
                Math.min(...boundaryUV.map(v => v[1]!)),
                Math.max(...boundaryUV.map(v => v[1]!)),
              ]
            : [],
        });
      }
    const records = [],
      anchors = [1, 4, 5, 48, 64, 98, 129, 195, 294, 327, 358].map(id => ({
        id,
        uv: landmarkUV(face, id),
        point: loaded.surface.worldPoint(landmarkUV(face, id))?.toArray(),
      }));
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (ids.every(id => uv.getX(id) >= 0 && uv.getY(id) >= 0 && uv.getX(id) <= 1 && uv.getY(id) <= 1)) continue;
      const vertices = ids.map(id => new THREE.Vector3().fromBufferAttribute(p, id).applyMatrix4(mesh.matrixWorld));
      const triangle = new THREE.Triangle(vertices[0]!, vertices[1]!, vertices[2]!),
        centre = triangle.getMidpoint(new THREE.Vector3()),
        normal = triangle.getNormal(new THREE.Vector3());
      if (
        Math.abs(centre.x) < 0.008 ||
        Math.abs(centre.x) > 0.032 ||
        centre.y < 1.54 ||
        centre.y > 1.58 ||
        centre.z < 0.1
      )
        continue;
      const origin = new THREE.Vector3(Math.sign(centre.x) * 0.18, centre.y + 0.01, 0.5),
        direction = centre.clone().sub(origin).normalize();
      const hit = new THREE.Raycaster(origin, direction).intersectObject(mesh)[0];
      if (!hit || hit.point.distanceTo(centre) > 0.00001) continue;
      records.push({
        triangle: i / 3,
        ids,
        point: centre.toArray(),
        normal: normal.toArray(),
        uv: ids.map(id => [uv.getX(id), uv.getY(id)]),
        paint: surfacePaintUV(hit, false),
      });
    }
    mkdirSync('output/alar-mapping', { recursive: true });
    writeFileSync('output/alar-mapping/neutral.json', JSON.stringify({ anchors, records, components }, null, 2));
    // Le défaut demandé : un triangle de peau exposé du pli alaire doit pouvoir recevoir le pinceau.
    expect(mapping.components.sort((a, b) => a - b)).toEqual([24, 29]);
    expect(records.filter(record => Math.abs(record.point[0]!) > 0.016 && record.paint === null).length).toBe(0);
    // Les triangles internes sous le nez ne sont pas englobés par la correction.
    expect(
      records.filter(record => Math.abs(record.point[0]!) < 0.014 && record.paint === null).length,
    ).toBeGreaterThan(0);
    expect(sameBits(nativeUV, uv.array)).toBe(true);
    // Chaque début de geste le redemande : sans changement, rien n'est renvoyé ni recalculé (la version compte les envois).
    const lid = mesh.geometry.getAttribute('lidUV') as THREE.BufferAttribute,
      sent = lid.version;
    setAlarMapping(mesh.geometry, true);
    expect(lid.version).toBe(sent);
    setAlarMapping(mesh.geometry, false);
    expect(sameBits(original, merged)).toBe(true);
    expect(lid.version).toBe(sent + 1);
  } finally {
    loaded.surface.dispose();
  }
});

it.each(METAHUMAN_FACES)(
  '$id : raccord borné aux deux ailes, restauration exacte et atlas source intact',
  async ({ id }) => {
    const directory = `apps/web-studio/public/assets/avatars/${id}/`,
      manifest = JSON.parse(readFileSync(directory + 'manifest.json', 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync(directory + manifest.geometry)).buffer,
      '',
    );
    let skin!: THREE.Mesh;
    scene.traverse(object => {
      if (object instanceof THREE.Mesh && (object.material as THREE.Material).userData.makeupSurface === 'skin')
        skin = object;
    });
    const geometry = skin.geometry,
      uv0 = geometry.getAttribute('uv'),
      uv1 = geometry.getAttribute('uv1'),
      index = geometry.index!,
      positions = geometry.getAttribute('position');
    const originalUV0 = Float32Array.from(uv0.array),
      originalUV1 = Float32Array.from(uv1.array),
      originalPositions = Float32Array.from(positions.array);
    const merged = new Float32Array(uv1.count * 4);
    for (let i = 0; i < uv1.count; i++)
      merged.set(
        [
          uv1.getX(i),
          uv1.getY(i),
          uv1.getX(i) >= 0 && uv1.getX(i) <= 1 && uv1.getY(i) >= 0 && uv1.getY(i) <= 1 ? 1 : 0,
          0,
        ],
        i * 4,
      );
    geometry.setAttribute('lidUV', new THREE.BufferAttribute(merged, 4));
    const original = merged.slice();
    const mapping = prepareAlarMapping(geometry),
      selected = new Set(mapping.ids),
      classify = regionClassifier(face, 'p1-regions-v5');
    expect(mapping.components).toHaveLength(2);
    expect(mapping.ids.length).toBeGreaterThan(50);
    setAlarMapping(geometry, true);
    const lid = geometry.getAttribute('lidUV');
    let affected = 0,
      degenerate = 0,
      positive = 0,
      negative = 0,
      invalid = 0;
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (!ids.some(id => selected.has(id))) continue;
      affected++;
      const points = ids.map(id => new THREE.Vector2(lid.getX(id), lid.getY(id)));
      const [a, b, c] = points as [THREE.Vector2, THREE.Vector2, THREE.Vector2];
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (Math.abs(area) < 1e-12) degenerate++;
      else if (area > 0) positive++;
      else negative++;
      if (classify({ u: (a.x + b.x + c.x) / 3, v: 1 - (a.y + b.y + c.y) / 3 }) !== 'faceSkin') invalid++;
    }
    mkdirSync('output/alar-mapping', { recursive: true });
    writeFileSync(
      `output/alar-mapping/${id}-mapping.json`,
      JSON.stringify({
        components: mapping.components,
        vertices: mapping.ids.length,
        affected,
        degenerate,
        positive,
        negative,
        invalid,
      }),
    );
    expect(degenerate).toBe(0);
    expect(invalid).toBe(0);
    expect(
      sameBits(originalUV0, uv0.array) &&
        sameBits(originalUV1, uv1.array) &&
        sameBits(originalPositions, positions.array),
    ).toBe(true);
    setAlarMapping(geometry, false);
    expect(sameBits(original, merged)).toBe(true);
    // Le fallback sans rig doit fournir le même support sans modifier UV1, puis retrouver le neutre.
    geometry.deleteAttribute('lidUV');
    prepareAlarMapping(geometry);
    const fallback = Float32Array.from(geometry.getAttribute('lidUV').array);
    setAlarMapping(geometry, true);
    setAlarMapping(geometry, false);
    expect(sameBits(fallback, geometry.getAttribute('lidUV').array) && sameBits(originalUV1, uv1.array)).toBe(true);
    scene.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
  },
);
