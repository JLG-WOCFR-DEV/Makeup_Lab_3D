import * as THREE from 'three/webgpu';
import { createBrushModel, disposeBrushModel } from './brush-model';
import { brushPreset } from './brush-presets';

/** Présence visuelle seulement. Ni collision, ni ombre, ni donnée de MakeupLook. */
export class LiveBrush {
  readonly root = new THREE.Group();
  private model: THREE.Group | null = null;
  private id?: string;
  constructor() {
    this.root.name = 'Applicateur semi-transparent';
    this.root.visible = false;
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
    // Recaler la pointe à l'origine, indépendante du centrage de la visionneuse.
    this.model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(this.model);
    this.model.position.y -= bounds.max.y;
    this.model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = false;
      object.receiveShadow = false;
      object.raycast = () => {};
      object.renderOrder = 9;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        material.transparent = true;
        material.opacity = object instanceof THREE.InstancedMesh ? 0.22 : 0.42;
        material.depthWrite = false;
      }
    });
    this.root.add(this.model);
  }
  place(cursor: THREE.Mesh, camera: THREE.Camera) {
    if (!this.model || !cursor.visible) {
      this.root.visible = false;
      return;
    }
    const x = new THREE.Vector3(),
      y = new THREE.Vector3(),
      normal = new THREE.Vector3();
    cursor.matrix.extractBasis(x, y, normal);
    normal.normalize();
    const tip = new THREE.Vector3().setFromMatrixPosition(cursor.matrix);
    const screenRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    // Le manche sort vers la droite de l'écran ; la pointe reste sur l'empreinte.
    const out = normal.clone().multiplyScalar(0.84).addScaledVector(screenRight, 0.54).normalize();
    const axisY = out.negate(),
      axisX = x.normalize().addScaledVector(axisY, -x.dot(axisY)).normalize();
    if (axisX.lengthSq() < 0.001) axisX.crossVectors(new THREE.Vector3(0, 1, 0), axisY).normalize();
    const axisZ = new THREE.Vector3().crossVectors(axisX, axisY).normalize();
    this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(axisX, axisY, axisZ));
    const preset = brushPreset(this.id!)!;
    const radius = new THREE.Vector3().setFromMatrixColumn(cursor.matrix, 0).length();
    this.root.scale.setScalar(THREE.MathUtils.clamp(radius / Math.max(0.12, preset.width), 0.35, 2.8));
    this.root.position.copy(tip);
    this.root.visible = true;
  }
  dispose() {
    if (this.model) disposeBrushModel(this.model);
    this.root.removeFromParent();
  }
}
