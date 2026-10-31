import * as THREE from 'three/webgpu';
import { FACE_CONTROLS, neutralFaceProfile, parseFaceProfile, type FaceControl, type FaceProfile } from '../../../packages/domain/src/face-profile';

type SurfaceKind = 'skin' | 'eyes' | 'teeth';
interface Basis {
  mesh: THREE.Mesh; kind: SurfaceKind; position: Float32Array; normal: Float32Array; tangent?: Float32Array;
  /** Per control, built on its first use: displacement and Jacobian (12 floats per vertex). */
  fields: (Float32Array | undefined)[];
  rest: { position: Float32Array; normal: Float32Array; tangent?: Float32Array };
}
type Anchor = (id: number) => THREE.Vector3;
const smooth = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
const falloff = (distance: number, inner: number, outer: number) => 1 - smooth((distance - inner) / (outer - inner));
const ellipse = (x: number, y: number, rx: number, ry: number) => Math.hypot(x / rx, y / ry);
/** Gain of each local-face-shape-v2 field at ±1 (fraction of the face height, or of the local offset). */
const V2_FIELDS = { browLift: .022, noseBridge: .55, noseHump: .02, noseTip: .35, noseTipLift: .2, nostrilWidth: .25,
  upperLip: .35, lowerLip: .4, lipProjection: .025, mouthCorners: .02 } as const;
/** Forward push of a lip body at full upper/lower lip volume, as a fraction of the face height. */
const LIP_FORWARD = .02;

