import * as THREE from 'three/webgpu';
import { FACE_CONTROLS, neutralFaceProfile, parseFaceProfile, type FaceControl, type FaceProfile } from '../../../packages/domain/src/face-profile';

type SurfaceKind = 'skin' | 'eyes' | 'teeth';
interface Basis {
  mesh: THREE.Mesh; position: Float32Array; normal: Float32Array; tangent?: Float32Array; fields: Float32Array[];
  rest: { position: Float32Array; normal: Float32Array; tangent?: Float32Array };
}
type Anchor = (id: number) => THREE.Vector3;
const smooth = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
const falloff = (distance: number, inner: number, outer: number) => 1 - smooth((distance - inner) / (outer - inner));
const ellipse = (x: number, y: number, rx: number, ry: number) => Math.hypot(x / rx, y / ry);

/** Symmetric, bounded blend fields in root coordinates. UVs and indices never change.
 * Normals use the inverse-transpose Jacobian; tangents use its forward transform.
 * This retains imported smoothing and tangent handedness at UV seams.
 */
export class FaceShape {
  private bases: Basis[] = [];
  private profile = neutralFaceProfile();
  private prepared = false;
  readonly height: number;
  private top: THREE.Vector3;
  private chin: THREE.Vector3;
  private mouth: THREE.Vector3;
  private nose: THREE.Vector3;
  private eyes: THREE.Vector3[];
  private eyeWidth: number;
  private mouthWidth: number;
  private cheeks: THREE.Vector3[];
  constructor(private root: THREE.Object3D, private meshes: THREE.Mesh[], anchor: Anchor) {
    this.top = anchor(10); this.chin = anchor(152);
    this.height = this.top.y - this.chin.y;
    if (!(this.height > 0)) throw new Error('Repères de morphologie incompatibles.');
    const outer = [anchor(33), anchor(263)], inner = [anchor(133), anchor(362)];
    this.eyes = outer.map((point, i) => point.clone().add(inner[i]!).multiplyScalar(.5));
    this.eyeWidth = outer[0]!.distanceTo(inner[0]!);
    const corners = [anchor(61), anchor(291)];
    this.mouth = corners[0]!.clone().add(corners[1]!).multiplyScalar(.5);
    this.mouthWidth = corners[0]!.distanceTo(corners[1]!);
    this.nose = anchor(1); this.cheeks = [anchor(123), anchor(352)];
    // The same field moves eyelids and eyeballs. Centre the local scaling on the
    // actual globe, so eye-size does not pull the eye out of its socket.
    for (const eye of this.eyes) {
      const bounds = new THREE.Box3();
      for (const mesh of meshes.filter(mesh => this.kind(mesh) === 'eyes')) {
        const matrix = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
        const positions = mesh.geometry.getAttribute('position'), point = new THREE.Vector3();
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i).applyMatrix4(matrix);
          if (Math.sign(point.x) === Math.sign(eye.x)) bounds.expandByPoint(point);
        }
      }
      if (!bounds.isEmpty()) bounds.getCenter(eye);
    }
  }
  private kind(mesh: THREE.Mesh): SurfaceKind {
    const material = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    return material.userData.makeupSurface === 'eyes' ? 'eyes' : material.userData.makeupSurface === 'teeth' ? 'teeth' : 'skin';
  }
  private displacement(control: FaceControl, x: number, y: number, z: number, kind: SurfaceKind) {
    const h = this.height, eyeY = (this.eyes[0]!.y + this.eyes[1]!.y) / 2;
    const front = kind === 'eyes' || kind === 'teeth' ? 1 : smooth((z - (this.eyes[0]!.z - .22 * h)) / (.14 * h));
    const head = falloff(Math.abs(y - (eyeY - .15 * h)) / h, .32, .62) * front;
    const result = new THREE.Vector3();
    if (control === 'faceWidth') result.x = x * .09 * head;
    if (control === 'faceLength') result.y = (y - eyeY) * .10 * head;
    if (control === 'jawWidth') result.x = x * .14 * falloff(Math.abs(y - (this.chin.y + .12 * h)) / h, .08, .33) * head;
    if (control === 'cheekVolume' && kind === 'skin') {
      for (const cheek of this.cheeks) result.z += .025 * h * falloff(ellipse(x - cheek.x, y - cheek.y, .23 * h, .17 * h), .1, 1) * front;
    }
    if (control === 'eyeSize' || control === 'eyeSpacing' || control === 'eyeTilt') for (const eye of this.eyes) {
      const dx = x - eye.x, dy = y - eye.y;
      const weight = falloff(ellipse(dx, dy, this.eyeWidth * 1.08, this.eyeWidth * .85), .70, 1.45) * front;
      if (control === 'eyeSize') result.addScaledVector(new THREE.Vector3(dx, dy, z - eye.z), .12 * weight);
      if (control === 'eyeSpacing') result.x += Math.sign(eye.x) * .018 * h * weight;
      if (control === 'eyeTilt') { result.x -= Math.sign(eye.x) * dy * .07 * weight; result.y += Math.sign(eye.x) * dx * .07 * weight; }
    }
    if (control === 'noseWidth' || control === 'noseLength') {
      const weight = falloff(ellipse(x - this.nose.x, y - (this.nose.y + .045 * h), .13 * h, .22 * h), .15, 1) * front;
      if (control === 'noseWidth') result.x = (x - this.nose.x) * .18 * weight;
      else result.y = -.025 * h * weight;
    }
    if (control === 'mouthWidth' || control === 'lipVolume') {
      const weight = falloff(ellipse(x - this.mouth.x, y - this.mouth.y, this.mouthWidth * .85, .13 * h), .25, 1) * front;
      if (control === 'mouthWidth') result.x = (x - this.mouth.x) * .15 * weight;
      else if (kind === 'skin') {
        const lip = falloff(ellipse(x - this.mouth.x, y - this.mouth.y, this.mouthWidth * .60, .055 * h), .15, 1) * front;
        result.y = (y - this.mouth.y) * .25 * lip; result.z = .009 * h * lip;
      }
    }
    return result;
  }
  private prepare() {
    if (this.prepared) return;
    this.root.updateMatrixWorld(true);
    const epsilon = this.height * .0001;
    this.bases = this.meshes.map(mesh => {
      const geometry = mesh.geometry, positions = geometry.getAttribute('position');
      const matrix = new THREE.Matrix4().copy(this.root.matrixWorld).invert().multiply(mesh.matrixWorld);
      const point = new THREE.Vector3(), normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
      const normal = geometry.getAttribute('normal'), tangent = geometry.getAttribute('tangent');
      const basePosition = new Float32Array(positions.count * 3), baseNormal = new Float32Array(positions.count * 3);
      const baseTangent = tangent ? new Float32Array(positions.count * 4) : undefined;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(matrix).toArray(basePosition, i * 3);
        point.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize().toArray(baseNormal, i * 3);
        if (tangent && baseTangent) { point.set(tangent.getX(i), tangent.getY(i), tangent.getZ(i)).transformDirection(matrix).toArray(baseTangent, i * 4); baseTangent[i * 4 + 3] = tangent.getW(i); }
      }
      const kind = this.kind(mesh);
      const fields = FACE_CONTROLS.map(({ id }) => {
        const field = new Float32Array(positions.count * 12);
        for (let i = 0; i < positions.count; i++) {
          const [x, y, z] = [basePosition[i * 3]!, basePosition[i * 3 + 1]!, basePosition[i * 3 + 2]!];
          const delta = this.displacement(id, x, y, z, kind); delta.toArray(field, i * 12);
          for (let axis = 0; axis < 3; axis++) {
            const a = this.displacement(id, x + (axis === 0 ? epsilon : 0), y + (axis === 1 ? epsilon : 0), z + (axis === 2 ? epsilon : 0), kind);
            const b = this.displacement(id, x - (axis === 0 ? epsilon : 0), y - (axis === 1 ? epsilon : 0), z - (axis === 2 ? epsilon : 0), kind);
            a.sub(b).multiplyScalar(1 / (2 * epsilon)).toArray(field, i * 12 + 3 + axis * 3);
          }
        }
        return field;
      });
      // A separate rest copy permits an exact reset of every imported attribute.
      const rest = { position: new Float32Array(positions.array), normal: new Float32Array(normal.array), ...(tangent ? { tangent: new Float32Array(tangent.array) } : {}) };
      return { mesh, position: basePosition, normal: baseNormal, tangent: baseTangent, fields, rest };
    });
    this.prepared = true;
  }
  apply(source: FaceProfile) {
    const profile = parseFaceProfile(source);
    if (JSON.stringify(profile) === JSON.stringify(this.profile)) return;
    this.prepare();
    const active = FACE_CONTROLS.flatMap(({ id }, index) => profile.parameters[id] === 0 ? [] : [{ index, weight: profile.parameters[id] }]);
    for (const basis of this.bases) {
      const { mesh } = basis, geometry = mesh.geometry, positions = geometry.getAttribute('position');
      const normals = geometry.getAttribute('normal'), tangents = geometry.getAttribute('tangent');
      const { rest } = basis;
      if (!active.length) {
        positions.array.set(rest.position); normals.array.set(rest.normal); if (tangents && rest.tangent) tangents.array.set(rest.tangent);
      } else {
        const toLocal = new THREE.Matrix4().copy(mesh.matrixWorld).invert().multiply(this.root.matrixWorld);
        const normalToLocal = new THREE.Matrix3().getNormalMatrix(toLocal), jacobian = new THREE.Matrix3(), inverse = new THREE.Matrix3();
        const point = new THREE.Vector3(), normal = new THREE.Vector3(), tangent = new THREE.Vector3();
        for (let i = 0; i < positions.count; i++) {
          point.fromArray(basis.position, i * 3); jacobian.identity();
          for (const { index, weight } of active) {
            const field = basis.fields[index]!, offset = i * 12;
            point.x += field[offset]! * weight; point.y += field[offset + 1]! * weight; point.z += field[offset + 2]! * weight;
            for (let j = 0; j < 9; j++) jacobian.elements[j] = jacobian.elements[j]! + field[offset + 3 + j]! * weight;
          }
          point.applyMatrix4(toLocal); positions.setXYZ(i, point.x, point.y, point.z);
          inverse.copy(jacobian).invert().transpose();
          normal.fromArray(basis.normal, i * 3).applyMatrix3(inverse).applyMatrix3(normalToLocal).normalize(); normals.setXYZ(i, normal.x, normal.y, normal.z);
          if (tangents && basis.tangent) {
            tangent.fromArray(basis.tangent, i * 4).applyMatrix3(jacobian).transformDirection(toLocal);
            tangent.addScaledVector(normal, -tangent.dot(normal)).normalize(); tangents.setXYZW(i, tangent.x, tangent.y, tangent.z, basis.tangent[i * 4 + 3]!);
          }
        }
      }
      positions.needsUpdate = true; normals.needsUpdate = true; if (tangents) tangents.needsUpdate = true;
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    }
    this.profile = profile;
  }
  get bytes() { return this.bases.reduce((sum, basis) => sum + basis.position.byteLength + basis.normal.byteLength + (basis.tangent?.byteLength ?? 0) + basis.rest.position.byteLength + basis.rest.normal.byteLength + (basis.rest.tangent?.byteLength ?? 0) + basis.fields.reduce((total, field) => total + field.byteLength, 0), 0); }
}
