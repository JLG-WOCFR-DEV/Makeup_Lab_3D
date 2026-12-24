import type { CardStyle, HairGroupId } from './avatar-hair';

/** Modèle inertiel des mèches guides, hors look et hors projet. */
export const HAIR_PHYSICS = {
  model: 'hair-physics-v1',
  step: 1 / 120,
  maxDt: 0.05,
  maxSubsteps: 6,
  maxWeight: 1,
  gravity: 9.81,
  restEpsilon: 1e-5,
  guideCount: 4,
} as const;

export interface HairHeadMotion {
  /** Vitesse angulaire de la tête en rad/s dans son repère (pitch X, yaw Y, roll Z). */
  angularVelocityX?: number;
  angularVelocityY?: number;
  angularVelocityZ?: number;
  /** Accélération angulaire de la tête en rad/s² (pitch X, yaw Y, roll Z). */
  angularAccelerationX?: number;
  angularAccelerationY?: number;
  angularAccelerationZ?: number;
  /** Accélération linéaire de la tête en m/s² (X, Y, Z). */
  linearAccelerationX?: number;
  linearAccelerationY?: number;
  linearAccelerationZ?: number;
  /** Inclinaison courante de la tête en radians (pitch X, roll Z) pour la gravité locale. */
  pitch?: number;
  roll?: number;
  /** Micro-impulsion expressive issue de FaceMotionRig (respiration, moue, sourire). */
  expressionImpulse?: number;
}

export interface HairCameraImpulse {
  /** Vitesse angulaire horizontale de l'orbite caméra (rad/s). */
  yawVelocity?: number;
  /** Vitesse angulaire verticale de l'orbite caméra (rad/s). */
  pitchVelocity?: number;
}

export interface HairCapsule {
  readonly id: 'head' | 'neck' | 'shoulderLeft' | 'shoulderRight';
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly radius: number;
}

export interface HairFamilyParams {
  readonly frequency: number;
  readonly damping: number;
  readonly inertiaGain: number;
  readonly gravityGain: number;
  readonly cameraGain: number;
  readonly breezeAmp: number;
  readonly maxReach: number;
  readonly weightScale: number;
  readonly tailGain: number;
  /** Mobilité relative des 4 guides [gauche, droite, front, arrière/queue]. */
  readonly mobility: readonly [number, number, number, number];
  /** Positions de repos des 4 pointes guides dans le repère avatar (mètres). */
  readonly tips: readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ];
}

/** Pivot cervical approximatif dans le repère de MakeupNeutral (mètres). */
const NECK_PIVOT = [0, 1.54, 0.005] as const;

/** Racines ancrées des 4 mèches guides (0 mm de déplacement). */
const GUIDE_ROOTS: readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
] = [
  [-0.088, 1.632, 0.015],
  [0.088, 1.632, 0.015],
  [0, 1.69, 0.082],
  [0, 1.615, -0.085],
];

const GUIDE_FREQ_SCALE = [1.0, 0.94, 1.07, 0.88] as const;
const GUIDE_PHASES = [0.0, 1.75, 0.95, 2.85] as const;

/** Enveloppes anatomiques tête / cou / épaules dans le repère natif de MakeupNeutral (mètres). */
export const HAIR_COLLISION_CAPSULES: readonly HairCapsule[] = [
  { id: 'head', ax: 0, ay: 1.652, az: 0.02, bx: 0, by: 1.562, bz: 0.032, radius: 0.076 },
  { id: 'neck', ax: 0, ay: 1.555, az: 0.008, bx: 0, by: 1.43, bz: 0, radius: 0.054 },
  { id: 'shoulderLeft', ax: -0.048, ay: 1.422, az: -0.002, bx: -0.185, by: 1.388, bz: -0.014, radius: 0.046 },
  { id: 'shoulderRight', ax: 0.048, ay: 1.422, az: -0.002, bx: 0.185, by: 1.388, bz: -0.014, radius: 0.046 },
];

