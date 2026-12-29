import * as THREE from 'three/webgpu';
import { FACE_GEMS } from '../../../packages/domain/src/makeup-fx';
import type { FaceGem, FaceGemKind } from '../../../packages/domain/src';
import { anchorPoint, surfacePaintAnchor, type PaintAnchor } from './surface-picking';

/**
 * face-gems-v1 : strass, perles, étoiles et cœurs posés sur la peau. Le look ne garde que les coordonnées de peinture
 * de chaque gemme ; ici elles sont résolues une fois par maillage en un triangle de peau et des poids barycentriques.
 * À chaque image, la position et la normale suivent les sommets déformés (`getVertexPosition` : morphologie, visage
 * vivant), donc la gemme reste collée à la peau affichée. Un `InstancedMesh` par forme, enfant de la peau : pas
 * d'attribut, de texture ni de matériau ajouté à la peau ; aucun objet n'existe tant que l'étude n'a pas de gemme.
 */
export const FACE_GEM_RENDER = {
  model: 'face-gems-v1',
  /** Décollement du dos de la gemme au-dessus de la peau, contre le z-fighting (m). */
  lift: 0.00005,
  /** Capacité initiale de chaque forme ; doublée au besoin jusqu'à `MAKEUP_FX.maxGems`. */
  capacity: 16,
} as const;

/** Géométries unitaires (diamètre 1, dos dans le plan y = 0, épaisseur vers +y). */
function gemGeometry(kind: FaceGemKind): THREE.BufferGeometry {
  if (kind === 'crystal') {
    // Taille brillant simplifiée : culasse plate collée, couronne à huit facettes, table.
    const profile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.5, 0),
      new THREE.Vector2(0.5, 0.08),
      new THREE.Vector2(0.3, 0.3),
      new THREE.Vector2(0, 0.3),
    ];
    return new THREE.LatheGeometry(profile, 8).toNonIndexed();
  }
  if (kind === 'pearl') {
    const sphere = new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    sphere.scale(1, 0.85, 1);
    return sphere;
  }
  const outline: [number, number][] = [];
  if (kind === 'star')
    for (let i = 0; i < 10; i++) {
      const angle = Math.PI / 2 + (i * Math.PI) / 5,
        radius = i % 2 ? 0.21 : 0.5;
      outline.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
    }
  else {
    // Cœur : six courbes de Bézier cubiques, dix segments chacune, dans le sens trigonométrique.
    const curves = [
      [0, -0.42, 0.08, -0.32, 0.5, -0.06, 0.5, 0.16],
      [0.5, 0.16, 0.5, 0.36, 0.36, 0.46, 0.24, 0.46],
      [0.24, 0.46, 0.12, 0.46, 0.03, 0.38, 0, 0.28],
      [0, 0.28, -0.03, 0.38, -0.12, 0.46, -0.24, 0.46],
      [-0.24, 0.46, -0.36, 0.46, -0.5, 0.36, -0.5, 0.16],
      [-0.5, 0.16, -0.5, -0.06, -0.08, -0.32, 0, -0.42],
    ];
    for (const c of curves)
      for (let i = 0; i < 10; i++) {
        const t = i / 10,
          s = 1 - t;
        const w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
        outline.push([
          w[0]! * c[0]! + w[1]! * c[2]! + w[2]! * c[4]! + w[3]! * c[6]!,
          w[0]! * c[1]! + w[1]! * c[3]! + w[2]! * c[5]! + w[3]! * c[7]!,
        ]);
      }
  }
  return extrudeOutline(outline, kind === 'star' ? [0, 0] : [0, 0.05]);
}

/**
 * Extrusion biseautée d'un contour étoilé autour de `centre` (sens trigonométrique), sans `ExtrudeGeometry` : la
 * triangulation et les formes de Three entreraient dans le chunk de démarrage (three.core) pour quatre strass.
 * Dos dans le plan y = 0, flanc jusqu'à y = 0,1, biseau de 0,06 rentré de 0,04 jusqu'à la table ; (x, y) → (x, −z).
 */
