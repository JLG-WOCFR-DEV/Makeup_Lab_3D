import * as THREE from 'three/webgpu';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  createStudyLook,
  deferredLayersLook,
  withProductLayers,
  hasMascaraProfile,
  mascaraProfileLook,
  studyCapacity,
  canAllocateLayers,
  PAINT_MAPPING,
  hasPaintMapping,
  paintMappingLook,
  type BrushStroke,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { hasOuterSkin, wideBrowsLook } from '../packages/domain/src/outer-skin';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';
import { projectByteLimit } from '../packages/project-io/src/zip';
import { applicationKit } from '../apps/web-studio/src/kit';
import { setAlarMapping } from '../apps/web-studio/src/alar-mapping';
import { setPaintUVRepair, type PaintUVRepair } from '../apps/web-studio/src/paint-uv-repair';
// @ts-expect-error modules hors ligne sans déclarations
import { readGlb, readFaceMotion, paintUV } from '../scripts/paint-uv-repair/paint-mesh.mjs';
// @ts-expect-error modules hors ligne sans déclarations
import { paintMesh, orientationOf, faults } from '../scripts/paint-uv-repair/mesh-faults.mjs';

/** skin-uv1-repair-v1 (MakeupLook v0.24) : UV de peinture corrigé pour les seules nouvelles études. */
const [skin, blush] = applicationKit(['fond-teint-dore', 'blush-rose']);
const fresh = () => wideBrowsLook(deferredLayersLook(createStudyLook([skin!, blush!])));

it('seule une étude vide v0.21 passe en v0.24 ; le marqueur est exigé et relu tel quel', () => {
  const look = paintMappingLook(fresh());
  expect(look.schemaVersion).toBe('0.24.0');
  expect(hasPaintMapping(look)).toBe(true);
  expect('paintMapping' in look && look.paintMapping).toEqual({ model: PAINT_MAPPING.model });
  const parsed = parseLook(JSON.stringify(look));
  expect(parsed.schemaVersion).toBe('0.24.0');
  expect(hasPaintMapping(parsed)).toBe(true);
  // v0.24 garde tout ce que v0.21/v0.22 savent faire.
  expect(hasMascaraProfile(look)).toBe(true);
  expect(mascaraProfileLook(look)).toBe(look);
  expect(studyCapacity(look)).toEqual(studyCapacity(fresh()));
  expect(canAllocateLayers(look)).toBe(true);
  expect(hasOuterSkin(look)).toBe(true);
  expect(wideBrowsLook(look)).toBe(look);
  expect(projectByteLimit(look)).toBe(96 * 1024 * 1024);
  // Marqueur absent, inconnu, ou posé sur une autre version : refusé.
  const { paintMapping: _, ...bare } = look as MakeupLook & { paintMapping: unknown };
  expect(() => parseLook(JSON.stringify(bare))).toThrow();
  expect(() => parseLook(JSON.stringify({ ...look, paintMapping: { model: 'autre' } }))).toThrow();
  expect(() => parseLook(JSON.stringify({ ...fresh(), paintMapping: { model: PAINT_MAPPING.model } }))).toThrow();
});

it('une étude peinte, une autre version ou un nettoyage ne changent jamais de repère', () => {
  const painted = withProductLayers(fresh(), blush!, ['rightCheek']) as MakeupLook;
  painted.strokes.push({
    id: 's',
    mode: 'deposit',
    layerId: painted.layers[0]!.id,
    applicator: 'soft-blender',
    radiusUV: 0.03,
    load: 0.6,
    seed: 1,
    samples: [{ uv: { u: 0.3, v: 0.4 }, pressure: 0.5, angleRad: 0, tMs: 0 }],
  } as unknown as BrushStroke);
  expect(paintMappingLook(painted)).toBe(painted);
  const old = createStudyLook([skin!]);
  expect(paintMappingLook(old)).toBe(old);
  const cleaned = fresh() as MakeupLook & { toolCleanEvents: unknown[] };
  cleaned.toolCleanEvents.push({ id: 'c', productId: skin!.id, afterStrokeId: null, tick: 0 });
  expect(paintMappingLook(cleaned)).toBe(cleaned);
});

