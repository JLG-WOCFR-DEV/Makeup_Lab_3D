import { losslessBytes } from './lossless-assets';
import { reserveMorphBounds } from './morph-bounds';
import * as THREE from 'three/webgpu';
import { FACE_CHANNELS, FACE_MOTION, FACE_MOTION_CHANNELS, type FaceChannel } from './face-motion';
import { loadOpenSmile, type OpenSmile } from './open-smile';
import type { EyelashBinding } from './eyelash-fibres';

export type FaceMotionSurface = 'skin' | 'teeth' | 'eyeLeft' | 'eyeRight' | 'eyeShell' | 'tearLine' | 'eyelashes';
export interface ChannelEntry {
  channel: FaceChannel;
  count: number;
  indices: number;
  deltas: number;
  positionScale: number;
  normalScale: number;
  /** Octets du canal, quand il ne vient pas de `face-motion-v1`. */
  buffer?: ArrayBuffer;
}
export interface SurfaceEntry {
  id: FaceMotionSurface;
  vertices: number;
  channels: ChannelEntry[];
}
interface FaceMotionMeta {
  model: string;
  geometrySha256: string;
  file: string;
  sha256: string;
  bytes: number;
  channels: string[];
  surfaces: SurfaceEntry[];
  lidUV: { count: number; indices: number; coordinates: number; set: string };
}
interface Target {
  mesh: THREE.Mesh;
  slots: Int8Array;
  deltas: Float32Array[];
  reach: Float32Array;
  picked: { delta: Float32Array; weight: number }[];
}
/** Canaux qui déplacent la peau sous les sourcils. Le clignement en est exclu : il ne bouge pas l'arcade,
 * et une carte voisine du pli s'accrocherait à la paupière. */
const FOLLOWER_CHANNELS: readonly FaceChannel[] = ['browRaise', 'softSquint'];
const FOLLOW_REACH = 0.018;
/** Déplacement négligeable sous un pinceau : 0,3 mm, unité du GLB. */
const PICK_FLOOR = 0.03;

