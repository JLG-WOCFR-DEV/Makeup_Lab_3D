import * as THREE from 'three/webgpu';
import { Fn, If, max, min, mix, uniform, uv, vec2, vec4 } from 'three/tsl';
import { HairTemporalNode, HAIR_TEMPORAL } from './hair-temporal';

/** Reprojection des cheveux uniquement, sans déplacement artificiel de caméra. */
export const HAIR_CAMERA_TEMPORAL = { model: 'hair-shading-v7', depthAbsolute: .12, depthRelative: .015, maxPixels: 32, maxGap: .25 } as const;

export class HairCameraState {
  moving = false;
  readonly inverseProjection = new THREE.Matrix4();
  readonly previousProjection = new THREE.Matrix4();
  readonly toPreviousView = new THREE.Matrix4();
  private previous: { key: string; seconds: number; now: number; world: THREE.Matrix4; projection: THREE.Matrix4; transform: number[] } | null = null;
  reset() { this.previous = null; this.moving = false; }
  step(key: string, seconds: number, camera: THREE.Camera, transform: THREE.Matrix4 | undefined, now: number) {
    camera.updateMatrixWorld();
    const p = this.previous, world = camera.matrixWorld, projection = camera.projectionMatrix;
    const moved = !!p && (!world.equals(p.world) || !projection.equals(p.projection));
    this.moving = moved;
    const delta = p ? seconds - p.seconds : 0, elapsed = p ? now - p.now : 0;
    const shape = transform?.elements ?? [];
    this.inverseProjection.copy(projection).invert();
    this.previousProjection.copy(p?.projection ?? projection);
    this.toPreviousView.copy(p?.world ?? world).invert().multiply(world);
    // Coupure de vue : pas d'histoire après un saut, une reprise ou une nouvelle géométrie.
    const turn = p ? new THREE.Quaternion().setFromRotationMatrix(world).angleTo(new THREE.Quaternion().setFromRotationMatrix(p.world)) : 0;
    const zoom = p ? projection.elements[5]! / p.projection.elements[5]! : 1;
    const translation = p ? new THREE.Vector3().setFromMatrixPosition(world).distanceTo(new THREE.Vector3().setFromMatrixPosition(p.world)) : 0;
    const valid = p && p.key === key && delta >= 0 && delta <= HAIR_TEMPORAL.maxStep
      && elapsed >= 0 && elapsed <= HAIR_CAMERA_TEMPORAL.maxGap && (delta > 0 || moved)
      && shape.length === p.transform.length && shape.every((v, i) => v === p.transform[i])
      && turn < Math.PI / 12 && zoom > .75 && zoom < 1.33 && translation < 8;
    this.previous = { key, seconds, now, world: world.clone(), projection: projection.clone(), transform: [...shape] };
    return valid ? HAIR_TEMPORAL.history ** (Math.max(1 / 120, delta || elapsed) * 60) : 0;
  }
}

/** R du MRT = couverture MSAA ; G = profondeur vue pondérée par cette couverture.
 * Diviser G par R conserve la profondeur des fibres qui ne couvrent qu'un échantillon.
 * L'alpha de l'histoire porte la profondeur (0 hors cheveux), pour rejeter les désocclusions. */
export class HairCameraTemporalNode extends HairTemporalNode {
  static get type() { return 'HairCameraTemporalNode'; }
  readonly cameraMoving = uniform(false);
  readonly inverseProjection = uniform(new THREE.Matrix4());
  readonly previousProjection = uniform(new THREE.Matrix4());
  readonly toPreviousView = uniform(new THREE.Matrix4());
  protected override resolve() {
    return Fn(() => {
      const at = uv(), data = this.mask.sample(at).rg.toVar();
      const depth = data.g.div(data.r.max(.0001)).toVar();
      const current = this.beauty.sample(at).rgb.toVar(), resolved = current.toVar();
      // Éviter reprojection et lectures de voisinage hors cheveux ou après invalidation.
      If(data.r.greaterThan(0).and(this.weight.greaterThan(0)), () => {
        // Les UV de texture montent vers le bas, les coordonnées NDC vers le haut.
        const ray = this.inverseProjection.mul(vec4(at.mul(vec2(2, -2)).add(vec2(-1, 1)), 1, 1));
        const view = ray.xyz.mul(depth.negate().div(ray.z)).toVar();
        const previousView = this.toPreviousView.mul(vec4(view, 1)).toVar();
        const clip = this.previousProjection.mul(previousView).toVar();
        const projectedUV = clip.xy.div(clip.w.max(.0001)).mul(vec2(.5, -.5)).add(.5);
        const historyUV = this.cameraMoving.select(projectedUV, at).toVar();
        const previous = this.old.sample(historyUV).rgb.toVar();
        const previousDepth = this.old.sample(historyUV.div(this.inverseSize).floor().add(.5).mul(this.inverseSize)).a;
        const expectedDepth = previousView.z.negate();
        const valid = data.r.greaterThan(0).and(previousDepth.greaterThan(0))
          .and(historyUV.greaterThanEqual(0).all()).and(historyUV.lessThanEqual(1).all())
          .and(clip.w.greaterThan(0))
          // À caméra fixe, conserver v6 : les flexions locales changent la profondeur
          // des couches sans invalider leur couleur déjà bornée au voisinage courant.
          .and(this.cameraMoving.not().or(previousDepth.sub(expectedDepth).abs().lessThan(max(HAIR_CAMERA_TEMPORAL.depthAbsolute, expectedDepth.mul(HAIR_CAMERA_TEMPORAL.depthRelative)))));
        const lo = current.toVar(), hi = current.toVar();
        for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const neighbour = this.beauty.sample(at.add(vec2(x!, y!).mul(this.inverseSize))).rgb;
          lo.assign(min(lo, neighbour)); hi.assign(max(hi, neighbour));
        }
        const pixels = historyUV.sub(at).div(this.inverseSize).length();
        const motion = pixels.div(HAIR_CAMERA_TEMPORAL.maxPixels).clamp().oneMinus();
        resolved.assign(mix(current, previous.clamp(lo, hi), valid.select(this.weight.mul(motion), 0)));
      });
      return vec4(resolved, data.r.greaterThan(0).select(depth, 0));
    })();
  }
}