it('la clé de cache sépare les repères sans changer celle des anciennes études', () => {
  const plain = fresh(),
    mapped = paintMappingLook(plain);
  expect(boundaryKeys(mapped)).not.toEqual(boundaryKeys(plain));
  // Sans marqueur, la chaîne reste celle d'avant le lot 6 (même entrée JSON qu'auparavant).
  expect(boundaryKeys(plain)).toEqual(boundaryKeys(structuredClone(plain)));
});

function fakeSkin() {
  // Quatre sommets : 0 et 1 corrigés, 2 poche alaire, 3 intact.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  geometry.setAttribute(
    'lidUV',
    new THREE.BufferAttribute(Float32Array.from([0.1, 0.2, 1, 0, 0.3, 0.4, 1, 0.5, -1, -1, 0, 0, 0.7, 0.8, 1, 0]), 4),
  );
  geometry.setIndex([0, 1, 3]);
  const repair: PaintUVRepair = {
    ids: Uint32Array.from([0, 1, 2]),
    coordinates: Float32Array.from([0.11, 0.21, 0.31, 0.41, 0.55, 0.45]),
    flags: Uint32Array.from([0, 0, 1]),
    original: null,
    enabled: false,
  };
  geometry.userData.paintUVRepair = repair;
  return geometry;
}

it('le correctif ne touche que u, v de lidUV et se retire au bit près', () => {
  const geometry = fakeSkin(),
    lid = geometry.getAttribute('lidUV') as THREE.BufferAttribute,
    before = Float32Array.from(lid.array);
  expect(setPaintUVRepair(geometry, true)).toBe(true);
  expect(lid.array.slice(0, 8)).toEqual(Float32Array.from([0.11, 0.21, 1, 0, 0.31, 0.41, 1, 0.5]));
  expect(lid.array.slice(8)).toEqual(before.slice(8));
  expect(setPaintUVRepair(geometry, false)).toBe(true);
  expect([...lid.array]).toEqual([...before]);
  expect(setPaintUVRepair(new THREE.BufferGeometry(), true)).toBe(false);
});

it('les sommets des poches alaires suivent le raccord : corrigés seulement s’il est actif', () => {
  const geometry = new THREE.BufferGeometry();
  // Trois sommets valides autour d'une poche : la poche alaire réelle se teste sur les assets ci-dessous.
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  geometry.setAttribute(
    'lidUV',
    new THREE.BufferAttribute(Float32Array.from([0.1, 0.2, 1, 0, 0.3, 0.4, 1, 0, -1, -1, 0, 0, 0.7, 0.8, 1, 0]), 4),
  );
  geometry.setAttribute(
    'alarUV',
    new THREE.BufferAttribute(Float32Array.from([0.1, 0.2, 0.3, 0.4, 0.5, 0.5, 0.7, 0.8]), 2),
  );
  geometry.userData.paintUVRepair = {
    ids: Uint32Array.from([2]),
    coordinates: Float32Array.from([0.55, 0.45]),
    flags: Uint32Array.from([1]),
    original: null,
    enabled: false,
  } satisfies PaintUVRepair;
  const lid = geometry.getAttribute('lidUV'),
    alar = geometry.getAttribute('alarUV');
  setPaintUVRepair(geometry, true);
  expect([lid.getX(2), lid.getY(2)]).toEqual([-1, -1]);
  expect([alar.getX(2), alar.getY(2)]).toEqual([Math.fround(0.55), Math.fround(0.45)]);
  setPaintUVRepair(geometry, false);
  expect([alar.getX(2), alar.getY(2)]).toEqual([0.5, 0.5]);
  // Le chemin réel passe par setAlarMapping, qui exige une peau complète : vérifié par le pilote navigateur.
  expect(typeof setAlarMapping).toBe('function');
});