async function verified(url: string, entry: { sha256: string; bytes: number }) {
  const packed = await losslessBytes(url, entry);
  if (packed) return packed;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Animation du visage indisponible (${response.status}).`);
  const bytes = await response.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(n => n.toString(16).padStart(2, '0'))
    .join('');
  if (bytes.byteLength !== entry.bytes || hash !== entry.sha256) throw new Error('Animation du visage altérée.');
  return bytes;
}

/** L'animation est un plus : son absence laisse un visage statique et pleinement maquillable. */
export async function loadFaceMotion(directory: string, geometrySha256: string) {
  const response = await fetch(directory + 'face-motion.json').catch(() => null);
  if (!response?.ok) return null;
  const meta = (await response.json().catch(() => null)) as FaceMotionMeta | null;
  if (!meta) return null;
  if (
    meta.model !== FACE_MOTION.model ||
    meta.geometrySha256 !== geometrySha256 ||
    !/^face-motion\.[a-f0-9]{12}\.bin$/.test(meta.file) ||
    JSON.stringify(meta.channels) !== JSON.stringify(FACE_MOTION_CHANNELS)
  )
    throw new Error('Animation du visage incompatible.');
  const [bytes, smile] = await Promise.all([
    verified(directory + meta.file, meta),
    loadOpenSmile(directory, geometrySha256),
  ]);
  return new FaceMotionRig(meta, bytes, smile);
}

/** Morphs relatifs du rig Epic : Three les applique sur GPU, dans les ombres et dans le raycast natif. */
export class FaceMotionRig {
  private targets: Target[] = [];
  private followers = new Map<THREE.Mesh, Target>();
  private skinDelta: { mesh: THREE.Mesh; fields: Map<FaceChannel, Float32Array> } | null = null;
  private lashCards = new Map<FaceChannel, Float32Array>();
  private weights = new Float32Array(FACE_CHANNELS.length);
  /** Sommet de bord de paupière et son vis-à-vis fermé, relevés sur le visage neutre. */
  private lids: {
    channel: number;
    upper: number;
    lower: number;
    travel: THREE.Vector3;
    neutral: number;
    gain: number;
  }[] = [];
  constructor(
    private meta: FaceMotionMeta,
    private buffer: ArrayBuffer,
    private smile: OpenSmile | null = null,
  ) {
    if (smile)
      this.meta = {
        ...meta,
        surfaces: meta.surfaces.map(surface => {
          const added = smile.surfaces.find(({ id, vertices }) => id === surface.id && vertices === surface.vertices);
          return added ? { ...surface, channels: [...surface.channels, ...added.channels] } : surface;
        }),
      };
    const lashes = this.meta.surfaces.find(surface => surface.id === 'eyelashes');
    for (const entry of lashes?.channels ?? [])
      this.lashCards.set(entry.channel, this.expand(entry, lashes!.vertices).position);
  }
  get bytes() {
    return this.buffer.byteLength + (this.smile?.bytes ?? 0);
  }
  /** Le visage a son sourire à dents visibles (open-smile-v2). */
  get openSmile() {
    return !!this.smile;
  }
  /** Empreinte du bake : le correctif du mapping de peinture dépend du prolongement de paupière qu'il porte. */
  get sha256() {
    return this.meta.sha256;
  }
  private surface(id: FaceMotionSurface) {
    return this.meta.surfaces.find(surface => surface.id === id);
  }
  private expand(entry: ChannelEntry, vertices: number) {
    const { buffer = this.buffer } = entry,
      ids = new Uint32Array(buffer, entry.indices, entry.count),
      values = new Int16Array(buffer, entry.deltas, entry.count * 6);
    const position = new Float32Array(vertices * 3),
      normal = new Float32Array(vertices * 3);
    const p = entry.positionScale / 32767,
      n = entry.normalScale / 32767;
    for (let i = 0; i < entry.count; i++) {
      const v = ids[i]! * 3,
        k = i * 6;
      position[v] = values[k]! * p;
      position[v + 1] = values[k + 1]! * p;
      position[v + 2] = values[k + 2]! * p;
      normal[v] = values[k + 3]! * n;
      normal[v + 1] = values[k + 4]! * n;
      normal[v + 2] = values[k + 5]! * n;
    }
    return { position, normal };
  }
  private install(mesh: THREE.Mesh, list: { channel: FaceChannel; position: Float32Array; normal?: Float32Array }[]) {
    const geometry = mesh.geometry;
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = list.map(({ position }) => new THREE.BufferAttribute(position, 3));
    if (list.every(entry => entry.normal))
      geometry.morphAttributes.normal = list.map(({ normal }) => new THREE.BufferAttribute(normal!, 3));
    mesh.morphTargetInfluences = list.map(() => 0);
    mesh.userData.shadowMorphStep = 0.2;
    const deltas = list.map(({ position }) => position),
      picked: Target['picked'] = [];
    // Three additionne chaque morph de chaque sommet à chaque rayon, soit trois fois le coût du picking.
    // Seuls comptent ici les canaux qui déplacent réellement la surface sous le pinceau.
    mesh.getVertexPosition = function (index, target) {
      target.fromBufferAttribute(this.geometry.getAttribute('position'), index);
      for (const { delta, weight } of picked) {
        target.x += delta[index * 3]! * weight;
        target.y += delta[index * 3 + 1]! * weight;
        target.z += delta[index * 3 + 2]! * weight;
      }
      return target;
    };
    const slots = new Int8Array(FACE_CHANNELS.length).fill(-1);
    list.forEach(({ channel }, index) => {
      slots[FACE_CHANNELS.indexOf(channel)] = index;
    });
    geometry.computeBoundingSphere();
    return {
      mesh,
      slots,
      deltas,
      reach: Float32Array.from(deltas, delta => delta.reduce((max, value) => Math.max(max, Math.abs(value)), 0)),
      picked,
    };
  }
  bind(mesh: THREE.Mesh, id: FaceMotionSurface) {
    const surface = this.surface(id),
      count = mesh.geometry.getAttribute('position').count;
    if (!surface || surface.vertices !== count) throw new Error(`Animation du visage : surface ${id} incompatible.`);
    const list = surface.channels.map(entry => ({ channel: entry.channel, ...this.expand(entry, count) }));
    if (id === 'skin')
      this.skinDelta = { mesh, fields: new Map(list.map(({ channel, position }) => [channel, position])) };
    this.targets.push(this.install(mesh, list));
    if (id === 'skin') this.prepareLids(mesh);
  }
  private prepareLids(mesh: THREE.Mesh) {
    const positions = mesh.geometry.getAttribute('position'),
      fields = this.skinDelta!.fields;
    for (const [open, closed] of [
      ['blinkLeftOpen', 'blinkLeftClosed'],
      ['blinkRightOpen', 'blinkRightClosed'],
    ] as const) {
      const a = fields.get(open),
        b = fields.get(closed);
      if (!a || !b) continue;
      let upper = -1,
        reach = 0;
      const travel = new THREE.Vector3(),
        rest = new THREE.Vector3(),
        point = new THREE.Vector3();
      for (let i = 0; i < positions.count; i++) {
        const move = Math.hypot(a[i * 3]! + b[i * 3]!, a[i * 3 + 1]! + b[i * 3 + 1]!, a[i * 3 + 2]! + b[i * 3 + 2]!);
        if (move > reach) {
          reach = move;
          upper = i;
        }
      }
      if (upper < 0) continue;
      travel.set(
        a[upper * 3]! + b[upper * 3]!,
        a[upper * 3 + 1]! + b[upper * 3 + 1]!,
        a[upper * 3 + 2]! + b[upper * 3 + 2]!,
      );
      const target = rest.fromBufferAttribute(positions, upper).clone().add(travel);
      let lower = -1,
        nearest = Infinity;
      for (let i = 0; i < positions.count; i++) {
        if (
          Math.hypot(a[i * 3]! + b[i * 3]!, a[i * 3 + 1]! + b[i * 3 + 1]!, a[i * 3 + 2]! + b[i * 3 + 2]!) >
          reach * 0.25
        )
          continue;
        const distance = point.fromBufferAttribute(positions, i).distanceToSquared(target);
        if (distance < nearest) {
          nearest = distance;
          lower = i;
        }
      }
      // Le vis-à-vis n'est qu'un sommet voisin : seul le rapport à son écart neutre a un sens.
      if (lower >= 0)
        this.lids.push({
          channel: FACE_CHANNELS.indexOf(closed),
          upper,
          lower,
          travel,
          neutral: point.fromBufferAttribute(positions, lower).sub(rest).dot(travel) / travel.lengthSq(),
          gain: 1,
        });
    }
  }
  /** La morphologie change l'ouverture de l'œil : la fin de course suit, cils compris, sans recuire les morphs. */
  fitLids() {
    const mesh = this.skinDelta?.mesh;
    if (!mesh) return;
    const positions = mesh.geometry.getAttribute('position'),
      upper = new THREE.Vector3(),
      lower = new THREE.Vector3(),
      open = FACE_MOTION.blink.openStage;
    for (const lid of this.lids) {
      upper.fromBufferAttribute(positions, lid.upper);
      lower.fromBufferAttribute(positions, lid.lower);
      const ratio = lower.sub(upper).dot(lid.travel) / lid.travel.lengthSq() / lid.neutral;
      lid.gain = Math.max(0, (ratio - open) / (1 - open));
    }
    this.apply();
  }
  /** UV1 prolongé sur les plis cachés de face : le fard reste continu sur la paupière fermée. */
  bindLidUV(mesh: THREE.Mesh) {
    const { count, indices, coordinates } = this.meta.lidUV,
      geometry = mesh.geometry,
      uv = geometry.getAttribute('uv1');
    const ids = new Uint32Array(this.buffer, indices, count),
      values = new Float32Array(this.buffer, coordinates, count * 2);
    // u, v, validité et paupière mobile dans un seul attribut : la peau occupe déjà les huit tampons de sommets de WebGPU.
    const merged = new Float32Array(uv.count * 4);
    const fields = (['blinkLeftOpen', 'blinkLeftClosed', 'blinkRightOpen', 'blinkRightClosed'] as const).map(channel =>
      this.skinDelta?.fields.get(channel),
    );
    const { from, to } = FACE_MOTION.lidLift;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      let reach = 0;
      for (const field of fields)
        if (field) reach = Math.max(reach, Math.hypot(field[i * 3]!, field[i * 3 + 1]!, field[i * 3 + 2]!));
      merged[i * 4] = u;
      merged[i * 4 + 1] = v;
      merged[i * 4 + 2] = u >= 0 && u <= 1 && v >= 0 && v <= 1 ? 1 : 0;
      merged[i * 4 + 3] = THREE.MathUtils.smoothstep(reach, from, to);
    }
    for (let i = 0; i < count; i++) {
      merged[ids[i]! * 4] = values[i * 2]!;
      merged[ids[i]! * 4 + 1] = values[i * 2 + 1]!;
      merged[ids[i]! * 4 + 2] = 1;
    }
    geometry.setAttribute('lidUV', new THREE.BufferAttribute(merged, 4));
  }
  /** Brins fins : chaque section suit les quatre sommets de carte qui l'ont engendrée. */
  bindEyelashes(mesh: THREE.Mesh) {
    const binding = mesh.geometry.userData.eyelashBinding as EyelashBinding | undefined;
    if (!binding) return;
    const count = mesh.geometry.getAttribute('position').count,
      { rows, weights, roots, scales, sides } = binding;
    const list = [...this.lashCards].map(([channel, cards]) => {
      const position = new Float32Array(count * 3);
      const ringCount = rows.length / 4;
      for (let ring = 0; ring < ringCount; ring++) {
        const [fx, fy, scale] = [weights[ring * 2]!, weights[ring * 2 + 1]!, scales[ring]!];
        for (let axis = 0; axis < 3; axis++) {
          const at = (id: number) => cards[rows[ring * 4 + id]! * 3 + axis]!;
          const near = at(0) + (at(1) - at(0)) * fx,
            far = at(2) + (at(3) - at(2)) * fx,
            delta = near + (far - near) * fy;
          const root =
            cards[roots[ring * 2]! * 3 + axis]! +
            (cards[roots[ring * 2 + 1]! * 3 + axis]! - cards[roots[ring * 2]! * 3 + axis]!) * fx;
          for (let spoke = 0; spoke < sides; spoke++)
            position[(ring * sides + spoke) * 3 + axis] = root + (delta - root) * scale;
        }
      }
      return { channel, position };
    });
    const known = this.targets.find(target => target.mesh === mesh),
      target = this.install(mesh, list);
    if (known) Object.assign(known, target);
    else this.targets.push(target);
    this.apply();
  }
  /** Sourcils Epic : pas de poids de peau dans le rig, ils suivent le sommet de peau le plus proche. */
  bindFollowers(meshes: readonly THREE.Mesh[]) {
    const skin = this.skinDelta;
    if (!skin) return;
    const positions = skin.mesh.geometry.getAttribute('position'),
      moving: number[] = [];
    const reach = new Float32Array(positions.count);
    const followed = FOLLOWER_CHANNELS.flatMap(channel => {
      const field = skin.fields.get(channel);
      return field ? [[channel, field] as const] : [];
    });
    for (const [, field] of followed)
      for (let i = 0; i < positions.count; i++)
        reach[i] = Math.max(
          reach[i]!,
          Math.abs(field[i * 3]!),
          Math.abs(field[i * 3 + 1]!),
          Math.abs(field[i * 3 + 2]!),
        );
    const world = new THREE.Vector3();
    const samples: { id: number; x: number; y: number; z: number }[] = [];
    for (let i = 0; i < positions.count; i++)
      if (reach[i]! > 1e-3) {
        world.fromBufferAttribute(positions, i).applyMatrix4(skin.mesh.matrixWorld);
        samples.push({ id: i, x: world.x, y: world.y, z: world.z });
        moving.push(i);
      }
    const limit = FOLLOW_REACH * new THREE.Vector3().setFromMatrixScale(skin.mesh.parent!.matrixWorld).x;
    const cell = limit,
      grid = new Map<number, typeof samples>();
    // Case en un seul nombre exact (17 bits par axe) : une clé de texte par case coûtait l'essentiel du calcul.
    const key = (x: number, y: number, z: number) => ((x + 65536) * 131072 + (y + 65536)) * 131072 + (z + 65536),
      at = (value: number) => Math.floor(value / cell);
    for (const s of samples) {
      const k = key(at(s.x), at(s.y), at(s.z)),
        list = grid.get(k);
      if (list) list.push(s);
      else grid.set(k, [s]);
    }
    for (const mesh of meshes) {
      const geometry = mesh.geometry,
        count = geometry.getAttribute('position').count,
        source = geometry.getAttribute('position');
      const toLocal = new THREE.Matrix3().setFromMatrix4(
        new THREE.Matrix4().copy(mesh.matrixWorld).invert().multiply(skin.mesh.matrixWorld),
      );
      const nearest = new Int32Array(count).fill(-1);
      for (let i = 0; i < count; i++) {
        world.fromBufferAttribute(source, i).applyMatrix4(mesh.matrixWorld);
        let best = limit,
          // Un peu large : seule la distance exacte tranche, les points plus loin sont écartés sans la calculer.
          square = best * best * (1 + 1e-9);
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dz = -1; dz <= 1; dz++) {
              const near = grid.get(key(at(world.x + dx * cell), at(world.y + dy * cell), at(world.z + dz * cell)));
              if (!near) continue;
              for (const s of near) {
                const x = s.x - world.x,
                  y = s.y - world.y,
                  z = s.z - world.z;
                if (x * x + y * y + z * z > square) continue;
                const d = Math.hypot(x, y, z);
                if (d < best) {
                  best = d;
                  square = best * best * (1 + 1e-9);
                  nearest[i] = s.id;
                }
              }
            }
      }
      const delta = new THREE.Vector3();
      const list = followed.map(([channel, field]) => {
        const position = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          const id = nearest[i]!;
          if (id < 0) continue;
          delta
            .fromArray(field, id * 3)
            .applyMatrix3(toLocal)
            .toArray(position, i * 3);
        }
        return { channel, position };
      });
      this.followers.set(mesh, this.install(mesh, list));
    }
    this.apply();
  }
  release(meshes: readonly THREE.Mesh[]) {
    for (const mesh of meshes) this.followers.delete(mesh);
  }
  private write(target: Target) {
    const influences = target.mesh.morphTargetInfluences!;
    for (let i = 0; i < this.weights.length; i++) {
      const slot = target.slots[i]!;
      if (slot >= 0) influences[slot] = this.weights[i]!;
    }
    for (const lid of this.lids) {
      const slot = target.slots[lid.channel]!;
      if (slot >= 0) influences[slot] = this.weights[lid.channel]! * lid.gain;
    }
    reserveMorphBounds(target.mesh.geometry, Math.max(1.5, ...influences.map(Math.abs)));
    target.picked.length = 0;
    influences.forEach((weight, slot) => {
      if (Math.abs(weight) * target.reach[slot]! > PICK_FLOOR)
        target.picked.push({ delta: target.deltas[slot]!, weight });
    });
  }
  matchesPose(weights: Float32Array) {
    return this.weights.every((weight, i) => weight === (weights[i] ?? 0));
  }
  apply(weights?: Float32Array) {
    if (weights) this.weights.fill(0).set(weights);
    for (const target of this.targets) this.write(target);
    for (const target of this.followers.values()) this.write(target);
  }
  get active() {
    return this.weights.some(weight => weight !== 0);
  }
}
