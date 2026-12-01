import * as THREE from 'three/webgpu';
import { regionClassifier, type CanonicalFace } from '../../../packages/face-canonical/src/model';
import { pendantProbes, type ContactProbe } from './jewelry-collision';

/** lip-ring-fit-v1 : inclinaison rigide autour du perçage, sans déplacement de l'attache. */
export const LIP_RING_FIT = 'lip-ring-fit-v1';
export class LipRingFit {
  private indices: number[][] = [];
  private faces: { triangle: THREE.Triangle; box: THREE.Box3 }[] = [];
  private probes = new WeakMap<THREE.BufferGeometry, ContactProbe[]>();
  private revision = 0;
  private cache = new WeakMap<
    THREE.Mesh,
    {
      revision: number;
      position: THREE.Vector3;
      base: THREE.Quaternion;
      size: number;
      rotation: THREE.Quaternion;
      tilt: number | null;
    }
  >();
  constructor(
    private root: THREE.Object3D,
    private skin: THREE.Mesh,
    face: CanonicalFace,
  ) {
    const g = skin.geometry,
      uv = g.getAttribute('uv1'),
      index = g.index;
    if (!uv || !index) return;
    const classify = regionClassifier(face, 'p1-regions-v2'),
      upper = new Set<number>();
    const all: number[][] = [];
    for (let k = 0; k < index.count; k += 3) {
      const ids = [index.getX(k), index.getX(k + 1), index.getX(k + 2)];
      all.push(ids);
      const u = ids.reduce((sum, i) => sum + uv.getX(i), 0) / 3;
      const v = 1 - ids.reduce((sum, i) => sum + uv.getY(i), 0) / 3;
      if (classify({ u, v }) === 'upperLip') ids.forEach(i => upper.add(i));
    }
    // Une couronne de triangles voisins protège aussi le bord du masque anatomique.
    this.indices = all.filter(ids => ids.some(i => upper.has(i)));
    this.update();
  }
  update() {
    this.revision++;
    this.root.updateMatrixWorld(true);
    const matrix = this.root.matrixWorld.clone().invert().multiply(this.skin.matrixWorld),
      p = this.skin.geometry.getAttribute('position');
    this.faces = this.indices.map(ids => {
      const vertices = ids.map(i => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(matrix));
      return {
        triangle: new THREE.Triangle(vertices[0]!, vertices[1]!, vertices[2]!),
        box: new THREE.Box3().setFromPoints(vertices),
      };
    });
  }
  fit(mesh: THREE.Mesh) {
    const cached = this.cache.get(mesh);
    if (
      cached &&
      cached.revision === this.revision &&
      cached.position.equals(mesh.position) &&
      cached.base.equals(mesh.quaternion) &&
      cached.size === mesh.scale.x
    ) {
      mesh.quaternion.copy(cached.rotation);
      return cached.tilt;
    }
    let probes = this.probes.get(mesh.geometry);
    if (!probes) {
      probes = pendantProbes(mesh.geometry);
      this.probes.set(mesh.geometry, probes);
    }
    const base = mesh.quaternion.clone(),
      turn = new THREE.Quaternion(),
      axis = new THREE.Vector3(1, 0, 0);
    const save = (tilt: number | null) => {
      this.cache.set(mesh, {
        revision: this.revision,
        position: mesh.position.clone(),
        base,
        size: mesh.scale.x,
        rotation: mesh.quaternion.clone(),
        tilt,
      });
      return tilt;
    };
    const point = new THREE.Vector3(),
      closest = new THREE.Vector3(),
      matrix = new THREE.Matrix4();
    for (let degrees = 0; degrees <= 100; degrees++) {
      mesh.quaternion.copy(base).multiply(turn.setFromAxisAngle(axis, THREE.MathUtils.degToRad(degrees)));
      mesh.updateMatrix();
      matrix.copy(mesh.matrix);
      const clear = probes.every(probe => {
        point.copy(probe.centre).applyMatrix4(matrix);
        const radius = probe.radius * mesh.scale.x + 0.00025;
        return this.faces.every(({ triangle, box }) => {
          if (box.distanceToPoint(point) >= radius) return true;
          triangle.closestPointToPoint(point, closest);
          return closest.distanceToSquared(point) >= radius * radius;
        });
      });
      if (clear) return save(degrees);
    }
    // L'attache reste fixe même si un futur avatar n'offre aucune pose valide.
    mesh.quaternion.copy(base);
    return save(null);
  }
}