export const HAIR_PHYSICS_FAMILIES: Readonly<Record<HairGroupId, HairFamilyParams>> = {
  short: {
    frequency: 10.2,
    damping: 0.46,
    inertiaGain: 0.72,
    gravityGain: 0.35,
    cameraGain: 0.45,
    breezeAmp: 0.3,
    maxReach: 0.022,
    weightScale: 24,
    tailGain: 0.35,
    mobility: [1, 1, 0.85, 0.9],
    tips: [
      [-0.098, 1.562, 0.012],
      [0.098, 1.562, 0.012],
      [0, 1.635, 0.112],
      [0, 1.55, -0.098],
    ],
  },
  medium: {
    frequency: 6.8,
    damping: 0.33,
    inertiaGain: 1.15,
    gravityGain: 0.65,
    cameraGain: 0.75,
    breezeAmp: 0.42,
    maxReach: 0.038,
    weightScale: 28,
    tailGain: 0.55,
    mobility: [1, 1, 0.88, 1.05],
    tips: [
      [-0.106, 1.497, 0.018],
      [0.106, 1.497, 0.018],
      [0, 1.585, 0.118],
      [0, 1.48, -0.108],
    ],
  },
  long: {
    frequency: 4.5,
    damping: 0.24,
    inertiaGain: 1.65,
    gravityGain: 1.0,
    cameraGain: 1.05,
    breezeAmp: 0.52,
    maxReach: 0.058,
    weightScale: 32,
    tailGain: 0.75,
    mobility: [1, 1, 0.85, 1.1],
    tips: [
      [-0.112, 1.437, 0.052],
      [0.112, 1.437, 0.052],
      [0, 1.525, 0.116],
      [0, 1.405, -0.118],
    ],
  },
  tied: {
    frequency: 7.4,
    damping: 0.29,
    inertiaGain: 1.25,
    gravityGain: 0.7,
    cameraGain: 0.8,
    breezeAmp: 0.36,
    maxReach: 0.046,
    weightScale: 28,
    tailGain: 1.15,
    mobility: [0.35, 0.35, 0.55, 1.35],
    tips: [
      [-0.094, 1.547, 0.025],
      [0.094, 1.547, 0.025],
      [0, 1.62, 0.112],
      [0, 1.495, -0.135],
    ],
  },
};

const STYLE_TO_GROUP: Readonly<Record<CardStyle, HairGroupId>> = {
  pixie: 'short',
  bob: 'short',
  coils: 'short',
  cornrows: 'short',
  'bob-bangs': 'medium',
  'bob-curly': 'medium',
  waves: 'medium',
  'side-fringe': 'medium',
  'long-straight': 'long',
  'long-side-waves': 'long',
  'long-bangs': 'long',
  'long-messy': 'long',
  'long-afro': 'long',
  'safehair-portrait': 'long',
  'safehair-curls-long': 'long',
  'safehair-sleek-long': 'long',
  'safehair-waves-side': 'medium',
  'safehair-shag-layered': 'medium',
  bun: 'tied',
  ponytail: 'tied',
  'atelier-pixie': 'short',
  'atelier-bixie': 'short',
  'atelier-textured-crop': 'short',
  'atelier-bob': 'medium',
  'atelier-bob-french': 'medium',
  'atelier-bob-angled': 'medium',
  'atelier-bob-italian': 'medium',
  'atelier-lob': 'medium',
  'atelier-shag': 'medium',
  'atelier-wolf-cut': 'medium',
  'atelier-rachel': 'medium',
  'atelier-mullet': 'medium',
  'atelier-afro': 'medium',
  'atelier-long-layers': 'long',
  'atelier-butterfly': 'long',
  'atelier-hime': 'long',
  'atelier-hollywood': 'long',
  'atelier-bob-micro': 'short',
  'atelier-curly-crop': 'short',
  'atelier-ponytail': 'tied',
  'atelier-low-bun': 'tied',
  'atelier-french-twist': 'tied',
  'updo-braids': 'tied',
};

export function hairPhysicsGroup(style: CardStyle | HairGroupId): HairGroupId {
  return style in HAIR_PHYSICS_FAMILIES ? (style as HairGroupId) : (STYLE_TO_GROUP[style as CardStyle] ?? 'medium');
}

/** Distance signée (en mètres) d'un point à la surface d'une capsule (> 0 à l'extérieur). */
export function capsuleSignedDistance(x: number, y: number, z: number, c: HairCapsule): number {
  const abx = c.bx - c.ax,
    aby = c.by - c.ay,
    abz = c.bz - c.az;
  const apx = x - c.ax,
    apy = y - c.ay,
    apz = z - c.az;
  const denom = abx * abx + aby * aby + abz * abz;
  const t = denom > 1e-12 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / denom)) : 0;
  const dx = x - (c.ax + abx * t),
    dy = y - (c.ay + aby * t),
    dz = z - (c.az + abz * t);
  return Math.hypot(dx, dy, dz) - c.radius;
}

