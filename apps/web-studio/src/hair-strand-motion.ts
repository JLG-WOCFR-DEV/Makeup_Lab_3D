/**
 * Lien entre hair-dynamics-v1 (guides simulés sur CPU) et les mèches affichées : une petite texture de déplacements lue
 * par le shader, et les corps (bijoux, sphère de test) qui écartent chaque mèche au passage. Chargé à la demande avec
 * les vraies mèches ; ni look, ni projet.
 */
import * as THREE from 'three/webgpu';
import { If, Loop, attribute, float, int, max, mix, texture, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { HAIR_DYNAMICS, HairDynamics, type HairDrive, type HairRig, type HairRigInput } from './hair-dynamics';
import type { HairCameraImpulse, HairHeadMotion } from './hair-physics';

/** Écart des mèches autour d'un corps, en ellipsoïdes. */
export const HAIR_BODIES = {
  model: 'hair-bodies-v1',
  /** Six pièces d'oreille, plus la sphère de test. */
  count: 8,
  /** Jeu autour du corps et demi-axe minimal, en mètres. */
  gap: 0.0011,
  least: 0.0022,
  /** Portée de l'écart, en rayons du corps. */
  reach: 2.4,
  /** Vers l'extérieur du cou : une mèche prise au cœur du bijou, côté peau, passe devant plutôt que contre le cou. */
  outward: 1.5,
} as const;
const P = HAIR_DYNAMICS.nodes,
  ROWS = 256,
  VALUES = 4;

type Vec3 = THREE.Node<'vec3'>;
type Vec4 = THREE.Node<'vec4'>;
type Float = THREE.Node<'float'>;

/** Ce que lisent les shaders : guides (déplacement, puis pente par mètre) et corps. */
export class HairMotionBuffer {
  readonly data = new Uint16Array(P * ROWS * 2 * 4);
  readonly map = new THREE.DataTexture(this.data, P, ROWS * 2, THREE.RGBAFormat, THREE.HalfFloatType);
  readonly swing = uniform(0);
  readonly bodyCount = uniform(0, 'int');
  readonly bodies = Array.from({ length: HAIR_BODIES.count * VALUES }, () => new THREE.Vector4());
  private readonly centres = Array.from({ length: HAIR_BODIES.count }, () => new THREE.Vector3());
  private readonly bodyNode = uniformArray(this.bodies, 'vec4');
  constructor() {
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    this.map.colorSpace = THREE.NoColorSpace;
    this.map.needsUpdate = true;
  }
  /** Vraies mèches : guides et corps ; `position` et `tangent` sont des variables du shader. */
  displace(position: Vec3, tangent: Vec3, along: Float) {
    const guide = attribute('hairGuide', 'vec4') as unknown as Vec4;
    this.sway(position, tangent, along, guide);
    this.part(position, guide.w);
  }
  /** Cartes et leurs fibres : guides seuls, attache serrée dans un seul attribut (hair-card-motion.ts). */
  displaceCard(position: Vec3, toCard: THREE.Node<'mat3'>, slope: Vec3 | null = null) {
    const packed = attribute('hairGuide', 'vec4') as unknown as Vec4,
      pair = packed.x.mul(65535).add(0.5).floor(),
      second = pair.div(256).floor(),
      guide = vec4(pair.sub(second.mul(256)).div(255), second.div(255), packed.y, packed.z);
    this.sway(position, slope, packed.w, guide as unknown as Vec4, toCard);
  }
  /** Suit les deux guides, et corrige la direction de la fibre. */
  private sway(position: Vec3, tangent: Vec3 | null, along: Float, guide: Vec4, frame?: THREE.Node<'mat3'>) {
    const column = along
        .mul(P - 1)
        .add(0.5)
        .div(P),
      row = (index: Float, block: number) =>
        index
          .mul(255)
          .add(0.5 + block * ROWS)
          .div(ROWS * 2),
      read = (index: Float, block: number) => texture(this.map, vec2(column, row(index, block))).level(float(0)).xyz,
      at = (block: number) => mix(read(guide.y, block), read(guide.x, block), guide.z).mul(guide.w);
    If(this.swing.greaterThan(0), () => {
      position.addAssign(frame ? frame.mul(at(0)) : at(0));
      if (tangent) {
        const slope = at(1);
        tangent.addAssign(
          frame
            ? frame.mul(slope).div(
                frame
                  .mul(vec3(1, 0, 0))
                  .length()
                  .max(1e-6),
              )
            : slope,
        );
      }
    });
  }
  private part(position: Vec3, mobility: Float) {
    Loop({ start: int(0), end: this.bodyCount, type: 'int', condition: '<' }, ({ i }) => {
      const value = (k: number) => this.bodyNode.element(i.mul(VALUES).add(k)) as unknown as Vec4,
        q = vec3(...([0, 1, 2].map(k => value(k).xyz.dot(position).add(value(k).w)) as [Float, Float, Float])).toVar(),
        r = q.length().toVar();
      If(r.lessThan(HAIR_BODIES.reach), () => {
        // De la surface du corps au bord de l'effet, l'ordre des mèches est gardé : elles se serrent sans se croiser.
        const near = float(1).sub(r.div(HAIR_BODIES.reach)),
          goal = r.add(near.mul(near)),
          // Par la normale de l'ellipsoïde : une créole plate se contourne par son petit côté.
          lean = q.add(value(3).xyz.mul(max(float(1).sub(r), 0))),
          along = value(0).xyz.mul(lean.x).add(value(1).xyz.mul(lean.y)).add(value(2).xyz.mul(lean.z)).toVar(),
          e = vec3(...([0, 1, 2].map(k => value(k).xyz.dot(along)) as [Float, Float, Float])).toVar(),
          size = max(e.dot(e), 1e-12).toVar(),
          b = q.dot(e).div(size).toVar(),
          run = b
            .mul(b)
            .add(goal.mul(goal).sub(r.mul(r)).div(size))
            .max(0)
            .sqrt()
            .sub(b);
        position.addAssign(along.mul(run).mul(mobility));
      });
    });
  }
  /** Pose des corps, matrices « cube unité → repère des mèches » ; vrai si l'un d'eux a bougé. */
  setBodies(boxes: readonly THREE.Matrix4[]) {
    let moved = this.bodyCount.value !== boxes.length;
    this.bodyCount.value = Math.min(boxes.length, HAIR_BODIES.count);
    for (let b = 0; b < this.bodyCount.value; b++) {
      const box = boxes[b]!,
        e = INVERSE.copy(box).invert().elements,
        c = box.elements;
      // L'extérieur, vu du corps : direction ±x dans son repère, à la longueur du biais.
      const out = (Math.sign(c[12]!) * HAIR_BODIES.outward) / (Math.hypot(e[0]!, e[1]!, e[2]!) || 1),
        centre = this.centres[b]!;
      // Un dixième de millimètre suffit à demander une nouvelle ombre.
      if (centre.distanceToSquared(BOX.set(c[12]!, c[13]!, c[14]!)) > 1e-8) {
        moved = true;
        centre.copy(BOX);
      }
      const next = [
        [e[0], e[4], e[8], e[12]],
        [e[1], e[5], e[9], e[13]],
        [e[2], e[6], e[10], e[14]],
        [e[0]! * out, e[1]! * out, e[2]! * out, 0],
      ] as [number, number, number, number][];
      next.forEach((v, k) => this.bodies[b * VALUES + k]!.set(...v));
    }
    return moved;
  }
  /** Déplacements et pentes des guides, en demi-précision. */
  write({ shift, rig }: HairDynamics) {
    const { data } = this,
      { rest } = rig,
      half = THREE.DataUtils.toHalfFloat,
      slope = ROWS * P * 4;
    for (let g = 0; g < rig.guides; g++)
      for (let i = 0; i < P; i++) {
        const n = g * P + i,
          a = (i ? n - 1 : n) * 3,
          b = (i < P - 1 ? n + 1 : n) * 3,
          run = Math.hypot(rest[b]! - rest[a]!, rest[b + 1]! - rest[a + 1]!, rest[b + 2]! - rest[a + 2]!) || Infinity;
        for (let c = 0; c < 3; c++) {
          data[n * 4 + c] = half(shift[n * 3 + c]!);
          data[slope + n * 4 + c] = half(Math.max(-2, Math.min(2, (shift[b + c]! - shift[a + c]!) / run)));
        }
      }
    this.map.needsUpdate = true;
    this.swing.value = 1;
  }
  dispose() {
    this.map.dispose();
  }
}
const INVERSE = new THREE.Matrix4(),
  BOX = new THREE.Vector3(),
  SCALE = new THREE.Vector3(),
  TO_HAIR = new THREE.Matrix4();

/** Boîte d'un corps (géométrie locale) dans le repère des mèches, jeu compris. */
export function bodyBox(mesh: THREE.Mesh, toHair: THREE.Matrix4, out = new THREE.Matrix4()) {
  const box = (mesh.geometry.boundingBox ?? (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox))!;
  out.multiplyMatrices(toHair, mesh.matrixWorld);
  const scale = out.getMaxScaleOnAxis() || 1;
  box.getSize(SCALE).multiplyScalar(0.5);
  // Une sphère inscrite dans sa boîte la remplit ; un coin de boîte reste vide : √(4/3) entre les deux.
  for (const axis of ['x', 'y', 'z'] as const)
    SCALE[axis] = Math.max((SCALE[axis] * 1.15 * scale + HAIR_BODIES.gap) / scale, HAIR_BODIES.least / scale);
  box.getCenter(BOX);
  return out.multiply(LOCAL.compose(BOX, NO_TURN, SCALE));
}
const LOCAL = new THREE.Matrix4(),
  NO_TURN = new THREE.Quaternion();

/** Attributs copiés : la peau du visage ouvert dans le repère des mèches. */
export function skinInHair(skin: THREE.Mesh, root: THREE.Object3D) {
  root.updateWorldMatrix(true, false);
  skin.updateWorldMatrix(true, false);
  const m = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(skin.matrixWorld).elements,
    source = skin.geometry.getAttribute('position'),
    out = new Float32Array(source.count * 3);
  for (let i = 0; i < source.count; i++) {
    const x = source.getX(i),
      y = source.getY(i),
      z = source.getZ(i);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = m[c]! * x + m[4 + c]! * y + m[8 + c]! * z + m[12 + c]!;
  }
  return out;
}
function build(input: HairRigInput): { rig: Promise<HairRig>; cancel(): void } {
  const worker = new Worker(new URL('./hair-dynamics-worker.ts', import.meta.url), { type: 'module' });
  const rig = new Promise<HairRig>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<{ rig?: HairRig; error?: string }>) => {
      worker.terminate();
      if (event.data.rig) resolve(event.data.rig);
      else reject(new Error(event.data.error ?? 'Mouvement des cheveux impossible.'));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('Le calcul du mouvement des cheveux est indisponible.'));
    };
  });
  worker.postMessage(input, [input.points.buffer, input.starts.buffer, input.skin.buffer, input.index.buffer]);
  return { rig, cancel: () => worker.terminate() };
}

