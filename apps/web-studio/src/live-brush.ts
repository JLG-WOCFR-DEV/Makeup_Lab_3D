import * as THREE from 'three/webgpu';
import { float, mix, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import { createBrushModel, disposeBrushModel } from './brush-model';
import { brushPreset } from './brush-presets';

/**
 * live-brush-v2 (lot 33) : déformation souple de la touffe de poils en TSL (compression selon la pression,
 * flexion amortie opposée à la vitesse du tracé) et teintage progressif de la pointe selon la teinte optique
 * et la charge du produit en main. Affichage seul : aucune incidence sur MakeupLook ni les champs.
 */
export const LIVE_BRUSH = {
  model: 'live-brush-v2',
  maxCompression: 0.24,
  maxSplay: 0.28,
  maxBend: 0.38,
  velocityTau: 0.045,
  pressureTau: 0.055,
  velocityScale: 12,
  tintStart: 0.32,
  tintStrength: 0.88,
  settleEpsilon: 1e-4,
} as const;

const SPONGE_BASE = new THREE.Color('#bb7d86');
const UP = new THREE.Vector3(0, 1, 0);

/** Présence visuelle seulement. Ni collision, ni ombre, ni donnée de MakeupLook. */
export class LiveBrush {
  readonly root = new THREE.Group();
  private model: THREE.Group | null = null;
  private id?: string;
  private modelBaseY = 0;

  private readonly uPressure = uniform(0);
  private readonly uVelocity = uniform(new THREE.Vector3());
  private readonly uTipTint = uniform(new THREE.Color('#ffffff'));
  private readonly uTipCharge = uniform(0);
  private readonly uTuftBase = uniform(0.73);
  private readonly uTuftSpan = uniform(0.5);

  private targetPressure = 0;
  private pressure = 0;
  private bendX = 0;
  private bendZ = 0;
  private charge = 0;
  private hasPrevTip = false;
  private lastMoveMs = 0;

  // Pool de vecteurs réutilisés à chaque frame (0 allocation lors du tracé).
  private readonly v = Array.from({ length: 13 }, () => new THREE.Vector3());
  private readonly basis = new THREE.Matrix4();
  private readonly invQuat = new THREE.Quaternion();
  private readonly bounds = new THREE.Box3();

  constructor() {
    this.root.name = 'Applicateur semi-transparent';
    this.root.visible = false;
  }

  get isSettling(): boolean {
    const eps = LIVE_BRUSH.settleEpsilon;
    return (
      Math.abs(this.pressure - this.targetPressure) > eps || Math.abs(this.bendX) > eps || Math.abs(this.bendZ) > eps
    );
  }

  /** État instantané de la déformation et du teintage (pour tests et diagnostics). */
  get dynamics() {
    const c = this.uTipTint.value;
    return {
      pressure: this.pressure,
      bendX: this.bendX,
      bendZ: this.bendZ,
      charge: this.charge,
      tint: [c.r, c.g, c.b] as readonly [number, number, number],
    };
  }

  private buildDeformableMaterial(isInstanced: boolean, isSponge: boolean) {
    const { maxCompression, maxSplay, maxBend, tintStart, tintStrength } = LIVE_BRUSH;
    const material = new THREE.MeshStandardNodeMaterial({
      color: 0xffffff,
      roughness: isSponge ? 0.96 : 0.86,
      metalness: 0,
      transparent: true,
      opacity: isInstanced ? 0.22 : 0.42,
      depthWrite: false,
    });
    const t = positionLocal.y.sub(this.uTuftBase).div(this.uTuftSpan).clamp(0, 1);
    const t2 = t.mul(t);
    const compScale = isSponge ? 0.7 : 1,
      splayScale = isSponge ? 0.6 : 1,
      bendScale = isSponge ? 0.35 : 1;
    const splay = float(1).add(this.uPressure.mul(maxSplay * splayScale).mul(t2));
    const bend = this.uVelocity.mul(this.uTuftSpan.mul(maxBend * bendScale)).mul(t2);
    const drop = this.uVelocity
      .dot(this.uVelocity)
      .mul(this.uTuftSpan.mul(0.18 * bendScale))
      .mul(t2)
      .add(this.uPressure.mul(this.uTuftSpan.mul(maxCompression * compScale)).mul(t));
    material.positionNode = vec3(
      positionLocal.x.mul(splay).add(bend.x),
      positionLocal.y.sub(drop),
      positionLocal.z.mul(splay).add(bend.z),
    );
    const tipWeight = smoothstep(tintStart, 1, t).mul(this.uTipCharge).mul(tintStrength);
    material.colorNode = mix(
      isSponge ? vec3(SPONGE_BASE.r, SPONGE_BASE.g, SPONGE_BASE.b) : vec3(1),
      this.uTipTint,
      tipWeight,
    );
    return material;
  }

  setBrush(id = 'powder') {
    if (id === this.id) return;
    this.id = id;
    if (this.model) {
      this.root.remove(this.model);
      disposeBrushModel(this.model);
      this.model = null;
    }
    const preset = brushPreset(id);
    if (!preset) return;
    this.model = createBrushModel(preset);
    this.model.updateMatrixWorld(true);
    this.bounds.setFromObject(this.model);
    this.model.position.y -= this.bounds.max.y;
    this.modelBaseY = this.model.position.y;
    const isSponge = preset.shape === 'sponge';
    this.uTuftBase.value = isSponge ? -0.9 : 0.73;
    this.uTuftSpan.value = Math.max(0.08, isSponge ? 1.96 : preset.length);
    this.model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = false;
      object.receiveShadow = false;
      object.raycast = () => {};
      object.renderOrder = 9;
      const isInstanced = object instanceof THREE.InstancedMesh;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (isInstanced || isSponge) {
        materials.forEach(old => old.dispose());
        object.material = this.buildDeformableMaterial(isInstanced, isSponge);
        return;
      }
      for (const material of materials) {
        material.transparent = true;
        material.opacity = 0.42;
        material.depthWrite = false;
      }
    });
    this.root.add(this.model);
    this.applyUniforms();
  }

  /** Teinte optique linéaire (ou CSS) et charge 0–1 (réserve produit) appliquées à la pointe des poils. */
  setAppearance(color: readonly [number, number, number] | string | THREE.Color | null, charge: number) {
    const clamped = Number.isFinite(charge) ? THREE.MathUtils.clamp(charge, 0, 1) : 0;
    if (!color || clamped <= 0) {
      this.charge = 0;
      this.uTipCharge.value = 0;
      this.uTipTint.value.setRGB(1, 1, 1);
      return;
    }
    this.charge = clamped;
    this.uTipCharge.value = clamped;
    if (typeof color === 'string') this.uTipTint.value.set(color);
    else if (color instanceof THREE.Color) this.uTipTint.value.copy(color);
    else this.uTipTint.value.setRGB(color[0], color[1], color[2]);
  }

  private damp(current: number, target: number, dt: number, tau: number) {
    const next = current + (target - current) * (1 - Math.exp(-dt / tau));
    return Math.abs(next - target) <= LIVE_BRUSH.settleEpsilon ? target : next;
  }

  /** Pression normalisée 0–1 pendant l'appui ; au relâchement, la pression revient souplement à 0. */
  setInteraction(pressure: number, pressing: boolean, dt = 1 / 60) {
    this.targetPressure = pressing && Number.isFinite(pressure) ? THREE.MathUtils.clamp(pressure, 0, 1) : 0;
    this.pressure =
      dt > 0 ? this.damp(this.pressure, this.targetPressure, dt, LIVE_BRUSH.pressureTau) : this.targetPressure;
    this.applyUniforms();
  }

  /** Amortit la flexion et la pression vers le repos quand le pointeur est immobile ou relâché. */
  relax(dt: number): boolean {
    if (dt <= 0) return this.isSettling;
    const { velocityTau, pressureTau } = LIVE_BRUSH;
    this.bendX = this.damp(this.bendX, 0, dt, velocityTau);
    this.bendZ = this.damp(this.bendZ, 0, dt, velocityTau);
    this.pressure = this.damp(this.pressure, this.targetPressure, dt, pressureTau);
    this.applyUniforms();
    return this.isSettling;
  }

  resetDynamics() {
    this.targetPressure = this.pressure = this.bendX = this.bendZ = this.lastMoveMs = 0;
    this.hasPrevTip = false;
    this.applyUniforms();
  }

  private applyUniforms() {
    this.uPressure.value = this.pressure;
    this.uVelocity.value.set(this.bendX, 0, this.bendZ);
    const preset = this.model && this.id ? brushPreset(this.id) : null;
    if (!preset || preset.shape === 'pencil') return;
    const compScale = preset.shape === 'sponge' ? 0.7 : 1;
    this.model!.position.y =
      this.modelBaseY + this.pressure * LIVE_BRUSH.maxCompression * compScale * this.uTuftSpan.value;
  }

  place(cursor: THREE.Mesh, camera: THREE.Camera, nowMs?: number) {
    if (!this.model || !cursor.visible) {
      this.root.visible = false;
      this.resetDynamics();
      return;
    }
    const [x, y, normal, tip, prevTip, screenRight, out, axisX, axisY, axisZ, worldVel, localVel, scaleCol] =
      this.v as [
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
      ];
    cursor.matrix.extractBasis(x, y, normal);
    normal.normalize();
    tip.setFromMatrixPosition(cursor.matrix);
    screenRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    out.copy(normal).multiplyScalar(0.84).addScaledVector(screenRight, 0.54).normalize();
    axisY.copy(out).negate();
    x.normalize();
    axisX.copy(x).addScaledVector(axisY, -x.dot(axisY)).normalize();
    if (axisX.lengthSq() < 0.001) axisX.crossVectors(UP, axisY).normalize();
    axisZ.crossVectors(axisX, axisY).normalize();
    this.root.quaternion.setFromRotationMatrix(this.basis.makeBasis(axisX, axisY, axisZ));
    const preset = brushPreset(this.id!)!;
    const radius = scaleCol.setFromMatrixColumn(cursor.matrix, 0).length();
    this.root.scale.setScalar(THREE.MathUtils.clamp(radius / Math.max(0.12, preset.width), 0.35, 2.8));
    this.root.position.copy(tip);
    this.root.visible = true;

    if (this.hasPrevTip) {
      const { velocityScale, velocityTau } = LIVE_BRUSH;
      const dt =
        nowMs !== undefined && this.lastMoveMs > 0
          ? Math.min(0.1, Math.max(0.004, (nowMs - this.lastMoveMs) / 1000))
          : 1 / 60;
      worldVel.subVectors(tip, prevTip).divideScalar(dt);
      localVel.copy(worldVel).applyQuaternion(this.invQuat.copy(this.root.quaternion).invert());
      const gain = 0.45 + 0.55 * Math.max(this.pressure, this.targetPressure);
      let targetX = (-localVel.x / velocityScale) * gain,
        targetZ = (-localVel.z / velocityScale) * gain;
      const mag = Math.hypot(targetX, targetZ);
      if (mag > 1) {
        targetX /= mag;
        targetZ /= mag;
      }
      this.bendX = this.damp(this.bendX, targetX, dt, velocityTau);
      this.bendZ = this.damp(this.bendZ, targetZ, dt, velocityTau);
      this.applyUniforms();
    }
    prevTip.copy(tip);
    this.hasPrevTip = true;
    if (nowMs !== undefined) this.lastMoveMs = nowMs;
  }

  dispose() {
    if (this.model) {
      disposeBrushModel(this.model);
      this.model = null;
    }
    this.root.removeFromParent();
  }
}
