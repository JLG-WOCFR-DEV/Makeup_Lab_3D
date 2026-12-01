import * as THREE from 'three/webgpu';
import { Fn, If, max, min, mix, uniform, uv, vec2, vec4 } from 'three/tsl';
import { HairTemporalNode, HAIR_TEMPORAL } from './hair-temporal';

/** Reprojection des cheveux uniquement, sans déplacement artificiel de caméra. */
export const HAIR_CAMERA_TEMPORAL = {
  model: 'hair-shading-v7',
  depthAbsolute: 0.12,
  depthRelative: 0.015,
  maxPixels: 32,
  maxGap: 0.25,
  /** Mouvement rigide de la tête entre deux images : au-delà, ou si la forme change, l'histoire repart. */
  maxTurn: 0.06,
  maxShift: 1,
} as const;

/** Déplacement rigide des cheveux depuis l'image précédente, ou null si la forme a changé (échelle, saut). */
export function hairRigidMotion(previous: readonly number[], current: THREE.Matrix4, target: THREE.Matrix4) {
  if (previous.length !== 16) return null;
  target.fromArray(previous).multiply(current.clone().invert());
  const e = target.elements;
  for (let i = 0; i < 3; i++)
    for (let j = i; j < 3; j++) {
      const dot = e[i * 4]! * e[j * 4]! + e[i * 4 + 1]! * e[j * 4 + 1]! + e[i * 4 + 2]! * e[j * 4 + 2]!;
      if (Math.abs(dot - (i === j ? 1 : 0)) > 1e-6) return null;
    }
  if (Math.acos(Math.min(1, (e[0]! + e[5]! + e[10]! - 1) / 2)) > HAIR_CAMERA_TEMPORAL.maxTurn) return null;
  return Math.hypot(e[12]!, e[13]!, e[14]!) <= HAIR_CAMERA_TEMPORAL.maxShift ? target : null;
}

export class HairCameraState {
  private motion = new THREE.Matrix4();
  moving = false;
  readonly inverseProjection = new THREE.Matrix4();
  readonly previousProjection = new THREE.Matrix4();
  readonly toPreviousView = new THREE.Matrix4();
  private previous: {
    key: string;
    seconds: number;
    now: number;
    world: THREE.Matrix4;
    projection: THREE.Matrix4;
    transform: number[];
  } | null = null;
  reset() {
    this.previous = null;
    this.moving = false;
  }
  step(key: string, seconds: number, camera: THREE.Camera, transform: THREE.Matrix4 | undefined, now: number) {
    camera.updateMatrixWorld();
    const p = this.previous,
      world = camera.matrixWorld,
      projection = camera.projectionMatrix;
    const shape = transform?.elements ?? [];
    // La tête qui tourne déplace les cheveux comme une caméra : reprojeter depuis leur pose précédente.
    const shifted = !!p && (shape.length !== p.transform.length || shape.some((v, i) => v !== p.transform[i]));
    const rigid = !shifted
      ? this.motion.identity()
      : transform
        ? hairRigidMotion(p!.transform, transform, this.motion)
        : null;
    const moved = !!p && (shifted || !world.equals(p.world) || !projection.equals(p.projection));
    this.moving = moved;
    const delta = p ? seconds - p.seconds : 0,
      elapsed = p ? now - p.now : 0;
    this.inverseProjection.copy(projection).invert();
    this.previousProjection.copy(p?.projection ?? projection);
    this.toPreviousView
      .copy(p?.world ?? world)
      .invert()
      .multiply(rigid ?? this.motion.identity())
      .multiply(world);
    // Coupure de vue : pas d'histoire après un saut, une reprise ou une nouvelle géométrie.
    const turn = p
      ? new THREE.Quaternion()
          .setFromRotationMatrix(world)
          .angleTo(new THREE.Quaternion().setFromRotationMatrix(p.world))
      : 0;
    const zoom = p ? projection.elements[5]! / p.projection.elements[5]! : 1;
    const translation = p
      ? new THREE.Vector3().setFromMatrixPosition(world).distanceTo(new THREE.Vector3().setFromMatrixPosition(p.world))
      : 0;
    const valid =
      p &&
      p.key === key &&
      delta >= 0 &&
      delta <= HAIR_TEMPORAL.maxStep &&
      elapsed >= 0 &&
      elapsed <= HAIR_CAMERA_TEMPORAL.maxGap &&
      (delta > 0 || moved) &&
      rigid !== null &&
      turn < Math.PI / 12 &&
      zoom > 0.75 &&
      zoom < 1.33 &&
      translation < 8;
    this.previous = { key, seconds, now, world: world.clone(), projection: projection.clone(), transform: [...shape] };
    return valid ? HAIR_TEMPORAL.history ** (Math.max(1 / 120, delta || elapsed) * 60) : 0;
  }
}