function extrudeOutline(outline: [number, number][], centre: [number, number]): THREE.BufferGeometry {
  const ring = (height: number, inset: number) =>
    outline.map(([x, y]) => {
      const dx = x - centre[0],
        dy = y - centre[1],
        length = Math.hypot(dx, dy),
        k = Math.max(0, 1 - inset / Math.max(length, 1e-6));
      return [centre[0] + dx * k, height, -(centre[1] + dy * k)] as const;
    });
  const rings = [ring(0, 0), ring(0.1, 0), ring(0.13, 0.015), ring(0.16, 0.04)];
  const positions: number[] = [];
  const push = (...points: (readonly [number, number, number])[]) => {
    for (const point of points) positions.push(...point);
  };
  const n = outline.length,
    bottom = [centre[0], 0, -centre[1]] as const,
    top = [centre[0], 0.16, -centre[1]] as const;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    push(bottom, rings[0]![j]!, rings[0]![i]!);
    push(top, rings[3]![i]!, rings[3]![j]!);
    for (let r = 0; r < 3; r++) {
      const low = rings[r]!,
        high = rings[r + 1]!;
      push(low[i]!, low[j]!, high[j]!, low[i]!, high[j]!, high[i]!);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
function gemMaterial(kind: FaceGemKind): THREE.Material {
  switch (kind) {
    case 'crystal':
      return new THREE.MeshPhysicalNodeMaterial({
        color: 0xf4f8ff,
        roughness: 0.04,
        metalness: 0,
        ior: 2.0,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        iridescence: 0.6,
        flatShading: true,
      });
    case 'pearl':
      return new THREE.MeshPhysicalNodeMaterial({
        color: 0xf2eadf,
        roughness: 0.28,
        metalness: 0,
        sheen: 0.6,
        sheenColor: new THREE.Color(0xfbe6f2),
        iridescence: 0.35,
        clearcoat: 0.6,
      });
    case 'star':
      return new THREE.MeshPhysicalNodeMaterial({ color: 0xe3b453, roughness: 0.22, metalness: 1 });
    case 'heart':
      return new THREE.MeshPhysicalNodeMaterial({
        color: 0xd8366e,
        roughness: 0.06,
        metalness: 0,
        clearcoat: 1,
        flatShading: true,
      });
  }
}

interface Placed {
  gem: FaceGem;
  anchor: PaintAnchor;
  /** +1 ou −1 : oriente la normale du triangle vers l'extérieur de la peau (normales au repos). */
  sign: number;
}

export class FaceGems {
  private readonly meshes = new Map<FaceGemKind, THREE.InstancedMesh>();
  private placed: Placed[] = [];
  private skin: THREE.Mesh | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  /** pearl-luster-v1 : nacre prêtée par le studio, et la matière d'origine gardée pour y revenir. */
  private nacre: THREE.Material | null = null;
  private plainPearl: THREE.Material | null = null;
  private readonly anchors = new Map<string, { anchor: PaintAnchor; sign: number } | null>();
  private readonly point = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly scratch: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  private readonly matrix = new THREE.Matrix4();
  private readonly rotation = new THREE.Quaternion();
  private readonly twist = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  /** Gemmes posées mais hors de toute peau affichable (coordonnées sans triangle). */
  unresolved = 0;
  /** Unités locales de la peau par mètre : la peau MetaHuman est en centimètres sous un nœud d'échelle 0,01. */
  private unitsPerMetre = 1;
  private uvVersion = -1;

  /** Résout les gemmes du look sur la peau ; invalide le cache si le maillage, la géométrie ou le repère UV changent. */
  set(gems: readonly FaceGem[], skin: THREE.Mesh, canonical: boolean, unitsPerMetre = 1) {
    this.unitsPerMetre = unitsPerMetre;
    const uvVersion = (skin.geometry.userData.paintUVVersion as number | undefined) ?? 0;
    if (this.skin !== skin || this.geometry !== skin.geometry || this.uvVersion !== uvVersion) {
      this.detach();
      this.anchors.clear();
      this.skin = skin;
      this.geometry = skin.geometry;
      this.uvVersion = uvVersion;
    }
    this.placed = [];
    this.unresolved = 0;
    for (const gem of gems) {
      const key = `${gem.uv.u}:${gem.uv.v}`;
      if (!this.anchors.has(key)) this.anchors.set(key, this.resolve(skin, gem, canonical));
      const resolved = this.anchors.get(key);
      if (resolved) this.placed.push({ gem, ...resolved });
      else this.unresolved++;
    }
    for (const kind of FACE_GEMS.kinds) {
      const count = this.placed.filter(entry => entry.gem.kind === kind).length;
      let mesh = this.meshes.get(kind);
      if (!count) {
        if (mesh) mesh.count = 0;
        continue;
      }
      if (!mesh || mesh.instanceMatrix.count < count) {
        const capacity = Math.max(FACE_GEM_RENDER.capacity, 2 ** Math.ceil(Math.log2(count)));
        if (mesh) {
          mesh.removeFromParent();
          mesh.dispose();
        }
        mesh = new THREE.InstancedMesh(
          mesh?.geometry ?? gemGeometry(kind),
          mesh?.material ?? this.materialFor(kind),
          capacity,
        );
        mesh.name = `${FACE_GEM_RENDER.model}-${kind}`;
        mesh.frustumCulled = false;
        mesh.castShadow = mesh.receiveShadow = false;
        mesh.userData.skipAOPrepass = true;
        mesh.raycast = () => {};
        this.meshes.set(kind, mesh);
      }
      if (mesh.parent !== skin) skin.add(mesh);
      mesh.count = count;
    }
    this.update();
  }
  private materialFor(kind: FaceGemKind) {
    if (kind !== 'pearl') return gemMaterial(kind);
    this.plainPearl ??= gemMaterial(kind);
    return this.nacre ?? this.plainPearl;
  }
  /** Change la matière des perles ; vrai si des perles sont posées. */
  setPearl(nacre: THREE.Material | null) {
    if (nacre === this.nacre) return false;
    this.nacre = nacre;
    const mesh = this.meshes.get('pearl');
    if (mesh) mesh.material = this.materialFor('pearl');
    return !!mesh;
  }
  private resolve(skin: THREE.Mesh, gem: FaceGem, canonical: boolean) {
    const anchor = surfacePaintAnchor(skin, gem.uv, canonical);
    if (!anchor) return null;
    // Normale géométrique du triangle au repos comparée aux normales de sommet importées.
    const normals = skin.geometry.getAttribute('normal');
    const position = skin.geometry.getAttribute('position');
    const corners = anchor.ids.map(id => new THREE.Vector3().fromBufferAttribute(position, id));
    const face = new THREE.Vector3()
      .subVectors(corners[2]!, corners[1]!)
      .cross(new THREE.Vector3().subVectors(corners[0]!, corners[1]!));
    let sign = 1;
    if (normals) {
      const average = new THREE.Vector3();
      for (const id of anchor.ids) average.add(new THREE.Vector3().fromBufferAttribute(normals, id));
      if (face.dot(average) < 0) sign = -1;
    }
    return { anchor, sign };
  }
  /** Repositionne les instances sur les sommets déformés ; à appeler avant chaque rendu si l'étude a des gemmes. */
  update() {
    const skin = this.skin;
    if (!skin || !this.placed.length) return;
    const cursor = new Map<FaceGemKind, number>();
    for (const { gem, anchor, sign } of this.placed) {
      const mesh = this.meshes.get(gem.kind)!;
      const index = cursor.get(gem.kind) ?? 0;
      cursor.set(gem.kind, index + 1);
      anchorPoint(skin, anchor, this.point, this.normal, this.scratch);
      this.normal.multiplyScalar(sign);
      this.rotation.setFromUnitVectors(this.up, this.normal);
      this.twist.setFromAxisAngle(this.up, gem.twist);
      this.rotation.multiply(this.twist);
      const size = FACE_GEMS.diameter[gem.size];
      this.scale.setScalar(size * this.unitsPerMetre);
      this.point.addScaledVector(this.normal, FACE_GEM_RENDER.lift * this.unitsPerMetre);
      this.matrix.compose(this.point, this.rotation, this.scale);
      mesh.setMatrixAt(index, this.matrix);
    }
    for (const [kind, mesh] of this.meshes)
      if (cursor.has(kind)) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
  }
  /**
   * Preuve : écart entre le dos de chaque gemme et la peau déformée, mesuré par un rayon le long de la normale contre
   * le maillage affiché (morphs appliqués par Three). En mètres, quelle que soit l'échelle de la scène et du maillage.
   */
  gaps() {
    const skin = this.skin;
    if (!skin) return [];
    const raycaster = new THREE.Raycaster();
    const result: number[] = [];
    const origin = new THREE.Vector3(),
      direction = new THREE.Vector3();
    skin.updateMatrixWorld();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(skin.matrixWorld),
      scale = skin.matrixWorld.getMaxScaleOnAxis();
    for (const { anchor, sign } of this.placed) {
      anchorPoint(skin, anchor, this.point, this.normal, this.scratch);
      this.normal.multiplyScalar(sign);
      const back = this.point.clone().addScaledVector(this.normal, FACE_GEM_RENDER.lift * this.unitsPerMetre);
      const world = back.clone().applyMatrix4(skin.matrixWorld);
      direction.copy(this.normal).applyMatrix3(normalMatrix).normalize();
      // Rayon de 2 mm au-dessus du dos jusqu'à 4 mm sous la peau, dans les unités du monde.
      const metre = scale * this.unitsPerMetre;
      origin.copy(world).addScaledVector(direction, 0.002 * metre);
      raycaster.set(origin, direction.clone().negate());
      raycaster.far = 0.006 * metre;
      const hit = raycaster.intersectObject(skin, false)[0];
      result.push(hit ? skin.worldToLocal(hit.point.clone()).distanceTo(back) / this.unitsPerMetre : Infinity);
    }
    return result;
  }
  show(visible: boolean) {
    for (const mesh of this.meshes.values()) mesh.visible = visible;
  }
  get count() {
    return this.placed.length;
  }
  /** Positions monde des gemmes posées (preuves). */
  worldPositions() {
    const skin = this.skin;
    if (!skin) return [];
    return this.placed.map(({ anchor }) =>
      anchorPoint(skin, anchor, new THREE.Vector3()).applyMatrix4(skin.matrixWorld),
    );
  }
  private detach() {
    for (const mesh of this.meshes.values()) mesh.removeFromParent();
  }
  dispose() {
    for (const mesh of this.meshes.values()) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      if (mesh.material !== this.nacre) (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.plainPearl?.dispose();
    this.plainPearl = null;
    this.meshes.clear();
    this.anchors.clear();
    this.placed = [];
    this.skin = null;
    this.geometry = null;
  }
}
