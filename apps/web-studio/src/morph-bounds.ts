import * as THREE from 'three/webgpu';

const cache = new WeakMap<
  THREE.BufferGeometry,
  {
    attributes: THREE.BufferAttribute[];
    versions: number[];
    envelope: THREE.Vector3;
    absolute: THREE.Box3;
    base: THREE.Box3;
    ceiling: number;
  }
>();
/** Enveloppe conservative de tous les morphs signés [-1,1], mesurée une fois.
 * Seule la boîte des positions courantes est relue pendant les réglages. */
export function updateMorphBounds(geometry: THREE.BufferGeometry) {
  const morphs = (geometry.morphAttributes.position ?? []) as THREE.BufferAttribute[];
  let saved = cache.get(geometry);
  if (
    !saved ||
    saved.attributes.length !== morphs.length ||
    morphs.some((a, i) => a !== saved!.attributes[i] || a.version !== saved!.versions[i])
  ) {
    const envelope = new THREE.Vector3(),
      absolute = new THREE.Box3(),
      box = new THREE.Box3();
    for (const a of morphs) {
      box.setFromBufferAttribute(a);
      absolute.union(box);
      envelope.x += Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
      envelope.y += Math.max(Math.abs(box.min.y), Math.abs(box.max.y));
      envelope.z += Math.max(Math.abs(box.min.z), Math.abs(box.max.z));
    }
    saved = {
      attributes: [...morphs],
      versions: morphs.map(a => a.version),
      envelope,
      absolute,
      base: new THREE.Box3(),
      ceiling: saved?.ceiling ?? 1,
    };
    cache.set(geometry, saved);
  }
  // Three ne lit ici que count/getX/getY/getZ, communs aux attributs entrelacés.
  saved.base.setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
  applyBounds(geometry, saved);
}
function applyBounds(geometry: THREE.BufferGeometry, saved: NonNullable<ReturnType<typeof cache.get>>) {
  const box = (geometry.boundingBox ??= new THREE.Box3());
  box.copy(saved.base);
  if (geometry.morphTargetsRelative) {
    box.min.addScaledVector(saved.envelope, -saved.ceiling);
    box.max.addScaledVector(saved.envelope, saved.ceiling);
  } else if (saved.attributes.length) box.union(saved.absolute);
  box.getBoundingSphere((geometry.boundingSphere ??= new THREE.Sphere()));
}
/** Réserver les poids réels du rig (intensité et gain des paupières compris), sans
 * rescanner les sommets à chaque frame. La réservation ne rétrécit pas entre les poses. */
export function reserveMorphBounds(geometry: THREE.BufferGeometry, ceiling: number) {
  const previous = cache.get(geometry),
    morphs = (geometry.morphAttributes.position ?? []) as THREE.BufferAttribute[];
  if (
    !previous ||
    previous.attributes.length !== morphs.length ||
    morphs.some((a, i) => a !== previous.attributes[i] || a.version !== previous.versions[i])
  )
    updateMorphBounds(geometry);
  const saved = cache.get(geometry)!;
  if (ceiling <= saved.ceiling) return;
  saved.ceiling = ceiling;
  applyBounds(geometry, saved);
}