/** Ce qu'une coupe confie au mouvement : ses mèches et la réception des attaches. */
export interface HairMotionTarget {
  chains(): { points: Float32Array; starts: Uint32Array; count: number; lead?: Float32Array };
  bind(rig: HairRig): void;
}
/** Le visage qui porte la coupe. */
export interface HairWearer {
  readonly paintMesh: THREE.Mesh;
  /** T-shirt porté : les longueurs reposent sur le tissu. */
  readonly clothed: boolean;
  /** Bijoux que les mèches contournent. */
  readonly hairBodies: readonly THREE.Mesh[];
  readonly onHairMapsChange: (() => void) | null;
}
/** La coupe elle-même (AvatarHair). */
export interface HairMotionHost {
  readonly root: THREE.Object3D;
  readonly wearer: HairWearer | null;
  readonly strandsShown: boolean;
  /** Cartes affichées avec un matériau qui sait les déplacer. */
  readonly cardsMoving: boolean;
  readonly fitRevision: number;
  shadowRevision: number;
}
/** Un réglage en cours change la forme à chaque image : attendre qu'il se pose. */
const SETTLE_MS = 180;

/** Une coupe affichée en mouvement : prépare ses guides, les avance, écarte les mèches des corps, remet tout au repos. */
export class HairStrandMotion {
  dynamics: HairDynamics | null = null;
  readonly stats = { rigMs: 0, guides: 0, error: '' };
  /** Salon ouvert : les mèches affichées sont celles qu'on coiffe, ni écartées ni déplacées. */
  held = false;
  /** Sphère de test, en monde. */
  probe: { center: THREE.Vector3; radius: number } | null = null;
  /** Révision d'ajustement pour laquelle les guides sont faits, ou en cours. */
  private revision = -1;
  private job: { cancel(): void } | null = null;
  private lifts: { nodes: Int32Array; values: Float32Array; channels: number } | null = null;
  private skin: THREE.Mesh | null = null;
  private clothed = false;
  private still = true;
  private readonly boxes: THREE.Matrix4[] = [];
  constructor(
    readonly buffer: HairMotionBuffer,
    private readonly target: HairMotionTarget,
    private readonly host: HairMotionHost,
    /** Souplesse de la coupe : 1 pour une longueur libre, presque 0 pour un chignon. */
    private readonly loose = 1,
    /** Vrai pour les cartes : leurs contacts avec les bijoux et la sphère gardent leur propre calcul. */
    private readonly cards = false,
  ) {}
  private get shown() {
    return !this.held && (this.cards ? this.host.cardsMoving : this.host.strandsShown);
  }
  /** Refait les guides si la coupe, le visage ou le vêtement ont changé. */
  private prepare() {
    const { wearer, fitRevision: revision } = this.host;
    if (!wearer || (this.revision === revision && this.skin === wearer.paintMesh && this.clothed === wearer.clothed))
      return;
    this.drop();
    this.revision = revision;
    this.skin = wearer.paintMesh;
    this.clothed = wearer.clothed;
    const timer = setTimeout(() => this.start(wearer), SETTLE_MS);
    this.job = { cancel: () => clearTimeout(timer) };
  }
  private start(wearer: HairWearer) {
    const { root } = this.host,
      skin = wearer.paintMesh,
      started = performance.now(),
      positions = skinInHair(skin, root),
      linear = new THREE.Matrix3().setFromMatrix4(
        new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(skin.matrixWorld),
      );
    const job = build({
      ...this.target.chains(),
      skin: positions,
      index: Uint32Array.from(skin.geometry.index!.array),
      cloth: this.clothed,
    });
    this.job = job;
    job.rig.then(
      rig => {
        if (this.job !== job) return;
        this.job = null;
        this.target.bind(rig);
        this.dynamics = new HairDynamics(rig);
        this.dynamics.soften(this.loose);
        this.lifts = liftsOf(rig, skin, linear);
        this.stats.rigMs = performance.now() - started;
        this.stats.guides = rig.guides;
        this.host.shadowRevision++;
        wearer.onHairMapsChange?.();
      },
      (error: Error) => {
        if (this.job !== job) return;
        this.job = null;
        // Sans guides, la coupe reste simplement immobile.
        this.stats.error = error.message;
      },
    );
  }
  /** Avance d'une image ; faux quand tout est revenu au repos. */
  step(
    seconds: number,
    head: HairHeadMotion | null | undefined,
    camera: HairCameraImpulse | null | undefined,
    breeze: number,
  ) {
    if (!this.shown) return false;
    this.prepare();
    this.follow();
    const { dynamics } = this;
    if (!dynamics) return false;
    const pitch = head?.pitch ?? 0,
      roll = head?.roll ?? 0,
      { orbit } = HAIR_DYNAMICS;
    DRIVE.spin = [
      (head?.angularVelocityX ?? 0) + orbit * clamp(camera?.pitchVelocity ?? 0, 4),
      (head?.angularVelocityY ?? 0) + orbit * clamp(camera?.yawVelocity ?? 0, 4),
      head?.angularVelocityZ ?? 0,
    ];
    DRIVE.down = [-Math.sin(roll), -Math.cos(pitch) * Math.cos(roll), Math.sin(pitch)];
    DRIVE.breeze = breeze;
    this.liftSkin(dynamics);
    dynamics.step(seconds, DRIVE);
    // Sans brise, le mouvement s'éteint puis s'arrête exactement.
    if (
      !breeze &&
      !dynamics.ball &&
      dynamics.stats.maximum < 2e-5 &&
      DRIVE.spin.every(value => Math.abs(value) < 1e-3)
    ) {
      this.reset();
      return false;
    }
    this.buffer.write(dynamics);
    this.host.shadowRevision++;
    this.still = false;
    return true;
  }
  /** Bijoux et sphère de test : leur place dans la chevelure, à chaque image où ils peuvent bouger. */
  follow() {
    const { host, boxes, probe } = this,
      show = this.shown && !this.cards,
      meshes = show ? (host.wearer?.hairBodies ?? []) : [];
    boxes.length = 0;
    if (meshes.length || (show && probe)) {
      host.root.updateWorldMatrix(true, false);
      TO_HAIR.copy(host.root.matrixWorld).invert();
      for (const mesh of meshes) if (boxes.length < HAIR_BODIES.count - 1) boxes.push(bodyBox(mesh, TO_HAIR));
      this.prepare();
    }
    let ball: HairDynamics['ball'] = null;
    if (show && probe) {
      const centre = probe.center.clone().applyMatrix4(TO_HAIR),
        radius = probe.radius * TO_HAIR.getMaxScaleOnAxis();
      ball = [centre.x, centre.y, centre.z, radius];
      boxes.push(new THREE.Matrix4().compose(centre, NO_TURN, SCALE.setScalar(radius)));
    }
    if (this.dynamics) this.dynamics.ball = ball;
    const moved = this.buffer.setBodies(boxes);
    if (moved) host.shadowRevision++;
    return moved;
  }
  hold(on: boolean) {
    this.held = on;
    this.reset();
    this.follow();
  }
  /** Joues et mâchoire : la peau animée soulève les mèches qui s'y appuient. */
  private liftSkin({ lift }: HairDynamics) {
    const weights = this.skin?.morphTargetInfluences;
    if (!this.lifts || !weights) return;
    const { nodes, values, channels } = this.lifts;
    for (let i = 0; i < nodes.length; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) if (weights[c]) sum += weights[c]! * values[i * channels + c]!;
      lift[nodes[i]!] = Math.max(0, sum);
    }
  }
  /** Repos exact ; vrai si l'image change. */
  reset() {
    const moved = !this.still;
    this.dynamics?.reset();
    this.buffer.swing.value = 0;
    this.still = true;
    if (moved) this.host.shadowRevision++;
    return moved;
  }
  /** Les mèches ont été refaites : leurs guides ne valent plus rien. */
  drop() {
    this.job?.cancel();
    this.job = this.dynamics = this.lifts = null;
    this.revision = -1;
    this.reset();
  }
  dispose() {
    this.drop();
  }
}
const DRIVE: { -readonly [K in keyof HairDrive]: HairDrive[K] } = {
  spin: [0, 0, 0],
  down: [0, -1, 0],
  pivot: [0, 1.54, 0.005],
  breeze: 0,
};
const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value || 0));

/** Part de chaque expression du visage qui soulève la peau sous un nœud en appui, en mètres. */
function liftsOf(rig: HairRig, skin: THREE.Mesh, linear: THREE.Matrix3) {
  const morphs = skin.geometry.morphAttributes.position ?? [],
    nodes = Int32Array.from(rig.skinVertex.keys()).filter(n => rig.skinVertex[n]! >= 0);
  if (!morphs.length || !nodes.length || !skin.geometry.morphTargetsRelative) return null;
  const values = new Float32Array(nodes.length * morphs.length),
    d = new THREE.Vector3();
  nodes.forEach((n, i) =>
    morphs.forEach((morph, c) => {
      d.fromBufferAttribute(morph, rig.skinVertex[n]!).applyMatrix3(linear);
      values[i * morphs.length + c] =
        d.x * rig.outward[n * 3]! + d.y * rig.outward[n * 3 + 1]! + d.z * rig.outward[n * 3 + 2]!;
    }),
  );
  return { nodes, values, channels: morphs.length };
}
