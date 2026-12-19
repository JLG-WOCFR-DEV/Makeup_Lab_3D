import { deformFaceBuffers } from './face-shape-kernel';
import { updateMorphBounds } from './morph-bounds';
import { yieldForReplay } from './replay-scheduler';
import * as THREE from 'three/webgpu';
import {
  ALL_FACE_CONTROLS,
  faceParameter,
  neutralFaceProfile,
  parseFaceProfile,
  type AnyFaceControl,
  type FaceProfile,
} from '../../../packages/domain/src/face-profile';
import { HEAD_SHAPE, headMatrix } from './head-shape';

type SurfaceKind = 'skin' | 'eyes' | 'teeth';
interface Basis {
  mesh: THREE.Mesh;
  position: Float32Array;
  normal: Float32Array;
  tangent?: Float32Array;
  fields: Float32Array[];
  rest: { position: Float32Array; normal: Float32Array; tangent?: Float32Array };
}
type Anchor = (id: number) => THREE.Vector3;
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};
const falloff = (distance: number, inner: number, outer: number) => 1 - smooth((distance - inner) / (outer - inner));
const ellipse = (x: number, y: number, rx: number, ry: number) => Math.hypot(x / rx, y / ry);

/** Symmetric, bounded blend fields in root coordinates. UVs and indices never change.
 * Normals use the inverse-transpose Jacobian; tangents use its forward transform.
 * This retains imported smoothing and tangent handedness at UV seams.
 */
