import { BufferGeometry, Euler, MathUtils, Quaternion, Vector2, Vector3 } from 'three/webgpu';
import type { JewelrySlot } from './jewelry';

/** Pendule amorti, en mètres/secondes, contraint dans l'enveloppe de contact. */
export const JEWELRY_PHYSICS_V2 = 'jewelry-pendulum-v2';
export const JEWELRY_PHYSICS_V3 = 'jewelry-pendulum-v3';
export const JEWELRY_PHYSICS_V4 = 'jewelry-pendulum-v4';
/** v5 : la pendante repose centre de masse sous l'attache, selon la gravité du monde ; le pendule v4 oscille autour de cet équilibre. */
export const JEWELRY_PHYSICS = 'jewelry-pendulum-v5';
export const JEWELRY_SWING_LIMIT = 0.044;
/** Chaîne à perle : les cheveux, souples, ne la tiennent pas en l'air ; chaque articulation retombe sous la gravité. */
export const JEWELRY_JOINT = {
  model: 'jewelry-joint-v1',
  chain: 0.07,
  pearl: 0.14,
  hang: 30,
  damping: 2.2,
  /** Part de l'amortissement commun : la perle, au bout, finit sa course après la chaîne. */
  chainLoss: 0.75,
  pearlLoss: 0.45,
} as const;
const STEP = 1 / 240,
  GRAVITY = 9.81,
  DAMPING_RATIO = 0.12;
/** Corridor angulaire autour du pivot ; axe unitaire dans le plan local x/z. */
export interface PendantSwing {
  axis: readonly [number, number];
  min: number;
  max: number;
}
export interface PendantForces {
  gravity: Vector3;
  pivot: Vector3;
  basis: Quaternion;
  damping?: number;
  swing?: PendantSwing;
}

/** Longueur équivalente d'un pendule physique : I / (m × distance du centre de masse).
 * Masse surfacique uniforme approchée ; aucune calibration de matériau revendiquée. */
export function pendulumLength(geometry: BufferGeometry) {
  const p = geometry.getAttribute('position'),
    index = geometry.index;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    cross = new Vector3(),
    centre = new Vector3();
  let moment = 0,
    gravityMoment = 0;
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    a.fromBufferAttribute(p, index ? index.getX(i) : i);
    b.fromBufferAttribute(p, index ? index.getX(i + 1) : i + 1);
    c.fromBufferAttribute(p, index ? index.getX(i + 2) : i + 2);
    centre
      .copy(a)
      .add(b)
      .add(c)
      .multiplyScalar(1 / 3);
    const area = cross.subVectors(b, a).cross(c.sub(a)).length() * 0.5;
    moment += area * centre.lengthSq();
    gravityMoment += area * Math.max(0, -centre.y);
  }
  return MathUtils.clamp(gravityMoment > 1e-12 ? moment / gravityMoment : 0.015, 0.004, 0.06);
}