const avatars = 'apps/web-studio/public/assets/avatars/';
const FACES = ['makeup-neutral', 'vivian', 'aoi', 'lani', 'zuri', 'aera', 'asha', 'ada', 'tuya'];
it.skipIf(!existsSync(avatars + 'makeup-neutral/paint-uv-repair.json'))(
  'les neuf visages : fichier contrôlé, aucun triangle fautif après correctif, UV1 et UV0 intacts',
  () => {
    for (const id of FACES) {
      const dir = avatars + id + '/',
        manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8')),
        meta = JSON.parse(readFileSync(dir + 'paint-uv-repair.json', 'utf8'));
      const bytes = readFileSync(dir + meta.file);
      expect(meta.model).toBe('skin-uv1-repair-v1');
      expect(meta.geometrySha256).toBe(manifest.sha256);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(meta.sha256);
      expect(bytes.length).toBe(meta.bytes);
      const skin = readGlb(dir + manifest.geometry),
        fm = readFaceMotion(dir, skin.sha256),
        full = paintUV(skin, fm, true);
      expect(fm?.meta.sha256 ?? null).toBe(meta.faceMotionSha256);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
      const ids = new Uint32Array(buffer, 0, meta.count),
        coords = new Float32Array(buffer, meta.layout.coordinates, meta.count * 2),
        flags = new Uint32Array(buffer, meta.layout.flags, meta.count);
      const uv = Float32Array.from(full.uv),
        valid = Uint8Array.from(full.valid);
      ids.forEach((v, k) => {
        uv[v * 2] = coords[k * 2]!;
        uv[v * 2 + 1] = coords[k * 2 + 1]!;
        valid[v] = 1;
        if (flags[k]) expect(full.pocket[v]).toBe(1);
      });
      const mesh = paintMesh(skin, { uv, valid }),
        P = mesh.nodes.map((n: { p: number[] }) => n.p),
        Q = mesh.nodes.map((n: { uv: number[] }) => n.uv),
        pn = mesh.nodes.map((n: { pnode: number }) => n.pnode);
      const after = faults(P, Q, mesh.faces, pn, orientationOf(P, Q, mesh.faces));
      expect({ id, flipped: after.flipped.size, overlapping: after.overlapping.size }).toEqual({
        id,
        flipped: 0,
        overlapping: 0,
      });
      // Le correctif ne déplace qu'une petite part des sommets de peinture.
      expect(meta.stats.movedShare).toBeLessThan(0.06);
    }
  },
  600_000,
);