const finiteClamp = (value: number | undefined, limit: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(-limit, Math.min(limit, value)) : 0;

const smooth01 = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/**
 * Solveur ressort-amortisseur (Velocity Verlet semi-implicite à pas borné) pour 4 mèches guides.
 * Zéro allocation par image ; pilote les 4 morph targets signés dans [-1, 1] sans altérer les GLB.
 */
export class HairPhysics {
  readonly group: HairGroupId;
  readonly params: HairFamilyParams;
  readonly weights = new Float32Array(4);
  /** Intensité de la brise organique (1 par défaut ; 0 pour isoler la seule inertie). */
  breeze: number;
  private readonly pos = new Float64Array(12);
  private readonly vel = new Float64Array(12);
  private readonly restLengths = new Float64Array(4);
  private time = 0;
  private _settled = true;
  private _collisionHits = 0;
  private lastPitch = 0;
  private lastRoll = 0;
  private readonly prevPos = new Float64Array(12);
  /** hair-probe-v1 : sphère de test (centre x, y, z et rayon, mètres, repère avatar) ; rayon 0 = absente. */
  private readonly probe = new Float64Array(4);

  constructor(style: CardStyle | HairGroupId = 'bob', options?: { breeze?: number }) {
    this.group = hairPhysicsGroup(style);
    this.params = HAIR_PHYSICS_FAMILIES[this.group];
    this.breeze = options?.breeze ?? 1;
    for (let g = 0; g < 4; g++) {
      const root = GUIDE_ROOTS[g]!,
        tip = this.params.tips[g]!;
      this.restLengths[g] = Math.hypot(tip[0] - root[0], tip[1] - root[1], tip[2] - root[2]);
    }
  }

  get active(): boolean {
    return !this._settled;
  }

  get settled(): boolean {
    return this._settled;
  }

  get collisionHits(): number {
    return this._collisionHits;
  }

  get seconds(): number {
    return this.time;
  }

  /** Remise immédiate à zéro exact (pause, `prefers-reduced-motion`, changement de coupe). */
  reset(): Float32Array {
    this.pos.fill(0);
    this.vel.fill(0);
    this.prevPos.fill(0);
    this.weights.fill(0);
    this.time = 0;
    this.lastPitch = 0;
    this.lastRoll = 0;
    this._settled = true;
    this._collisionHits = 0;
    return this.weights;
  }

  /**
   * hair-probe-v1 : sphère de test que l'utilisateur passe dans les cheveux (repère avatar, mètres).
   * Les segments racine → pointe des 4 guides en sont repoussés ; `null` la retire.
   */
  setProbe(probe: { x: number; y: number; z: number; radius: number } | null) {
    if (!probe || !(probe.radius > 0) || ![probe.x, probe.y, probe.z].every(Number.isFinite)) {
      this.probe[3] = 0;
      return;
    }
    this.probe[0] = probe.x;
    this.probe[1] = probe.y;
    this.probe[2] = probe.z;
    this.probe[3] = Math.min(probe.radius, 0.2);
  }

  get hasProbe(): boolean {
    return this.probe[3]! > 0;
  }

  /** Position courante (mètres, repère avatar) d'une mèche guide `0..3` (gauche, droite, front, arrière). */
  guidePosition(index: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
    const g = index & 3,
      tip = this.params.tips[g]!,
      o = g * 3;
    out[0] = tip[0] + this.pos[o]!;
    out[1] = tip[1] + this.pos[o + 1]!;
    out[2] = tip[2] + this.pos[o + 2]!;
    return out;
  }

  /** Norme maximale du déplacement des 4 mèches guides (mètres). */
  get maxDisplacement(): number {
    let max = 0;
    for (let g = 0; g < 4; g++) {
      const o = g * 3;
      const d = Math.hypot(this.pos[o]!, this.pos[o + 1]!, this.pos[o + 2]!);
      if (d > max) max = d;
    }
    return max;
  }

  step(dt: number, headMotion?: HairHeadMotion | null, cameraImpulse?: HairCameraImpulse | null): Float32Array {
    if (!(dt > 0) || !Number.isFinite(dt)) return this.weights;
    const clampedDt = Math.min(dt, HAIR_PHYSICS.maxDt);
    const steps = Math.min(HAIR_PHYSICS.maxSubsteps, Math.max(1, Math.ceil(clampedDt / HAIR_PHYSICS.step)));
    const h = clampedDt / steps;

    // Bornes physiques strictes : aucune impulsion extrême ni NaN ne peut déstabiliser le solveur.
    const wx = finiteClamp(headMotion?.angularVelocityX, 20),
      wy = finiteClamp(headMotion?.angularVelocityY, 20),
      wz = finiteClamp(headMotion?.angularVelocityZ, 20);
    const ax = finiteClamp(headMotion?.angularAccelerationX, 120),
      ay = finiteClamp(headMotion?.angularAccelerationY, 120),
      az = finiteClamp(headMotion?.angularAccelerationZ, 120);
    const lax = finiteClamp(headMotion?.linearAccelerationX, 25),
      lay = finiteClamp(headMotion?.linearAccelerationY, 25),
      laz = finiteClamp(headMotion?.linearAccelerationZ, 25);
    const pitch = finiteClamp(headMotion?.pitch, 1.2),
      roll = finiteClamp(headMotion?.roll, 1.2);
    const expr = finiteClamp(headMotion?.expressionImpulse, 5);
    const camYaw = finiteClamp(cameraImpulse?.yawVelocity, 12),
      camPitch = finiteClamp(cameraImpulse?.pitchVelocity, 12);

    const p = this.params;
    const breezeScale = Math.max(0, finiteClamp(this.breeze, 2));
    const sinR = Math.sin(roll),
      cosR = Math.cos(roll),
      sinP = Math.sin(pitch),
      cosP = Math.cos(pitch);
    const gx = -HAIR_PHYSICS.gravity * sinR * p.gravityGain;
    const gy = HAIR_PHYSICS.gravity * (1 - cosP * cosR) * p.gravityGain;
    const gz = HAIR_PHYSICS.gravity * sinP * p.gravityGain;

    const hasDynamic =
      breezeScale > 0 ||
      Math.abs(wx) + Math.abs(wy) + Math.abs(wz) > 1e-6 ||
      Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 1e-6 ||
      Math.abs(lax) + Math.abs(lay) + Math.abs(laz) > 1e-6 ||
      Math.abs(expr) > 1e-6 ||
      Math.abs(camYaw) + Math.abs(camPitch) > 1e-6 ||
      this.probe[3]! > 0;
    const gravityChanged = Math.abs(pitch - this.lastPitch) > 1e-6 || Math.abs(roll - this.lastRoll) > 1e-6;
    const hasGravity = Math.abs(pitch) + Math.abs(roll) > 1e-6;

    if (this._settled && !hasDynamic && !gravityChanged) return this.weights;
    this.lastPitch = pitch;
    this.lastRoll = roll;
    this.prevPos.set(this.pos);

    const pos = this.pos,
      vel = this.vel;
    const capsules = HAIR_COLLISION_CAPSULES;

    for (let s = 0; s < steps; s++) {
      this.time += h;
      const t = this.time;
      const bGain = breezeScale > 0 ? breezeScale * smooth01(t / 1.2) : 0;

      for (let g = 0; g < 4; g++) {
        const o = g * 3;
        const omega = p.frequency * GUIDE_FREQ_SCALE[g]!;
        const omega2 = omega * omega;
        const zeta = p.damping;
        const mob = p.mobility[g]!;
        const tip = p.tips[g]!;
        const root = GUIDE_ROOTS[g]!;

        let ux = pos[o]!,
          uy = pos[o + 1]!,
          uz = pos[o + 2]!;
        let vx = vel[o]!,
          vy = vel[o + 1]!,
          vz = vel[o + 2]!;

        // Bras de levier de la pointe par rapport au pivot cervical.
        const lx = tip[0] + ux - NECK_PIVOT[0];
        const ly = tip[1] + uy - NECK_PIVOT[1];
        const lz = tip[2] + uz - NECK_PIVOT[2];

        // Accélération inertielle d'Euler (-alpha x l) et traînée de vitesse angulaire (-k * omega x l).
        const eulX = -(ay * lz - az * ly);
        const eulY = -(az * lx - ax * lz);
        const eulZ = -(ax * ly - ay * lx);
        const drag = 2.6;
        const rotX = -drag * (wy * lz - wz * ly);
        const rotY = -drag * (wz * lx - wx * lz);
        const rotZ = -drag * (wx * ly - wy * lx);

        const inGain = p.inertiaGain * mob;
        let fx = (eulX + rotX - lax) * inGain + gx * mob;
        let fy = (eulY + rotY - lay) * inGain + gy * mob;
        let fz = (eulZ + rotZ - laz) * inGain + gz * mob;

        // Micro-impulsion expressive du visage (surtout frange et côtés).
        if (expr !== 0) {
          const eGain = (g === 2 ? 0.09 : g < 2 ? 0.06 : 0.03) * mob * expr;
          fx += (g === 0 ? -1 : g === 1 ? 1 : 0.35) * eGain;
          fz += 0.5 * eGain;
        }

        // Impulsion douce de rotation caméra lors de l'orbite interactive.
        if (camYaw !== 0 || camPitch !== 0) {
          const cGain = 0.085 * p.cameraGain * mob;
          fx += -camYaw * cGain * (g === 3 ? -0.65 : 1);
          fz += camPitch * cGain * 0.55;
        }

        // Brise organique multi-harmonique calibrée (fréquences incommensurables).
        if (bGain > 0) {
          const phi = GUIDE_PHASES[g]!;
          const bScale = (omega2 * p.breezeAmp * bGain * mob) / p.weightScale;
          const bx =
            0.58 * Math.sin(t * 0.92 + phi) +
            0.28 * Math.sin(t * 1.57 + phi * 1.3) +
            0.14 * Math.sin(t * 2.39 + phi * 0.7);
          const bz =
            0.55 * Math.cos(t * 1.13 + phi * 1.1) +
            0.3 * Math.sin(t * 1.91 + phi * 1.7) +
            0.15 * Math.cos(t * 2.77 + phi);
          fx += bx * bScale;
          fz += bz * bScale * 0.65;
        }

        // Intégration Velocity Verlet avec amortissement semi-implicite (stable sur grands pas).
        const dampHalf = zeta * omega * h;
        const halfH = 0.5 * h;
        const vhx = vx + halfH * (-omega2 * ux + fx) - dampHalf * vx;
        const vhy = vy + halfH * (-omega2 * uy + fy) - dampHalf * vy;
        const vhz = vz + halfH * (-omega2 * uz + fz) - dampHalf * vz;

        ux += h * vhx;
        uy += h * vhy;
        uz += h * vhz;

        const invDamp = 1 / (1 + dampHalf);
        vx = (vhx + halfH * (-omega2 * ux + fx)) * invDamp;
        vy = (vhy + halfH * (-omega2 * uy + fy)) * invDamp;
        vz = (vhz + halfH * (-omega2 * uz + fz)) * invDamp;

        // Borne de portée autour de la position de repos (racine ancrée à 0 mm).
        const reach = Math.hypot(ux, uy, uz);
        if (reach > p.maxReach) {
          const invR = 1 / reach;
          const nx = ux * invR,
            ny = uy * invR,
            nz = uz * invR;
          ux = nx * p.maxReach;
          uy = ny * p.maxReach;
          uz = nz * p.maxReach;
          const outV = vx * nx + vy * ny + vz * nz;
          if (outV > 0) {
            vx -= outV * nx;
            vy -= outV * ny;
            vz -= outV * nz;
          }
        }

        // Contrainte de longueur inextensible par rapport à la racine ancrée.
        let px = tip[0] + ux,
          py = tip[1] + uy,
          pz = tip[2] + uz;
        const maxLen = this.restLengths[g]! + p.maxReach * 0.25;
        const rx = px - root[0],
          ry = py - root[1],
          rz = pz - root[2];
        const len = Math.hypot(rx, ry, rz);
        if (len > maxLen) {
          const sLen = maxLen / len;
          px = root[0] + rx * sLen;
          py = root[1] + ry * sLen;
          pz = root[2] + rz * sLen;
          ux = px - tip[0];
          uy = py - tip[1];
          uz = pz - tip[2];
        }

        // hair-probe-v1 : le point du segment racine → pointe le plus proche du centre sort de la sphère ;
        // la pointe reçoit le déplacement amplifié par le bras de levier (1 / t), borné par la portée.
        const probeR = this.probe[3]!;
        if (probeR > 0) {
          const cx = this.probe[0]!,
            cy = this.probe[1]!,
            cz = this.probe[2]!;
          const sx = px - root[0],
            sy = py - root[1],
            sz = pz - root[2];
          const s2 = sx * sx + sy * sy + sz * sz;
          const t =
            s2 > 1e-12
              ? Math.max(0.2, Math.min(1, ((cx - root[0]) * sx + (cy - root[1]) * sy + (cz - root[2]) * sz) / s2))
              : 1;
          const dx = root[0] + sx * t - cx,
            dy = root[1] + sy * t - cy,
            dz = root[2] + sz * t - cz;
          const d = Math.hypot(dx, dy, dz);
          if (d < probeR) {
            const nx = d > 1e-9 ? dx / d : 0,
              ny = d > 1e-9 ? dy / d : 0,
              nz = d > 1e-9 ? dz / d : 1;
            const push = Math.min((probeR - d) / t, p.maxReach * 2);
            px += nx * push;
            py += ny * push;
            pz += nz * push;
            const vn = vx * nx + vy * ny + vz * nz;
            if (vn < 0) {
              vx -= vn * nx;
              vy -= vn * ny;
              vz -= vn * nz;
            }
            this._collisionHits++;
          }
        }

        // Projection exacte hors des capsules tête / cou / épaules (glissement tangentiel sans rebond).
        for (let pass = 0; pass < 3; pass++) {
          let hit = false;
          for (let c = 0; c < capsules.length; c++) {
            const cap = capsules[c]!;
            const abx = cap.bx - cap.ax,
              aby = cap.by - cap.ay,
              abz = cap.bz - cap.az;
            const denom = abx * abx + aby * aby + abz * abz;
            const proj =
              denom > 1e-12
                ? Math.max(0, Math.min(1, ((px - cap.ax) * abx + (py - cap.ay) * aby + (pz - cap.az) * abz) / denom))
                : 0;
            const qx = cap.ax + abx * proj,
              qy = cap.ay + aby * proj,
              qz = cap.az + abz * proj;
            const dx = px - qx,
              dy = py - qy,
              dz = pz - qz;
            const d2 = dx * dx + dy * dy + dz * dz;
            const r2 = cap.radius * cap.radius;
            if (d2 < r2) {
              const d = Math.sqrt(d2);
              const nx = d > 1e-9 ? dx / d : 0,
                ny = d > 1e-9 ? dy / d : 1,
                nz = d > 1e-9 ? dz / d : 0;
              px = qx + nx * cap.radius;
              py = qy + ny * cap.radius;
              pz = qz + nz * cap.radius;
              const vn = vx * nx + vy * ny + vz * nz;
              if (vn < 0) {
                vx -= vn * nx;
                vy -= vn * ny;
                vz -= vn * nz;
                vx *= 0.94;
                vy *= 0.94;
                vz *= 0.94;
              }
              hit = true;
              this._collisionHits++;
            }
          }
          if (!hit) break;
        }

        pos[o] = px - tip[0];
        pos[o + 1] = py - tip[1];
        pos[o + 2] = pz - tip[2];
        vel[o] = vx;
        vel[o + 1] = vy;
        vel[o + 2] = vz;
      }
    }

    // Détection d'amortissement complet : retour exact à 0 sans gravité, ou équilibre statique sous inclinaison fixe.
    let energy = 0,
      maxVel = 0,
      maxDelta = 0;
    for (let g = 0; g < 4; g++) {
      const o = g * 3;
      const vm = Math.hypot(vel[o]!, vel[o + 1]!, vel[o + 2]!);
      const dm = Math.hypot(
        pos[o]! - this.prevPos[o]!,
        pos[o + 1]! - this.prevPos[o + 1]!,
        pos[o + 2]! - this.prevPos[o + 2]!,
      );
      const e = Math.hypot(pos[o]!, pos[o + 1]!, pos[o + 2]!) + 0.1 * vm;
      if (e > energy) energy = e;
      if (vm > maxVel) maxVel = vm;
      if (dm > maxDelta) maxDelta = dm;
    }

    if (!hasDynamic && !gravityChanged) {
      if (!hasGravity && energy < HAIR_PHYSICS.restEpsilon) {
        this.pos.fill(0);
        this.vel.fill(0);
        this.weights.fill(0);
        this._settled = true;
        return this.weights;
      }
      if (hasGravity && maxVel < HAIR_PHYSICS.restEpsilon * 2 && maxDelta < HAIR_PHYSICS.restEpsilon * 0.25) {
        this.vel.fill(0);
        this._settled = true;
      } else {
        this._settled = false;
      }
    } else {
      this._settled = false;
    }

    // Projection des 4 mèches guides sur les 4 morph targets signés existants (déphasage latéral + frontal/queue).
    const u0x = pos[0]!,
      u0z = pos[2]!,
      u1x = pos[3]!,
      u1z = pos[5]!,
      u2x = pos[6]!,
      u2z = pos[8]!,
      u3x = pos[9]!,
      u3z = pos[11]!;
    const v0x = vel[0]!,
      v1x = vel[3]!,
      v2x = vel[6]!,
      v3x = vel[9]!;
    const v0z = vel[2]!,
      v1z = vel[5]!,
      v2z = vel[8]!,
      v3z = vel[11]!;

    const invW = 1 / p.frequency;
    const scale = p.weightScale;
    const tail = p.tailGain;

    // Mode 0 (cos(lag), latéral symétrique) & Mode 1 (sin(lag), opposition avant/arrière & onde de retard).
    let w0 = (0.34 * u0x + 0.34 * u1x + 0.32 * u2x + 0.12 * (1 - tail) * u3x) * scale;
    let w1 =
      (0.42 * (u2x - u3x * tail) +
        0.18 * (u1x - u0x) +
        0.24 * (0.35 * v0x + 0.35 * v1x + 0.3 * v2x - 0.35 * tail * v3x) * invW) *
      scale;

    // Mode 2 (flutter cos, avant/arrière) & Mode 3 (flutter sin, torsion gauche/droite & retard).
    let w2 = (0.28 * u0z + 0.28 * u1z + 0.34 * u2z + 0.45 * tail * u3z) * scale * 1.15;
    let w3 =
      (0.45 * (u1z - u0z) +
        0.28 * (u2z - u3z * tail) +
        0.22 * (0.4 * v2z + 0.4 * tail * v3z + 0.2 * (v0z + v1z)) * invW) *
      scale *
      1.15;

    // Saturation douce C∞ : ||(w0, w1)|| <= 1 et ||(w2, w3)|| <= 1 (boîtes englobantes et picking préservés).
    const r0 = Math.hypot(w0, w1);
    if (r0 > 1e-12) {
      const s0 = (Math.tanh(r0) * HAIR_PHYSICS.maxWeight) / r0;
      w0 *= s0;
      w1 *= s0;
    }
    const r1 = Math.hypot(w2, w3);
    if (r1 > 1e-12) {
      const s1 = (Math.tanh(r1) * HAIR_PHYSICS.maxWeight) / r1;
      w2 *= s1;
      w3 *= s1;
    }

    this.weights[0] = w0;
    this.weights[1] = w1;
    this.weights[2] = w2;
    this.weights[3] = w3;
    return this.weights;
  }
}

const wrapAngle = (delta: number) => {
  if (delta > Math.PI) return delta - 2 * Math.PI;
  if (delta < -Math.PI) return delta + 2 * Math.PI;
  return delta;
};

/**
 * Capteur différentiel sans allocation : extrait vitesse/accélération réelles de la tête
 * et impulsion douce d'orbite caméra en filtrant les sauts de vue et reprises d'onglet.
 */
export class HairMotionTracker {
  private primed = false;
  private hx = 0;
  private hy = 0;
  private hz = 0;
  private px = 0;
  private py = 0;
  private pz = 0;
  private wx = 0;
  private wy = 0;
  private wz = 0;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private camAz = 0;
  private camPol = 0;
  private exprSum = 0;
  readonly head: HairHeadMotion = {
    angularVelocityX: 0,
    angularVelocityY: 0,
    angularVelocityZ: 0,
    angularAccelerationX: 0,
    angularAccelerationY: 0,
    angularAccelerationZ: 0,
    linearAccelerationX: 0,
    linearAccelerationY: 0,
    linearAccelerationZ: 0,
    pitch: 0,
    roll: 0,
    expressionImpulse: 0,
  };
  readonly camera: HairCameraImpulse = { yawVelocity: 0, pitchVelocity: 0 };

  suspend() {
    this.primed = false;
    this.wx = this.wy = this.wz = 0;
    this.vx = this.vy = this.vz = 0;
    this.head.angularVelocityX = this.head.angularVelocityY = this.head.angularVelocityZ = 0;
    this.head.angularAccelerationX = this.head.angularAccelerationY = this.head.angularAccelerationZ = 0;
    this.head.linearAccelerationX = this.head.linearAccelerationY = this.head.linearAccelerationZ = 0;
    this.head.pitch = this.head.roll = this.head.expressionImpulse = 0;
    this.camera.yawVelocity = this.camera.pitchVelocity = 0;
  }

  /** Met à jour les dérivées tête + caméra ; renvoie `true` si une impulsion non nulle est détectée. */
  sample(
    dt: number,
    headRx: number,
    headRy: number,
    headRz: number,
    headPx: number,
    headPy: number,
    headPz: number,
    camDx: number,
    camDy: number,
    camDz: number,
    faceWeights?: ArrayLike<number> | null,
  ): boolean {
    if (
      !Number.isFinite(headRx) ||
      !Number.isFinite(headRy) ||
      !Number.isFinite(headRz) ||
      !Number.isFinite(headPx) ||
      !Number.isFinite(headPy) ||
      !Number.isFinite(headPz) ||
      !Number.isFinite(camDx) ||
      !Number.isFinite(camDy) ||
      !Number.isFinite(camDz)
    )
      return false;
    const camR = Math.max(1e-6, Math.hypot(camDx, camDy, camDz));
    const az = Math.atan2(camDx, camDz);
    const pol = Math.acos(Math.max(-1, Math.min(1, camDy / camR)));
    let expr = 0;
    if (faceWeights) {
      // Canaux expressifs de FaceMotionDirector : lèvres (8..10), sourcils/sourire/respiration/mâchoire (11..15).
      for (let i = 8; i < faceWeights.length; i++) {
        const w = faceWeights[i]!;
        if (Number.isFinite(w)) expr += Math.abs(w);
      }
    }

    if (!this.primed || !(dt > 0) || !Number.isFinite(dt) || dt > 0.1) {
      this.primed = true;
      this.hx = headRx;
      this.hy = headRy;
      this.hz = headRz;
      this.px = headPx;
      this.py = headPy;
      this.pz = headPz;
      this.camAz = az;
      this.camPol = pol;
      this.exprSum = expr;
      this.wx = this.wy = this.wz = this.vx = this.vy = this.vz = 0;
      this.head.angularVelocityX = this.head.angularVelocityY = this.head.angularVelocityZ = 0;
      this.head.angularAccelerationX = this.head.angularAccelerationY = this.head.angularAccelerationZ = 0;
      this.head.linearAccelerationX = this.head.linearAccelerationY = this.head.linearAccelerationZ = 0;
      this.head.pitch = headRx;
      this.head.roll = headRz;
      this.head.expressionImpulse = 0;
      this.camera.yawVelocity = this.camera.pitchVelocity = 0;
      return Math.abs(headRx) + Math.abs(headRz) > 1e-6;
    }

    const invDt = 1 / Math.max(dt, 1 / 240);
    const dRx = wrapAngle(headRx - this.hx),
      dRy = wrapAngle(headRy - this.hy),
      dRz = wrapAngle(headRz - this.hz);
    const headJump = Math.abs(dRx) + Math.abs(dRy) + Math.abs(dRz) > 0.6;
    const wx = headJump ? 0 : dRx * invDt,
      wy = headJump ? 0 : dRy * invDt,
      wz = headJump ? 0 : dRz * invDt;
    // Convertir la translation normalisée du studio (~16 u ≈ 0,16 m) en mètres natifs.
    const posScale = 0.01;
    const vx = headJump ? 0 : (headPx - this.px) * posScale * invDt,
      vy = headJump ? 0 : (headPy - this.py) * posScale * invDt,
      vz = headJump ? 0 : (headPz - this.pz) * posScale * invDt;

    this.head.angularVelocityX = wx;
    this.head.angularVelocityY = wy;
    this.head.angularVelocityZ = wz;
    this.head.angularAccelerationX = headJump ? 0 : (wx - this.wx) * invDt;
    this.head.angularAccelerationY = headJump ? 0 : (wy - this.wy) * invDt;
    this.head.angularAccelerationZ = headJump ? 0 : (wz - this.wz) * invDt;
    this.head.linearAccelerationX = headJump ? 0 : (vx - this.vx) * invDt;
    this.head.linearAccelerationY = headJump ? 0 : (vy - this.vy) * invDt;
    this.head.linearAccelerationZ = headJump ? 0 : (vz - this.vz) * invDt;
    this.head.pitch = headRx;
    this.head.roll = headRz;
    this.head.expressionImpulse = (expr - this.exprSum) * invDt;

    const dAz = wrapAngle(az - this.camAz),
      dPol = pol - this.camPol;
    const camJump = Math.abs(dAz) + Math.abs(dPol) > 0.6;
    this.camera.yawVelocity = camJump ? 0 : dAz * invDt;
    this.camera.pitchVelocity = camJump ? 0 : dPol * invDt;

    this.hx = headRx;
    this.hy = headRy;
    this.hz = headRz;
    this.px = headPx;
    this.py = headPy;
    this.pz = headPz;
    this.wx = wx;
    this.wy = wy;
    this.wz = wz;
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.camAz = az;
    this.camPol = pol;
    this.exprSum = expr;

    return (
      Math.abs(wx) +
        Math.abs(wy) +
        Math.abs(wz) +
        Math.abs(vx) +
        Math.abs(vy) +
        Math.abs(vz) +
        Math.abs(this.head.angularAccelerationX) +
        Math.abs(this.head.angularAccelerationY) +
        Math.abs(this.head.angularAccelerationZ) +
        Math.abs(this.head.linearAccelerationX) +
        Math.abs(this.head.linearAccelerationY) +
        Math.abs(this.head.linearAccelerationZ) +
        Math.abs(dRx) +
        Math.abs(dRz) +
        Math.abs(this.head.expressionImpulse) >
        1e-5 || Math.abs(this.camera.yawVelocity) + Math.abs(this.camera.pitchVelocity) > 1e-5
    );
  }
}