/** R du MRT = couverture MSAA ; G = profondeur vue pondérée par cette couverture.
 * Diviser G par R conserve la profondeur des fibres qui ne couvrent qu'un échantillon.
 * L'alpha de l'histoire porte la profondeur (0 hors cheveux), pour rejeter les désocclusions. */
export class HairCameraTemporalNode extends HairTemporalNode {
  static get type() {
    return 'HairCameraTemporalNode';
  }
  readonly cameraMoving = uniform(false);
  readonly inverseProjection = uniform(new THREE.Matrix4());
  readonly previousProjection = uniform(new THREE.Matrix4());
  readonly toPreviousView = uniform(new THREE.Matrix4());
  protected override resolve() {
    return Fn(() => {
      const at = uv(),
        data = this.mask.sample(at).rg.toVar();
      const depth = data.g.div(data.r.max(0.0001)).toVar();
      const current = this.beauty.sample(at).rgb.toVar(),
        resolved = current.toVar();
      // Éviter reprojection et lectures de voisinage hors cheveux ou après invalidation.
      If(data.r.greaterThan(0).and(this.weight.greaterThan(0)), () => {
        // Les UV de texture montent vers le bas, les coordonnées NDC vers le haut.
        const ray = this.inverseProjection.mul(vec4(at.mul(vec2(2, -2)).add(vec2(-1, 1)), 1, 1));
        const view = ray.xyz.mul(depth.negate().div(ray.z)).toVar();
        const previousView = this.toPreviousView.mul(vec4(view, 1)).toVar();
        const clip = this.previousProjection.mul(previousView).toVar();
        const projectedUV = clip.xy.div(clip.w.max(0.0001)).mul(vec2(0.5, -0.5)).add(0.5);
        const historyUV = this.cameraMoving.select(projectedUV, at).toVar();
        const previous = this.old.sample(historyUV).rgb.toVar();
        const previousDepth = this.old.sample(historyUV.div(this.inverseSize).floor().add(0.5).mul(this.inverseSize)).a;
        const expectedDepth = previousView.z.negate();
        const valid = data.r
          .greaterThan(0)
          .and(previousDepth.greaterThan(0))
          .and(historyUV.greaterThanEqual(0).all())
          .and(historyUV.lessThanEqual(1).all())
          .and(clip.w.greaterThan(0))
          // À caméra fixe, conserver v6 : les flexions locales changent la profondeur
          // des couches sans invalider leur couleur déjà bornée au voisinage courant.
          .and(
            this.cameraMoving.not().or(
              previousDepth
                .sub(expectedDepth)
                .abs()
                .lessThan(
                  max(HAIR_CAMERA_TEMPORAL.depthAbsolute, expectedDepth.mul(HAIR_CAMERA_TEMPORAL.depthRelative)),
                ),
            ),
          );
        const lo = current.toVar(),
          hi = current.toVar();
        for (const [x, y] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const neighbour = this.beauty.sample(at.add(vec2(x!, y!).mul(this.inverseSize))).rgb;
          lo.assign(min(lo, neighbour));
          hi.assign(max(hi, neighbour));
        }
        const pixels = historyUV.sub(at).div(this.inverseSize).length();
        const motion = pixels.div(HAIR_CAMERA_TEMPORAL.maxPixels).clamp().oneMinus();
        resolved.assign(mix(current, previous.clamp(lo, hi), valid.select(this.weight.mul(motion), 0)));
      });
      return vec4(resolved, data.r.greaterThan(0).select(depth, 0));
    })();
  }
}
