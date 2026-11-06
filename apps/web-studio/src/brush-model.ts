import * as THREE from 'three';
import type { BrushPreset } from './brush-presets';

/** Géométries originales procédurales. Aucune image ni asset externe. Dimensions d’aperçu uniquement. */
export function createBrushModel(preset: BrushPreset): THREE.Group {
  const group = new THREE.Group(); group.name = preset.label;
  const lacquer = new THREE.MeshStandardMaterial({ color: '#352e31', roughness: .3, metalness: .12 });
  const metal = new THREE.MeshStandardMaterial({ color: '#b5a092', roughness: .27, metalness: .85 });
  const ringMaterial = new THREE.MeshStandardMaterial({ color: '#514541', roughness: .32, metalness: .65 });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number, scale?: THREE.Vector3) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.y = y;
    if (scale) mesh.scale.copy(scale); group.add(mesh); return mesh;
  };
  if (preset.shape === 'pencil') {
    const wood = new THREE.MeshStandardMaterial({ color: '#c69b71', roughness: .76 });
    const lead = new THREE.MeshStandardMaterial({ color: '#4c3529', roughness: .62 });
    add(new THREE.CylinderGeometry(.105, .105, 2.6, 6), lacquer, -.12);
    add(new THREE.CylinderGeometry(.026, .105, .36, 6), wood, 1.36);
    add(new THREE.ConeGeometry(.026, .16, 12), lead, 1.62);
    add(new THREE.CylinderGeometry(.108, .108, .12, 6), ringMaterial, -1.39);
    metal.dispose();
    return group;
  }
  if (preset.shape === 'sponge') {
    const profile = [[0, -.9], [.25, -.84], [.46, -.65], [.56, -.35], [.56, -.05], [.48, .3], [.32, .64], [.12, .93], [0, 1.06]].map(([x, y]) => new THREE.Vector2(x!, y!));
    const geometry = new THREE.LatheGeometry(profile, 80);
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const pore = 1 + .004 * Math.sin(x * 263 + y * 173) * Math.cos(z * 211 - y * 191);
      positions.setXYZ(i, x * pore, y, z * pore);
    }
    geometry.computeVertexNormals();
    add(geometry, new THREE.MeshStandardMaterial({ color: '#bb7d86', roughness: .96 }), 0);
    lacquer.dispose(); metal.dispose(); ringMaterial.dispose();
    return group;
  }
  const { width, depth, length, handle } = preset;
  const radius = Math.max(.065, Math.min(.12, width * .48));
  const bottom = -1.7 * handle;
  const profile = [[0, bottom], [radius * .55, bottom + .025], [radius * .85, bottom + .15], [radius, -.5 * handle], [radius * .85, .32], [0, .32]].map(([x, y]) => new THREE.Vector2(x!, y!));
  add(new THREE.LatheGeometry(profile, 48), lacquer, 0);
  // La virole s’évase vers les fibres ; la section aplatie reste visible de profil.
  add(new THREE.CylinderGeometry(width, radius * .85, .46, 48), metal, .5, new THREE.Vector3(1, 1, depth / width));
  for (const y of [.29, .34]) add(new THREE.TorusGeometry(radius * .9, .012, 8, 48), ringMaterial, y).rotation.x = Math.PI / 2;
  const startY = .73;
  const fiberMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .86 });
  const fiberCount = preset.shape === 'spoolie' ? 420 : 620, segments = 4;
  const fibers = new THREE.InstancedMesh(new THREE.CylinderGeometry(.65, 1, 1, 5), fiberMaterial, fiberCount * segments);
  fibers.name = 'Fibres individuelles';
  const matrix = new THREE.Matrix4(), orientation = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), delta = new THREE.Vector3(), midpoint = new THREE.Vector3();
  const tint = new THREE.Color();
  const random = (i: number) => { const n = Math.sin(i * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
  for (let i = 0; i < fiberCount; i++) {
    const theta = i * 2.39996323, r = Math.sqrt((i + .5) / fiberCount), x = Math.cos(theta) * r, z = Math.sin(theta) * r;
    const jitter = .94 + random(i) * .06;
    const point = (t: number, out: THREE.Vector3) => {
      if (preset.shape === 'spoolie') {
        const angle = i * .43, height = (i / fiberCount) * length;
        return out.set(Math.cos(angle) * (.018 + t * width * jitter), startY + height + .035 * t, Math.sin(angle) * (.018 + t * depth * jitter));
      }
      let spread = 1 + .15 * t, rise = length * (1 - .35 * r * r);
      if (preset.shape === 'flat') rise = length * (1 - .23 * x * x);
      if (preset.shape === 'angled') rise = length * (.8 + x * .3);
      if (preset.shape === 'point') { spread = 1 - .96 * t; rise = length * (1 - .12 * r); }
      if (preset.shape === 'fan') { spread = 1 + 2.25 * t * t; rise = length * (1 - .38 * x * x); }
      return out.set(x * width * spread, startY + rise * t * jitter, z * depth * (preset.shape === 'point' ? spread : 1 + .12 * t));
    };
    for (let s = 0; s < segments; s++) {
      point(s / segments, a); point((s + 1) / segments, b); delta.subVectors(b, a);
      orientation.setFromUnitVectors(up, delta.clone().normalize()); midpoint.addVectors(a, b).multiplyScalar(.5);
      const thickness = (preset.shape === 'spoolie' ? .004 : Math.max(.0025, width * .023)) * (1 - s * .13);
      matrix.compose(midpoint, orientation, new THREE.Vector3(thickness, delta.length(), thickness));
      const n = i * segments + s; fibers.setMatrixAt(n, matrix);
      tint.set(preset.shape === 'spoolie' ? '#30292c' : '#504037').lerp(new THREE.Color('#dbc6a9'), (s / segments) * .82 + random(i) * .15);
      fibers.setColorAt(n, tint);
    }
  }
  fibers.computeBoundingSphere(); group.add(fibers);
  if (preset.shape === 'spoolie') add(new THREE.CylinderGeometry(.018, .018, length + .06, 12), metal, startY + length / 2);
  // Centrage commun pour comparer les profils à une échelle stable.
  group.position.y = -(bottom + startY + length) / 2;
  return group;
}

export function disposeBrushModel(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    if (object instanceof THREE.InstancedMesh) object.dispose();
  });
  geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
}
