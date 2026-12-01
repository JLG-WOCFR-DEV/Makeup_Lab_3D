import * as THREE from 'three/webgpu';

/** Attache UV0 native : les indices sont résolus pour CHAQUE GLB, jamais transférés entre visages. */
export class JewelryAnchor {
  readonly indices: [number, number, number];
  readonly weights: THREE.Vector3;
  private restInverse: THREE.Quaternion;
  private upWeights: THREE.Vector2;
  private toRoot: THREE.Matrix3 | null = null;
  readonly restNormal: THREE.Vector3;
  constructor(
    private root: THREE.Object3D,
    private skin: THREE.Mesh,
    readonly uv: readonly [number, number],
  ) {
    const geometry = skin.geometry,
      coords = geometry.getAttribute('uv'),
      index = geometry.index;
    if (!coords || !index) throw new Error('Attaches des bijoux : UV natifs absents.');
    let selected: [number, number, number] | undefined, weights: THREE.Vector3 | undefined;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2);
      const ax = coords.getX(a),
        ay = coords.getY(a),
        bx = coords.getX(b),
        by = coords.getY(b),
        cx = coords.getX(c),
        cy = coords.getY(c);
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(den) < 1e-14) continue;
      const x = ((by - cy) * (uv[0] - cx) + (cx - bx) * (uv[1] - cy)) / den;
      const y = ((cy - ay) * (uv[0] - cx) + (ax - cx) * (uv[1] - cy)) / den;
      if (Math.min(x, y, 1 - x - y) < -1e-6) continue;
      selected = [a, b, c];
      weights = new THREE.Vector3(x, y, 1 - x - y);
      break;
    }
    if (!selected || !weights) throw new Error('Attache de bijou absente de ce visage.');
    this.indices = selected;
    this.weights = weights;
    const { vertices, normal } = this.surface();
    this.restNormal = normal;
    const e1 = vertices[1]!.clone().sub(vertices[0]!),
      e2 = vertices[2]!.clone().sub(vertices[0]!);
    const a = e1.dot(e1),
      b = e1.dot(e2),
      c = e2.dot(e2),
      den = a * c - b * b;
    if (den <= 1e-22) throw new Error('Triangle d’attache dégénéré.');
    // Projection de la verticale sur le triangle neutre, puis transport par ses deux arêtes.
    this.upWeights = new THREE.Vector2((e1.y * c - e2.y * b) / den, (e2.y * a - e1.y * b) / den);
    if (this.upWeights.lengthSq() < 1e-10) this.upWeights.set(1, 0);
    this.restInverse = this.frame(vertices, normal).invert();
  }
  private surface() {
    this.root.updateMatrixWorld(true);
    const matrix = this.root.matrixWorld.clone().invert().multiply(this.skin.matrixWorld);
    const geometry = this.skin.geometry,
      positions = geometry.getAttribute('position'),
      normals = geometry.getAttribute('normal');
    const vertices = this.indices.map(id =>
      new THREE.Vector3().fromBufferAttribute(positions, id).applyMatrix4(matrix),
    );
    const normal = new THREE.Vector3();
    this.indices.forEach((id, i) =>
      normal.addScaledVector(new THREE.Vector3().fromBufferAttribute(normals, id), this.weights.getComponent(i)),
    );
    normal.applyMatrix3(new THREE.Matrix3().getNormalMatrix(matrix)).normalize();
    return { vertices, normal };
  }
  private frame(vertices: THREE.Vector3[], normal: THREE.Vector3) {
    const up = vertices[1]!
      .clone()
      .sub(vertices[0]!)
      .multiplyScalar(this.upWeights.x)
      .addScaledVector(vertices[2]!.clone().sub(vertices[0]!), this.upWeights.y);
    up.addScaledVector(normal, -up.dot(normal)).normalize();
    if (up.lengthSq() < 0.5) up.set(0, 0, 1).addScaledVector(normal, -normal.z).normalize();
    const right = new THREE.Vector3().crossVectors(up, normal).normalize();
    up.crossVectors(normal, right);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
  }
  /** Déplacement local des morphs du visage, sans refaire le repère ni l'ajustement des contacts. */
  motion(target: THREE.Vector3) {
    const rest = new THREE.Vector3(),
      posed = new THREE.Vector3(),
      positions = this.skin.geometry.getAttribute('position');
    this.toRoot ??= new THREE.Matrix3().setFromMatrix4(
      this.root.matrixWorld.clone().invert().multiply(this.skin.matrixWorld),
    );
    target.set(0, 0, 0);
    this.indices.forEach((id, i) => {
      this.skin.getVertexPosition(id, posed).sub(rest.fromBufferAttribute(positions, id));
      target.addScaledVector(posed, this.weights.getComponent(i));
    });
    return target.applyMatrix3(this.toRoot);
  }
  sample() {
    const { vertices, normal } = this.surface(),
      position = new THREE.Vector3();
    vertices.forEach((v, i) => position.addScaledVector(v, this.weights.getComponent(i)));
    return { position, normal, rotation: this.frame(vertices, normal).multiply(this.restInverse) };
  }
}