export class PendantPendulum {
  private angle = new Vector2();
  private velocity: Vector2;
  private remainder = 0;
  private previousPivot: Vector3 | null = null;
  private previousVelocity = new Vector3();
  private inverse = new Quaternion();
  private previousBasis: Quaternion | null = null;
  private axis = new Vector3();
  private deltaVelocity = new Vector3();
  private pivotVelocity = new Vector3();
  private euler = new Euler();
  private swingAxis = new Vector3();
  private constrain(swing: PendantSwing) {
    const [x, z] = swing.axis;
    const along = this.angle.x * x + this.angle.y * z;
    const clamped = MathUtils.clamp(along, swing.min, swing.max);
    let velocity = this.velocity.x * x + this.velocity.y * z;
    if ((along <= swing.min && velocity < 0) || (along >= swing.max && velocity > 0)) velocity = 0;
    this.angle.set(x * clamped, z * clamped);
    this.velocity.set(x * velocity, z * velocity);
  }
  /** Débattement autour du repos ; réduit par le contact. */
  limit: number = JEWELRY_SWING_LIMIT;
  constructor(
    slot: JewelrySlot,
    readonly length: number,
    private readonly followsHinge = false,
  ) {
    // Petite impulsion de pose, puis retour au repos sans animation périodique imposée.
    this.velocity = followsHinge ? new Vector2() : new Vector2(0.14, slot.startsWith('left') ? 0.36 : -0.31);
  }
  /** Reconfigurer une butée en pause ne fait pas avancer le temps ni l'attache. */
  restrict(swing: PendantSwing, target: Quaternion) {
    const [x, z] = swing.axis,
      angle = MathUtils.clamp(this.angle.x * x + this.angle.y * z, swing.min, swing.max);
    target.setFromAxisAngle(this.swingAxis.set(x, 0, z), angle);
  }
  pose(target: Quaternion) {
    target.setFromEuler(this.euler.set(this.angle.x, 0, this.angle.y));
  }
  advance(delta: number, size: number, target: Quaternion, forces?: PendantForces) {
    if (!(delta > 0) || !Number.isFinite(delta)) return;
    const elapsed = Math.min(delta, 0.1),
      length = this.length * MathUtils.clamp(size, 0.6, 1.5);
    const gravity = forces?.gravity;
    if (forces) {
      this.inverse.copy(forces.basis).invert();
      if (this.followsHinge) {
        // Une rotation du dernier maillon change le repère local, pas instantanément la verticale de la perle.
        if (this.previousBasis) {
          const axis = this.axis
            .set(0, -1, 0)
            .applyEuler(this.euler.set(this.angle.x, 0, this.angle.y))
            .applyQuaternion(this.previousBasis)
            .applyQuaternion(this.inverse);
          this.angle
            .set(Math.atan2(-axis.z, -axis.y), Math.asin(MathUtils.clamp(axis.x, -1, 1)))
            .clampLength(0, this.limit);
        } else this.previousBasis = new Quaternion();
        this.previousBasis.copy(forces.basis);
      }
      if (this.previousPivot) {
        this.pivotVelocity.subVectors(forces.pivot, this.previousPivot).divideScalar(elapsed);
        this.deltaVelocity.copy(this.pivotVelocity).sub(this.previousVelocity).applyQuaternion(this.inverse);
        // Une édition morphologique peut téléporter l'attache : borner l'impulsion, jamais déplacer le perçage.
        this.velocity.x += MathUtils.clamp(this.deltaVelocity.z / length, -0.6, 0.6);
        this.velocity.y -= MathUtils.clamp(this.deltaVelocity.x / length, -0.6, 0.6);
        this.previousVelocity.copy(this.pivotVelocity);
      } else this.previousPivot = new Vector3();
      this.previousPivot.copy(forces.pivot);
    }
    const gx = gravity?.x ?? 0,
      gy = gravity?.y ?? -GRAVITY,
      gz = gravity?.z ?? 0;
    const damping = 2 * DAMPING_RATIO * Math.sqrt(GRAVITY / length) * MathUtils.clamp(forces?.damping ?? 1, 0.4, 6);
    if (forces?.swing) this.constrain(forces.swing);
    this.remainder += elapsed;
    while (this.remainder + 1e-12 >= STEP) {
      this.remainder -= STEP;
      this.velocity.x +=
        STEP * ((-gz * Math.cos(this.angle.x) + gy * Math.sin(this.angle.x)) / length - damping * this.velocity.x);
      this.velocity.y +=
        STEP * ((gx * Math.cos(this.angle.y) + gy * Math.sin(this.angle.y)) / length - damping * this.velocity.y);
      this.angle.addScaledVector(this.velocity, STEP);
      if (this.angle.length() > this.limit) {
        this.angle.setLength(this.limit);
        // Réaction inélastique de la butée ; supprimer seulement la vitesse vers l'obstacle.
        const outward = Math.max(0, this.velocity.dot(this.angle) / Math.max(1e-12, this.angle.lengthSq()));
        this.velocity.addScaledVector(this.angle, -outward);
      }
      if (forces?.swing) this.constrain(forces.swing);
    }
    if (forces?.swing) this.restrict(forces.swing, target);
    else this.pose(target);
  }
}

/** Centre de masse surfacique d'une pendante, dans son repère (attache à l'origine). */
export function pendantCentre(geometry: BufferGeometry) {
  const p = geometry.getAttribute('position'),
    index = geometry.index;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    cross = new Vector3(),
    centre = new Vector3();
  let total = 0;
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    a.fromBufferAttribute(p, index ? index.getX(i) : i);
    b.fromBufferAttribute(p, index ? index.getX(i + 1) : i + 1);
    c.fromBufferAttribute(p, index ? index.getX(i + 2) : i + 2);
    const area = cross.subVectors(b, a).cross(new Vector3().subVectors(c, a)).length() * 0.5;
    centre.addScaledVector(a.add(b).add(c), area / 3);
    total += area;
  }
  return total > 1e-14 ? centre.divideScalar(total) : new Vector3(0, -1, 0);
}
/**
 * Équilibre v5 : la plus petite rotation qui amène le centre de masse sous l'attache. `down` est la verticale du
 * monde exprimée dans le repère de la monture. Sans masse décentrée mesurable, la pendante garde son orientation.
 */
export function gravityRest(centre: Vector3, down: Vector3, target: Quaternion) {
  if (centre.lengthSq() < 1e-14 || down.lengthSq() < 1e-14) return target.identity();
  return target.setFromUnitVectors(centre.clone().normalize(), down.clone().normalize());
}