export class FaceShape {
  private bases: Basis[] = [];
  private profile: FaceProfile = neutralFaceProfile();
  private prepared = false;
  private captured = false;
  private preparation: Generator<void> | null = null;
  readonly height: number;
  private top: THREE.Vector3;
  private chin: THREE.Vector3;
  private mouth: THREE.Vector3;
  private nose: THREE.Vector3;
  private eyes: THREE.Vector3[];
  private eyeWidth: number;
  private mouthWidth: number;
  private cheeks: THREE.Vector3[];
  private lids: { upper: THREE.Vector3; lower: THREE.Vector3 }[];
  constructor(
    private root: THREE.Object3D,
    private meshes: THREE.Mesh[],
    private anchor: Anchor,
    eyeCentres?: readonly THREE.Vector3[],
  ) {
    this.top = anchor(10);
    this.chin = anchor(152);
    this.height = this.top.y - this.chin.y;
    if (!(this.height > 0)) throw new Error('Repères de morphologie incompatibles.');
    const outer = [anchor(33), anchor(263)],
      inner = [anchor(133), anchor(362)];
    this.eyes = outer.map((point, i) => point.clone().add(inner[i]!).multiplyScalar(0.5));
    this.eyeWidth = outer[0]!.distanceTo(inner[0]!);
    const corners = [anchor(61), anchor(291)];
    this.mouth = corners[0]!.clone().add(corners[1]!).multiplyScalar(0.5);
    this.mouthWidth = corners[0]!.distanceTo(corners[1]!);
    this.nose = anchor(1);
    this.cheeks = [anchor(123), anchor(352)];
    this.lids = [
      { upper: anchor(159), lower: anchor(145) },
      { upper: anchor(386), lower: anchor(374) },
    ];
    // The same field moves eyelids and eyeballs. Centre the local scaling on the
    // actual globe, so eye-size does not pull the eye out of its socket.
    for (const [index, eye] of this.eyes.entries()) {
      if (eyeCentres) {
        eye.copy(eyeCentres[index]!);
        continue;
      }
      const bounds = new THREE.Box3();
      for (const mesh of meshes.filter(mesh => this.kind(mesh) === 'eyes')) {
        const matrix = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
        const positions = mesh.geometry.getAttribute('position'),
          point = new THREE.Vector3();
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i).applyMatrix4(matrix);
          if (Math.sign(point.x) === Math.sign(eye.x)) bounds.expandByPoint(point);
        }
      }
      if (!bounds.isEmpty()) bounds.getCenter(eye);
    }
  }
  /** Positions et normales neutres de ce maillage, s'il a déjà été figé ; à lire seulement. */
  restOf(mesh: THREE.Mesh) {
    return this.bases.find(basis => basis.mesh === mesh)?.rest;
  }
  /** A separate geometry follows exactly the same neutral landmarks and globe centres. */
  forMeshes(meshes: THREE.Mesh[]) {
    return new FaceShape(this.root, meshes, this.anchor, this.eyes);
  }
  /** Coiffures : transformation globale v3, les paramètres locaux v1/v2 restent sans effet. */
  hairMatrix(profile: FaceProfile) {
    return headMatrix(profile, this.headCentre());
  }
  private headCentre() {
    return new THREE.Vector3(
      0,
      (this.eyes[0]!.y + this.eyes[1]!.y) / 2,
      (this.eyes[0]!.z + this.eyes[1]!.z) / 2 - HEAD_SHAPE.centreDepth * this.height,
    );
  }
  private kind(mesh: THREE.Mesh): SurfaceKind {
    const material = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    return material.userData.makeupSurface === 'eyes'
      ? 'eyes'
      : material.userData.makeupSurface === 'teeth'
        ? 'teeth'
        : 'skin';
  }
  private displacement(control: AnyFaceControl, x: number, y: number, z: number, kind: SurfaceKind) {
    const h = this.height,
      eyeY = (this.eyes[0]!.y + this.eyes[1]!.y) / 2;
    const front = kind === 'eyes' || kind === 'teeth' ? 1 : smooth((z - (this.eyes[0]!.z - 0.22 * h)) / (0.14 * h));
    const head = falloff(Math.abs(y - (eyeY - 0.15 * h)) / h, 0.32, 0.62) * front;
    const result = new THREE.Vector3();
    // v3 : champ sur toute la tête, y compris les sommets sans UV canoniques.
    // Le raccord sous le menton protège le bas du cou et les épaules.
    if (control === 'headWidth' || control === 'headHeight' || control === 'headDepth') {
      const neck = smooth(((y - this.chin.y) / h - HEAD_SHAPE.neckStart) / (HEAD_SHAPE.neckEnd - HEAD_SHAPE.neckStart));
      const centre = this.headCentre();
      if (control === 'headWidth') result.x = (x - centre.x) * HEAD_SHAPE.width * neck;
      if (control === 'headHeight') result.y = (y - centre.y) * HEAD_SHAPE.height * neck;
      if (control === 'headDepth') result.z = (z - centre.z) * HEAD_SHAPE.depth * neck;
      return result;
    }
    if (control === 'faceWidth') result.x = x * 0.09 * head;
    if (control === 'faceLength') result.y = (y - eyeY) * 0.1 * head;
    if (control === 'jawWidth')
      result.x = x * 0.14 * falloff(Math.abs(y - (this.chin.y + 0.12 * h)) / h, 0.08, 0.33) * head;
    if (control === 'cheekVolume' && kind === 'skin') {
      for (const cheek of this.cheeks)
        result.z += 0.025 * h * falloff(ellipse(x - cheek.x, y - cheek.y, 0.23 * h, 0.17 * h), 0.1, 1) * front;
    }
    if (control === 'eyeSize' || control === 'eyeSpacing' || control === 'eyeTilt')
      for (const eye of this.eyes) {
        const dx = x - eye.x,
          dy = y - eye.y;
        const weight = falloff(ellipse(dx, dy, this.eyeWidth * 1.08, this.eyeWidth * 0.85), 0.7, 1.45) * front;
        if (control === 'eyeSize') result.addScaledVector(new THREE.Vector3(dx, dy, z - eye.z), 0.12 * weight);
        if (control === 'eyeSpacing') result.x += Math.sign(eye.x) * 0.018 * h * weight;
        if (control === 'eyeTilt') {
          result.x -= Math.sign(eye.x) * dy * 0.07 * weight;
          result.y += Math.sign(eye.x) * dx * 0.07 * weight;
        }
      }
    if (control === 'noseWidth' || control === 'noseLength') {
      const weight =
        falloff(ellipse(x - this.nose.x, y - (this.nose.y + 0.045 * h), 0.13 * h, 0.22 * h), 0.15, 1) * front;
      if (control === 'noseWidth') result.x = (x - this.nose.x) * 0.18 * weight;
      else result.y = -0.025 * h * weight;
    }
    if (control === 'mouthWidth' || control === 'lipVolume') {
      const weight =
        falloff(ellipse(x - this.mouth.x, y - this.mouth.y, this.mouthWidth * 0.85, 0.13 * h), 0.25, 1) * front;
      if (control === 'mouthWidth') result.x = (x - this.mouth.x) * 0.15 * weight;
      else if (kind === 'skin') {
        const lip =
          falloff(ellipse(x - this.mouth.x, y - this.mouth.y, this.mouthWidth * 0.6, 0.055 * h), 0.15, 1) * front;
        result.y = (y - this.mouth.y) * 0.25 * lip;
        result.z = 0.009 * h * lip;
      }
    }
    // local-face-shape-v2: lids follow the globe's curvature; its shape stays spherical.
    // The eleven v1 fields above retain their coefficients and evaluation order.
    if (control === 'lipFullness' && kind === 'skin') {
      const weight =
        falloff(ellipse(x - this.mouth.x, y - this.mouth.y, this.mouthWidth * 0.7, 0.09 * h), 0.25, 1) * front;
      result.y = (y - this.mouth.y) * 0.55 * weight;
      result.z = 0.012 * h * weight;
    }
    if (
      control === 'eyeProjection' ||
      (kind === 'skin' && ['eyeRoundness', 'upperLidDrop', 'lidHood'].includes(control))
    ) {
      for (const [index, eye] of this.eyes.entries()) {
        const lid = this.lids[index]!,
          middleY = (lid.upper.y + lid.lower.y) * 0.5;
        const dx = x - eye.x,
          dy = y - middleY,
          w = this.eyeWidth;
        const weight = falloff(ellipse(dx, dy, w * 0.78, w * 0.7), 0.45, 1.3) * front;
        if (control === 'eyeProjection') {
          result.z += 0.008 * h * weight;
          continue;
        }
        if (control === 'lidHood') {
          const above = y - lid.upper.y;
          const fold = smooth(above / (0.025 * h)) * falloff(above / h, 0.045, 0.12);
          result.y -= 0.012 * h * fold * weight;
          result.z += 0.008 * h * fold * weight;
          continue;
        }
        const moveX = control === 'eyeRoundness' ? -0.08 * dx * weight : 0;
        const moveY =
          control === 'eyeRoundness'
            ? 0.22 * dy * weight
            : -0.055 * w * smooth(dy / Math.max(lid.upper.y - middleY, 0.01 * h)) * weight;
        const radius = w * 0.52;
        const depth = Math.sqrt(Math.max(radius * radius - dx * dx - (y - eye.y) ** 2, radius * radius * 0.25));
        result.x += moveX;
        result.y += moveY;
        result.z -= (dx * moveX + (y - eye.y) * moveY) / depth;
      }
    }
    if (kind === 'skin') {
      if (control === 'templeWidth') {
        const weight =
          falloff(ellipse(Math.abs(x) - 0.31 * h, y - (eyeY + 0.12 * h), 0.18 * h, 0.25 * h), 0.15, 1) * front;
        result.x = Math.sign(x) * HEAD_SHAPE.temple * h * weight;
      }
      if (control === 'cheekboneHeight')
        for (const cheek of this.cheeks) {
          result.y +=
            HEAD_SHAPE.cheekbone *
            h *
            falloff(ellipse(x - cheek.x, y - (cheek.y + 0.06 * h), 0.23 * h, 0.18 * h), 0.1, 1) *
            front;
        }
      if (control === 'chinWidth' || control === 'chinLength' || control === 'chinProjection') {
        const weight =
          falloff(ellipse(x - this.chin.x, y - (this.chin.y + 0.05 * h), 0.2 * h, 0.19 * h), 0.2, 1) * front;
        if (control === 'chinWidth') result.x = (x - this.chin.x) * HEAD_SHAPE.chinWidth * weight;
        if (control === 'chinLength') result.y = -HEAD_SHAPE.chinLength * h * weight;
        if (control === 'chinProjection') result.z = HEAD_SHAPE.chinProjection * h * weight;
      }
      if (control === 'noseProjection' || control === 'noseTip') {
        const weight =
          falloff(ellipse(x - this.nose.x, y - (this.nose.y + 0.025 * h), 0.12 * h, 0.19 * h), 0.15, 1) * front;
        if (control === 'noseProjection') result.z = HEAD_SHAPE.noseProjection * h * weight;
        else result.y = HEAD_SHAPE.noseTip * h * weight;
      }
    }
    return result;
  }
  /** Figer le neutre avant qu’un second déformeur touche les sommets. */
  captureNeutral() {
    this.capture();
  }
  private prepare() {
    if (this.prepared) return;
    this.preparation ??= this.prepareChunks();
    while (!this.prepared) this.preparation.next();
    this.preparation = null;
  }
  /** Préparer pendant le chargement de l'avatar en laissant le navigateur rendre. */
  async warmup() {
    if (this.prepared) return;
    this.preparation ??= this.prepareChunks();
    while (!this.prepared) {
      const start = performance.now();
      while (!this.prepared && performance.now() - start < 3) this.preparation.next();
      // Tâche postée : avant la présentation, la borne de 4 ms du minuteur faisait attendre plus que travailler.
      if (!this.prepared) await yieldForReplay('task');
    }
    this.preparation = null;
  }
  /** Comme `warmup()`, mais seulement pendant les temps morts : sert aux formes dont le neutre vient d'être figé. */
  async warmupIdle(cancelled: () => boolean) {
    const idle = typeof requestIdleCallback === 'function';
    while (!this.prepared && !cancelled()) {
      const deadline = await new Promise<number>(resolve =>
        idle
          ? requestIdleCallback(value => resolve(performance.now() + Math.min(3, value.timeRemaining())))
          : setTimeout(() => resolve(performance.now() + 2), 50),
      );
      if (this.prepared || cancelled()) return;
      this.preparation ??= this.prepareChunks();
      while (!this.prepared && performance.now() < deadline) this.preparation.next();
    }
    if (this.prepared) this.preparation = null;
  }
  /** Le neutre seul : positions, base et attributs de repos. Les champs s'en déduisent plus tard, à l'identique. */
  private capture() {
    if (this.captured) return;
    this.captured = true;
    this.root.updateMatrixWorld(true);
    this.bases = [];
    for (const mesh of this.meshes) {
      const geometry = mesh.geometry,
        positions = geometry.getAttribute('position');
      const matrix = new THREE.Matrix4().copy(this.root.matrixWorld).invert().multiply(mesh.matrixWorld);
      const point = new THREE.Vector3(),
        normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
      const normal = geometry.getAttribute('normal'),
        tangent = geometry.getAttribute('tangent');
      const basePosition = new Float32Array(positions.count * 3),
        baseNormal = new Float32Array(positions.count * 3);
      const baseTangent = tangent ? new Float32Array(positions.count * 4) : undefined;
      for (let i = 0; i < positions.count; i++) {
        point
          .fromBufferAttribute(positions, i)
          .applyMatrix4(matrix)
          .toArray(basePosition, i * 3);
        point
          .fromBufferAttribute(normal, i)
          .applyMatrix3(normalMatrix)
          .normalize()
          .toArray(baseNormal, i * 3);
        if (tangent && baseTangent) {
          point
            .set(tangent.getX(i), tangent.getY(i), tangent.getZ(i))
            .transformDirection(matrix)
            .toArray(baseTangent, i * 4);
          baseTangent[i * 4 + 3] = tangent.getW(i);
        }
      }
      // A separate rest copy permits an exact reset of every imported attribute.
      const rest = {
        position: new Float32Array(positions.array),
        normal: new Float32Array(normal.array),
        ...(tangent ? { tangent: new Float32Array(tangent.array) } : {}),
      };
      this.bases.push({ mesh, position: basePosition, normal: baseNormal, tangent: baseTangent, fields: [], rest });
    }
  }
  private *prepareChunks(): Generator<void> {
    if (this.prepared) return;
    this.capture();
    const epsilon = this.height * 0.0001;
    for (const { mesh, position: basePosition, fields } of this.bases) {
      const kind = this.kind(mesh),
        count = basePosition.length / 3;
      for (const { id } of ALL_FACE_CONTROLS) {
        const field = new Float32Array(count * 12);
        for (let i = 0; i < count; i++) {
          if ((i & 127) === 0) yield;
          const [x, y, z] = [basePosition[i * 3]!, basePosition[i * 3 + 1]!, basePosition[i * 3 + 2]!];
          const delta = this.displacement(id, x, y, z, kind),
            at = i * 12;
          field[at] = delta.x;
          field[at + 1] = delta.y;
          field[at + 2] = delta.z;
          for (let axis = 0; axis < 3; axis++) {
            const a = this.displacement(
              id,
              x + (axis === 0 ? epsilon : 0),
              y + (axis === 1 ? epsilon : 0),
              z + (axis === 2 ? epsilon : 0),
              kind,
            );
            const b = this.displacement(
              id,
              x - (axis === 0 ? epsilon : 0),
              y - (axis === 1 ? epsilon : 0),
              z - (axis === 2 ? epsilon : 0),
              kind,
            );
            a.sub(b).multiplyScalar(1 / (2 * epsilon));
            const j = at + 3 + axis * 3;
            field[j] = a.x;
            field[j + 1] = a.y;
            field[j + 2] = a.z;
          }
        }
        fields.push(field);
      }
    }
    this.prepared = true;
  }
  apply(source: FaceProfile) {
    const profile = parseFaceProfile(source);
    if (JSON.stringify(profile) === JSON.stringify(this.profile)) return;
    this.prepare();
    const active = ALL_FACE_CONTROLS.flatMap(({ id }, index) =>
      faceParameter(profile, id) === 0 ? [] : [{ index, weight: faceParameter(profile, id) }],
    );
    for (const basis of this.bases) {
      const { mesh } = basis,
        geometry = mesh.geometry,
        positions = geometry.getAttribute('position');
      const normals = geometry.getAttribute('normal'),
        tangents = geometry.getAttribute('tangent');
      const { rest } = basis;
      if (!active.length) {
        positions.array.set(rest.position);
        normals.array.set(rest.normal);
        if (tangents && rest.tangent) tangents.array.set(rest.tangent);
      } else {
        const toLocal = new THREE.Matrix4().copy(mesh.matrixWorld).invert().multiply(this.root.matrixWorld);
        const normalToLocal = new THREE.Matrix3().getNormalMatrix(toLocal),
          jacobian = new THREE.Matrix3(),
          inverse = new THREE.Matrix3();
        const point = new THREE.Vector3(),
          normal = new THREE.Vector3(),
          tangent = new THREE.Vector3();
        if (
          positions instanceof THREE.BufferAttribute &&
          normals instanceof THREE.BufferAttribute &&
          positions.array instanceof Float32Array &&
          normals.array instanceof Float32Array &&
          !positions.normalized &&
          !normals.normalized &&
          (!tangents ||
            (tangents instanceof THREE.BufferAttribute &&
              tangents.array instanceof Float32Array &&
              !tangents.normalized))
        ) {
          deformFaceBuffers(
            positions.array,
            normals.array,
            tangents ? (tangents.array as Float32Array) : null,
            basis,
            active,
            toLocal.elements,
            normalToLocal.elements,
          );
        } else
          for (let i = 0; i < positions.count; i++) {
            point.fromArray(basis.position, i * 3);
            jacobian.identity();
            for (const { index, weight } of active) {
              const field = basis.fields[index]!,
                offset = i * 12;
              point.x += field[offset]! * weight;
              point.y += field[offset + 1]! * weight;
              point.z += field[offset + 2]! * weight;
              for (let j = 0; j < 9; j++)
                jacobian.elements[j] = jacobian.elements[j]! + field[offset + 3 + j]! * weight;
            }
            point.applyMatrix4(toLocal);
            positions.setXYZ(i, point.x, point.y, point.z);
            inverse.copy(jacobian).invert().transpose();
            normal
              .fromArray(basis.normal, i * 3)
              .applyMatrix3(inverse)
              .applyMatrix3(normalToLocal)
              .normalize();
            normals.setXYZ(i, normal.x, normal.y, normal.z);
            if (tangents && basis.tangent) {
              tangent
                .fromArray(basis.tangent, i * 4)
                .applyMatrix3(jacobian)
                .transformDirection(toLocal);
              tangent.addScaledVector(normal, -tangent.dot(normal)).normalize();
              tangents.setXYZW(i, tangent.x, tangent.y, tangent.z, basis.tangent[i * 4 + 3]!);
            }
          }
      }
      positions.needsUpdate = true;
      normals.needsUpdate = true;
      if (tangents) tangents.needsUpdate = true;
      updateMorphBounds(geometry);
    }
    this.profile = profile;
  }
  get bytes() {
    return this.bases.reduce(
      (sum, basis) =>
        sum +
        basis.position.byteLength +
        basis.normal.byteLength +
        (basis.tangent?.byteLength ?? 0) +
        basis.rest.position.byteLength +
        basis.rest.normal.byteLength +
        (basis.rest.tangent?.byteLength ?? 0) +
        basis.fields.reduce((total, field) => total + field.byteLength, 0),
      0,
    );
  }
}