/** Symmetric, bounded blend fields in root coordinates (local-face-shape-v2: the v1 fields, unchanged, and ten more). UVs and indices never change.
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
  /** local-face-shape-v2 landmarks: nasal dorsum and tip, alae, lip bodies, brows. */
  private nasion: THREE.Vector3;
  private tip: THREE.Vector3;
  private subnasale: THREE.Vector3;
  private alae: THREE.Vector3[];
  private stomion: THREE.Vector3;
  private upperLipCentre: THREE.Vector3;
  private lowerLipCentre: THREE.Vector3;
  private lipTop: THREE.Vector3;
  private lipBottom: THREE.Vector3;
  private corners: THREE.Vector3[];
  private browCentres: THREE.Vector3[];
  /** `globes` (default: the eye meshes among `meshes`) centre the eye fields, so that copies of the shape on
   * other meshes (brows, lashes) move exactly like the lids. */
  constructor(private root: THREE.Object3D, private meshes: THREE.Mesh[], anchor: Anchor, globes = meshes.filter(mesh => FaceShape.surface(mesh) === 'eyes')) {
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
    const mid = (a: number, b: number) => anchor(a).add(anchor(b)).multiplyScalar(.5);
    this.nasion = anchor(168); this.tip = mid(4, 1); this.subnasale = anchor(2);
    this.alae = [mid(129, 102), mid(358, 331)];
    this.stomion = mid(13, 14); this.corners = corners;
    this.lipTop = anchor(0); this.lipBottom = anchor(17);
    this.upperLipCentre = this.lipTop.clone().add(this.stomion).multiplyScalar(.5);
    this.lowerLipCentre = this.lipBottom.clone().add(this.stomion).multiplyScalar(.5);
    this.browCentres = [[105, 66, 52, 65], [334, 296, 282, 295]].map(ids => ids.reduce((sum, id) => sum.add(anchor(id)), new THREE.Vector3()).multiplyScalar(1 / ids.length));
    // The same field moves eyelids and eyeballs. Centre the local scaling on the
    // actual globe, so eye-size does not pull the eye out of its socket.
    for (const eye of this.eyes) {
      const bounds = new THREE.Box3();
      for (const mesh of globes) {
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
  private kind(mesh: THREE.Mesh): SurfaceKind { return FaceShape.surface(mesh); }
  private static surface(mesh: THREE.Mesh): SurfaceKind {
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
    if (control in V2_FIELDS) this.v2(control as keyof typeof V2_FIELDS, x, y, z, kind, front, eyeY, result);
    return result;
  }
  /** local-face-shape-v2. Positive values add width, volume or height, like the v1 controls. */
  private v2(control: keyof typeof V2_FIELDS, x: number, y: number, z: number, kind: SurfaceKind, front: number, eyeY: number, result: THREE.Vector3) {
    const h = this.height, k = V2_FIELDS[control], cx = this.nose.x;
    // Nasal dorsum: s = 0 at the tip, 1 at the nasion; the lateral falloff ends before the inner canthi.
    const s = (y - this.tip.y) / (this.nasion.y - this.tip.y), side = Math.abs(x - cx);
    if (control === 'noseBridge' || control === 'noseHump') {
      if (kind !== 'skin') return;
      const band = smooth((s - .05) / .25) * (1 - smooth((s - .95) / .3));
      if (control === 'noseBridge') result.x = (x - cx) * k * band * falloff(side, .02 * h, .075 * h) * front;
      else result.z = k * h * falloff(Math.abs(s - .5), .12, .5) * falloff(side, .015 * h, .06 * h) * front;
    }
    // Tip lobule: only its front part, ahead of the alae.
    const lobule = (rx: number, ry: number, depth: number) => falloff(ellipse(x - cx, y - this.tip.y, rx * h, ry * h), .2, 1)
      * smooth((z - (this.tip.z - depth * h)) / (.04 * h)) * front;
    if (control === 'noseTip' && kind === 'skin') {
      const weight = lobule(.07, .06, .09);
      result.x = (x - cx) * k * weight; result.y = (y - this.tip.y) * k * .4 * weight;
    }
    if (control === 'noseTipLift' && kind === 'skin') {
      // A small rotation of the lobule and columella about the alar base (pivot behind the subnasale).
      const angle = k * lobule(.085, .085, .11), py = this.subnasale.y, pz = (this.alae[0]!.z + this.alae[1]!.z) / 2;
      result.y = angle * (z - pz); result.z = -angle * (y - py);
    }
    if (control === 'nostrilWidth' && kind === 'skin') for (const ala of this.alae)
      result.x += (x - cx) * k * falloff(ellipse(x - ala.x, y - ala.y, .08 * h, .075 * h), 0, 1) * front;
    if ((control === 'upperLip' || control === 'lowerLip' || control === 'lipProjection' || control === 'mouthCorners') && kind === 'skin') {
      // Upper and lower lips part at the stomion through a smooth band: coincident points move together.
      const upper = smooth((y - this.stomion.y) / (.02 * h) + .5);
      if (control === 'upperLip' || control === 'lowerLip') {
        const top = control === 'upperLip', centre = top ? this.upperLipCentre : this.lowerLipCentre;
        const weight = falloff(ellipse(x - this.mouth.x, y - centre.y, this.mouthWidth * .58, .05 * h), .2, 1) * (top ? upper : 1 - upper) * front;
        // The vermilion border moves out by k × lip height; the skin beyond it (philtrum up to the subnasale,
        // or 7 % of the face below the lower lip) absorbs the move, so that nothing folds.
        const border = top ? this.lipTop.y : this.lipBottom.y, height = Math.abs(border - this.stomion.y);
        const out = top ? y - this.stomion.y : this.stomion.y - y, beyond = top ? y - border : border - y;
        const span = top ? this.subnasale.y - border : .07 * h;
        const lateral = falloff(Math.abs(x - this.mouth.x) / (this.mouthWidth * .6), .3, 1) * front;
        result.y = (top ? 1 : -1) * k * height * smooth(out / height) * (1 - smooth(beyond / span)) * lateral;
        result.z = LIP_FORWARD * h * weight;
      } else if (control === 'lipProjection') {
        result.z = k * h * falloff(ellipse(x - this.mouth.x, y - this.stomion.y, this.mouthWidth * .62, .075 * h), .2, 1) * front;
      } else for (const corner of this.corners) result.y += k * h * falloff(ellipse(x - corner.x, y - corner.y, .07 * h, .06 * h), .1, 1) * front;
    }
    if (control === 'browLift' && kind === 'skin') {
      // Lid guard: nothing moves within 4.5 % of the face height above the eye line (lids, lashes, globes).
      const guard = smooth((y - (eyeY + .045 * h)) / (.05 * h));
      for (const brow of this.browCentres) {
        const tail = .75 + .35 * smooth((side - .1 * h) / (.15 * h));
        result.y += k * h * tail * falloff(ellipse(x - brow.x, y - (brow.y + .01 * h), .17 * h, .085 * h), .3, 1) * guard * front;
      }
    }
  }
  private prepare() {
    if (this.prepared) return;
    this.root.updateMatrixWorld(true);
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
      // A separate rest copy permits an exact reset of every imported attribute.
      const rest = { position: new Float32Array(positions.array), normal: new Float32Array(normal.array), ...(tangent ? { tangent: new Float32Array(tangent.array) } : {}) };
      return { mesh, kind: this.kind(mesh), position: basePosition, normal: baseNormal, tangent: baseTangent, fields: FACE_CONTROLS.map(() => undefined), rest };
    });
    this.prepared = true;
  }
  /** Same field, bit for bit, whether built at preparation or on first use. */
  private field(basis: Basis, index: number) {
    const cached = basis.fields[index];
    if (cached) return cached;
    const id = FACE_CONTROLS[index]!.id, { kind, position } = basis, count = position.length / 3, epsilon = this.height * .0001;
    const field = new Float32Array(count * 12);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!];
      const delta = this.displacement(id, x, y, z, kind); delta.toArray(field, i * 12);
      for (let axis = 0; axis < 3; axis++) {
        const a = this.displacement(id, x + (axis === 0 ? epsilon : 0), y + (axis === 1 ? epsilon : 0), z + (axis === 2 ? epsilon : 0), kind);
        const b = this.displacement(id, x - (axis === 0 ? epsilon : 0), y - (axis === 1 ? epsilon : 0), z - (axis === 2 ? epsilon : 0), kind);
        a.sub(b).multiplyScalar(1 / (2 * epsilon)).toArray(field, i * 12 + 3 + axis * 3);
      }
    }
    return basis.fields[index] = field;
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
        const fields = active.map(({ index, weight }) => ({ field: this.field(basis, index), weight }));
        for (let i = 0; i < positions.count; i++) {
          point.fromArray(basis.position, i * 3); jacobian.identity();
          for (const { field, weight } of fields) {
            const offset = i * 12;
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
  get bytes() { return this.bases.reduce((sum, basis) => sum + basis.position.byteLength + basis.normal.byteLength + (basis.tangent?.byteLength ?? 0) + basis.rest.position.byteLength + basis.rest.normal.byteLength + (basis.rest.tangent?.byteLength ?? 0) + basis.fields.reduce((total, field) => total + (field?.byteLength ?? 0), 0), 0); }
}