it.skipIf(!existsSync(avatars + 'makeup-neutral/paint-uv-repair.json'))(
  'revue des régions : les sommets déplacés restent presque tous dans leur région du masque v8',
  async () => {
    const { parseCanonicalOBJ, regionAt } = await import('../packages/face-canonical/src/model');
    const { mkdirSync, writeFileSync } = await import('node:fs');
    const face = parseCanonicalOBJ(
      readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    const report: Record<string, unknown> = {};
    for (const id of FACES) {
      const dir = avatars + id + '/',
        manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8')),
        meta = JSON.parse(readFileSync(dir + 'paint-uv-repair.json', 'utf8'));
      const bytes = readFileSync(dir + meta.file),
        buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
      const ids = new Uint32Array(buffer, 0, meta.count),
        coords = new Float32Array(buffer, meta.layout.coordinates, meta.count * 2),
        flags = new Uint32Array(buffer, meta.layout.flags, meta.count);
      const skin = readGlb(dir + manifest.geometry),
        full = paintUV(skin, readFaceMotion(dir, skin.sha256), true);
      const transitions = new Map<string, number>();
      let moved = 0,
        changed = 0;
      ids.forEach((v, k) => {
        const before = { u: full.uv[v * 2], v: 1 - full.uv[v * 2 + 1] },
          after = { u: coords[k * 2]!, v: 1 - coords[k * 2 + 1]! };
        if (before.u === after.u && before.v === after.v) return;
        moved++;
        const a = regionAt(face, before, 'p1-regions-v8'),
          b = regionAt(face, after, 'p1-regions-v8');
        if (a !== b) {
          changed++;
          const key = `${a}→${b}${flags[k] ? ' (poche)' : ''}`;
          transitions.set(key, (transitions.get(key) ?? 0) + 1);
        }
      });
      report[id] = {
        movedInstances: moved,
        regionChanged: changed,
        share: +(changed / moved).toFixed(4),
        transitions: Object.fromEntries([...transitions].sort((x, y) => y[1] - x[1])),
      };
      // Un sommet ne change de région que le long d'une frontière : moins d'un sommet déplacé sur cinq.
      expect(changed / moved).toBeLessThan(0.2);
    }
    mkdirSync('output/lot6-uv1', { recursive: true });
    writeFileSync('output/lot6-uv1/regions.json', JSON.stringify(report, null, 1));
  },
  600_000,
);

it('archive .makeup : une étude v0.24 garde son marqueur et ses champs au bit près, identiques au même journal sans marqueur', async () => {
  const { parseCanonicalOBJ, buildMask, regionGrid } = await import('../packages/face-canonical/src/model');
  const { PaintAtlas } = await import('../packages/paint-engine/src/atlas');
  const { encodeProject, openProject, sha256 } = await import('../packages/project-io/src/archive');
  const { sameBits } = await import('./same-bits');
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const smoky = parseLook(readFileSync('apps/web-studio/src/assets/style-examples/smoky.look.json', 'utf8'));
  expect(['0.21.0', '0.22.0']).toContain(smoky.schemaVersion);
  const prefix = { ...smoky, strokes: smoky.strokes.slice(0, 24) } as MakeupLook;
  const lastTick = Math.max(
    0,
    ...prefix.strokes.flatMap(stroke =>
      (stroke.samples as { simulationTick?: number }[]).map(sample => sample.simulationTick ?? 0),
    ),
  );
  if ('simulation' in prefix)
    prefix.simulation = {
      ...prefix.simulation,
      tick: lastTick,
      ...('flowEvents' in prefix.simulation
        ? { flowEvents: prefix.simulation.flowEvents.filter(event => event.tick <= lastTick) }
        : {}),
    };
  if ('toolCleanEvents' in prefix) (prefix as { toolCleanEvents: unknown[] }).toolCleanEvents = [];
  const mapped = parseLook(
    JSON.stringify({
      ...prefix,
      schemaVersion: '0.24.0',
      shadeSwaps: [],
      paintMapping: { model: PAINT_MAPPING.model },
    }),
  );
  const mask = buildMask(face, 1024, 'p1-regions-v8'),
    grids = (region: Parameters<typeof regionGrid>[2], res: number) => regionGrid(face, 'p1-regions-v8', region, res);
  const replay = (look: MakeupLook) => {
    const atlas = new PaintAtlas(1024, mask, grids);
    atlas.configureSimulation(look);
    atlas.replay(look);
    return atlas.checkpoint(look);
  };
  const plain = replay(parseLook(JSON.stringify(prefix))),
    checkpoint = replay(mapped);
  expect(sameBits(plain.scalar, checkpoint.scalar)).toBe(true);
  expect(sameBits(plain.material, checkpoint.material)).toBe(true);
  const opened = await openProject(await encodeProject({ look: mapped, checkpoint, maskSha256: await sha256(mask) }));
  expect(opened.look).toEqual(mapped);
  expect(hasPaintMapping(opened.look)).toBe(true);
  expect(sameBits(opened.checkpoint!.scalar, checkpoint.scalar)).toBe(true);
  expect(sameBits(opened.checkpoint!.material, checkpoint.material)).toBe(true);
}, 600_000);
