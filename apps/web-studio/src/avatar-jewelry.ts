import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import { LipRingFit } from './jewelry-lip-fit';
import { JewelryAnchor } from './jewelry-anchor';
import { extensionGeometry, extensionRotation } from './jewelry-extension';
import { earringGeometry, pendantGeometry } from './jewelry-earrings';
import { PendantPendulum, gravityRest, pendantCentre, pendulumLength } from './jewelry-physics';
import { JewelryCollision, pendantProbes, pendantSweep, type ContactHair, type ContactProbe, type PendantFit } from './jewelry-collision';
import { importedPendant } from './jewelry-import';
import { JEWELRY_METALS, JEWELRY_MODEL, JEWELRY_SLOTS, jewelryAppearance, jewelrySettings, type JewelryMetal, type JewelrySettings, type JewelrySlot, type JewelryStyle } from './jewelry';

/** Relevés UV0 glTF sur MakeupNeutral, sans inversion V (celle du look ne s'applique pas ici). */
export const JEWELRY_UV: Record<JewelrySlot, readonly [number, number]> = {
  leftLobe1: [.8353991210, .5285822299], leftLobe2: [.8431271706, .5183092768], leftLobe3: [.8517390820, .5071016463],
  rightLobe1: [.1652735680, .5289116711], rightLobe2: [.1580422718, .5182417496], rightLobe3: [.1496493308, .5072708324],
  leftNostril: [.5455954904, .4824828903], rightNostril: [.4546798346, .4826459330],
  septum: [.5004547476, .5030729610],
  leftHelix: [.8660722553, .4239498644], rightHelix: [.1341961107, .4226040807],
  leftTragus: [.8164091461, .4585224088], rightTragus: [.1842229500, .4574733002],
  leftEyebrow: [.6046560350, .3032753623], rightEyebrow: [.3963189474, .3030915856],
  labret: [.5001495698, .6312883200],
  leftLip: [.5566271154, .6163020052], rightLip: [.4430749647, .6162202909],
  medusa: [.5001253158, .5379884738],
};
const upright = (normal: THREE.Vector3) => {
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(normal, -normal.y).normalize();
  const right = new THREE.Vector3().crossVectors(up, normal).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
};
/** Les dimensions sont en mètres dans la racine native ; aucune déformation du maillage métallique. */
function geometryFor(slot: JewelrySlot, style: Exclude<JewelryStyle, 'none'>) {
  const earring = earringGeometry(slot, style); if (earring) return earring;
  const extension = extensionGeometry(slot, style); if (extension) return extension;
  const lobe = slot.includes('Lobe'), septum = slot === 'septum';
  const parts: THREE.BufferGeometry[] = [];
  if (style === 'stud') {
    const radius = lobe ? .00125 : .00085;
    parts.push(new THREE.SphereGeometry(radius, 20, 12).translate(0, 0, radius * .65));
    parts.push(new THREE.CylinderGeometry(.0003, .0003, lobe ? .004 : .002, 12).rotateX(Math.PI / 2).translate(0, 0, lobe ? -.0015 : -.0006));
  } else {
    const radius = lobe ? .0045 : septum ? .004 : .0038, tube = lobe ? .0006 : .0004;
    const ring = new THREE.TorusGeometry(radius, tube, 10, 72, style === 'horseshoe' ? Math.PI * 5 / 3 : Math.PI * 2);
    if (style === 'horseshoe') {
      ring.rotateZ(-Math.PI / 3);
      for (const angle of [Math.PI * 4 / 3, Math.PI * 5 / 3]) parts.push(new THREE.SphereGeometry(.00075, 16, 10).translate(radius * Math.cos(angle), radius * Math.sin(angle) - radius, 0));
    }
    // Créole/narine : plan normal-vertical, tangente du sommet traversant l'attache.
    if (!septum) ring.rotateY(Math.PI / 2);
    ring.translate(0, -radius, 0); parts.push(ring);
  }
  const merged = mergeGeometries(parts)!; parts.forEach(part => part.dispose());
  merged.computeBoundingBox(); merged.computeBoundingSphere(); return merged;
}
interface Piece { mesh: THREE.Mesh; anchor: JewelryAnchor; restRotation: THREE.Quaternion; pendant?: THREE.Mesh; sway?: PendantPendulum;
  /** jewelry-pendulum-v5 : centre de masse de la pendante et son équilibre de gravité, dans le repère de la monture. */
  centre?: THREE.Vector3; gravity?: THREE.Quaternion;
  probes?: ContactProbe[]; fit?: PendantFit; wanted?: THREE.Quaternion; lipContact?: { blocked: boolean; tiltDegrees: number }; rest?: THREE.Vector3 }
const meshes = (piece: Piece) => piece.pendant ? [piece.mesh, piece.pendant] : [piece.mesh];
const releasePiece = (piece: Piece) => { piece.mesh.removeFromParent(); meshes(piece).forEach(mesh => mesh.geometry.dispose()); };
export class AvatarJewelry {
  readonly root = new THREE.Group();
  readonly anchors = new Map<JewelrySlot, JewelryAnchor>();
  private pieces = new Map<JewelrySlot, Piece>();
  private settings = jewelrySettings();
  private materials = new Map<JewelryMetal, THREE.MeshPhysicalNodeMaterial>();
  private accents = new Map<string, THREE.MeshPhysicalNodeMaterial>();
  private released = false;
  private motionSeconds = 0;
  private collision = new JewelryCollision();
  private collisionDirty = true;
  private hair: ContactHair | null = null;
  private anchorError: string | null = null;
  private lipFit: LipRingFit | null;
  get error() {
    if (this.anchorError) return this.anchorError;
    if ([...this.pieces.values()].some(p => p.lipContact?.blocked)) return 'Un anneau manque d’espace au bord de la lèvre. Réduisez sa taille ou ajustez le visage.';
    return this.contactStats.constrained ? 'Bijoux au contact : orientation ajustée et balancement amorti.' : null;
  }
  constructor(private avatarRoot: THREE.Object3D, private skin: THREE.Mesh, face?: CanonicalFace) {
    this.lipFit = face ? new LipRingFit(avatarRoot, skin, face) : null;
    const root = avatarRoot;
    this.root.name = JEWELRY_MODEL; root.add(this.root);
    // Préparé au neutre avant toute morphologie, même si le premier bijou arrive plus tard.
    for (const { id } of JEWELRY_SLOTS) {
      try { this.anchors.set(id, new JewelryAnchor(root, skin, JEWELRY_UV[id])); }
      catch { /* Un emplacement absent sera signalé uniquement s'il est demandé. */ }
    }
  }
  set(source?: JewelrySettings) {
    if (this.released) return;
    const next = jewelrySettings(source); this.anchorError = null;
    const refit = JEWELRY_SLOTS.some(({ id }) => next.slots[id] !== this.settings.slots[id] || jewelryAppearance(next, id).size !== jewelryAppearance(this.settings, id).size);
    for (const { id } of JEWELRY_SLOTS) {
      const style = next.slots[id], old = this.pieces.get(id);
      if (old && this.settings.slots[id] !== style) { releasePiece(old); this.pieces.delete(id); }
      const anchor = this.anchors.get(id);
      if (style === 'none') continue;
      if (!anchor) { this.anchorError = 'Un emplacement ne peut pas être ajusté à ce visage.'; continue; }
      const appearance = jewelryAppearance(next, id);
      let material = this.materials.get(appearance.metal);
      if (!material) {
        const metal = JEWELRY_METALS.find(value => value.id === appearance.metal);
        material = new THREE.MeshPhysicalNodeMaterial({ color: metal?.color ?? '#e8e9ed', metalness: 1, roughness: .22 });
        this.materials.set(appearance.metal, material);
      }
      if (!this.pieces.has(id)) {
        const assembly = importedPendant(style) ?? pendantGeometry(id, style);
        const mesh = new THREE.Mesh(assembly?.attachment ?? geometryFor(id, style), material);
        mesh.name = `jewelry_${id}`; mesh.userData.makeupSurface = 'jewelry';
        mesh.raycast = function (raycaster, hits) { if (this.visible) THREE.Mesh.prototype.raycast.call(this, raycaster, hits); };
        mesh.castShadow = true; mesh.receiveShadow = true; this.root.add(mesh);
        const restRotation = id === 'septum' ? new THREE.Quaternion() : upright(anchor.restNormal).multiply(extensionRotation(id));
        const piece: Piece = { mesh, anchor, restRotation };
        if (assembly) {
          const pendant = new THREE.Mesh(assembly.pendant, material);
          pendant.name = `pendant_${id}`; pendant.userData.makeupSurface = 'jewelry';
          // Le picking suit la visibilité effective, comme le rendu.
          pendant.raycast = function (raycaster, hits) { if (this.visible) THREE.Mesh.prototype.raycast.call(this, raycaster, hits); };
          pendant.castShadow = true; pendant.receiveShadow = true; pendant.position.copy(assembly.pivot);
          mesh.add(pendant); piece.pendant = pendant;
          if (!('animated' in assembly) || assembly.animated) { piece.sway = new PendantPendulum(id, pendulumLength(pendant.geometry)); piece.centre = pendantCentre(pendant.geometry); piece.gravity = new THREE.Quaternion(); }
          piece.probes = pendantProbes(pendant.geometry); piece.wanted = new THREE.Quaternion();
        }
        this.pieces.set(id, piece);
      }
      const piece = this.pieces.get(id)!;
      meshes(piece).forEach(mesh => { mesh.material = this.materialsFor(mesh.geometry, material!); }); piece.mesh.scale.setScalar(appearance.size);
    }
    this.settings = next; this.update(); if (refit) this.fitPendents();
  }
  private materialsFor(geometry: THREE.BufferGeometry, metal: THREE.MeshPhysicalNodeMaterial) {
    const roles = geometry.userData.jewelryRoles as string[] | undefined;
    if (!roles) return metal;
    return roles.map(role => {
      if (role === 'metal') return metal;
      let material = this.accents.get(role);
      if (!material) {
        const crystal = role === 'crystal' || role === 'rose-crystal' || role === 'amethyst';
        const colors: Record<string, string> = { pearl: '#f3eee1', crystal: '#eaf3ff', 'rose-crystal': '#e7adc5', amethyst: '#a04d99' };
        material = new THREE.MeshPhysicalNodeMaterial({ color: colors[role] ?? '#78c4a8', metalness: 0,
          roughness: role === 'pearl' ? .24 : crystal ? .065 : .13, clearcoat: .8, clearcoatRoughness: .1, ior: crystal ? 1.75 : 1.5,
          transmission: crystal ? .8 : 0, thickness: crystal ? .0015 : 0 });
        this.accents.set(role, material);
      }
      return material;
    });
  }
  setHair(hair: ContactHair | null) {
    if (this.hair === hair) return;
    this.hair?.setJewelryContact?.(this.avatarRoot, []);
    this.hair = hair; this.collisionDirty = true; this.fitPendents();
  }
  update(shapeChanged = false) {
    if (this.released) return;
    if (shapeChanged) this.lipFit?.update();
    for (const [id, piece] of this.pieces) {
      const { mesh, anchor, restRotation } = piece;
      const { position, rotation } = anchor.sample();
      mesh.position.copy(position); mesh.quaternion.copy(rotation).multiply(restRotation);
      // Attache cachée dans la base de la columelle ; ne pas faire flotter le sommet de l'anneau.
      if (id === 'septum') mesh.position.add(new THREE.Vector3(0, .001, -.0015).applyQuaternion(rotation));
      piece.rest = mesh.position.clone();
      // Seules les pendantes articulées pendent : la verticale du monde, vue depuis la monture. Un corps rigide reste fixé au lobe.
      if (piece.centre && piece.gravity) {
        mesh.updateWorldMatrix(true, false);
        gravityRest(piece.centre, new THREE.Vector3(0, -1, 0).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()).invert()), piece.gravity);
      }
      if (this.settings.slots[id] === 'hoop' && ['labret', 'leftLip', 'rightLip'].includes(id)) {
        const tilt = this.lipFit?.fit(mesh);
        mesh.visible = tilt !== null;
        piece.lipContact = { blocked: tilt === null, tiltDegrees: tilt ?? 0 };
      }
    }
    this.root.updateMatrixWorld(true);
    if (shapeChanged) { this.collisionDirty = true; this.fitPendents(); }
  }
  /** face-motion-v1 : les bijoux suivent la peau animée en translation, sans refaire leurs contacts. */
  followFace() {
    if (this.released || !this.pieces.size) return;
    const offset = new THREE.Vector3();
    for (const piece of this.pieces.values()) if (piece.rest) piece.mesh.position.copy(piece.rest).add(piece.anchor.motion(offset));
    this.root.updateMatrixWorld(true);
  }
  private fitPendents() {
    if (this.released) return;
    this.hair?.resetJewelryContact?.();
    if (!this.pendantCount) { this.hair?.setJewelryContact?.(this.avatarRoot, []); return; }
    if (this.hair?.setJewelryContact) this.collisionDirty = true;
    if (this.collisionDirty) {
      const anchors = [...this.anchors].filter(([id]) => id.includes('Lobe')).map(([, anchor]) => anchor.sample().position);
      this.collision.rebuild(this.avatarRoot, this.skin, this.hair, anchors); this.collisionDirty = false;
    }
    for (const piece of this.pieces.values()) if (piece.pendant) {
      piece.fit = this.collision.fit(this.avatarRoot, piece.mesh, piece.pendant, piece.probes!, !!piece.sway, undefined, piece.gravity);
      piece.sway?.pose(piece.wanted!);
      if(piece.fit.swing)piece.sway?.restrict(piece.fit.swing,piece.wanted!);
      this.applyMotion(piece);
    }
    this.root.updateMatrixWorld(true);
    const probes: ContactProbe[] = [];
    if (this.hair?.setJewelryContact) for (const piece of this.pieces.values()) if (piece.pendant) {
      const matrix=this.avatarRoot.matrixWorld.clone().invert().multiply(piece.mesh.matrixWorld), scale=matrix.getMaxScaleOnAxis();
      for (const probe of pendantSweep(piece.probes!,piece.fit!)) probes.push({ centre: probe.centre.add(piece.pendant.position).applyMatrix4(matrix),
        radius: scale*probe.radius+.00035, group: piece.mesh.name, ...(probe.guard?{guard:true}:{}) });
    }
    this.hair?.setJewelryContact?.(this.avatarRoot, probes, point => this.collision.distanceToSkin(point));
  }
  private applyMotion(piece: Piece) {
    const { pendant, fit, wanted } = piece;
    if (!pendant || !fit || !wanted) return;
    pendant.visible = true;
    if(fit.swing)pendant.quaternion.copy(wanted).premultiply(fit.rotation);
    else pendant.quaternion.identity().slerp(wanted, fit.gain).premultiply(fit.rotation);
  }
  animate(seconds: number) {
    if (this.released || !Number.isFinite(seconds) || seconds <= this.motionSeconds) return;
    const delta = seconds - this.motionSeconds; this.motionSeconds = seconds;
    const speeds = new Map<string, number>();
    for (const piece of this.pieces.values()) {
      if (piece.pendant && piece.sway) { const basis = piece.mesh.quaternion.clone().multiply(piece.fit?.rotation ?? new THREE.Quaternion());
        const before=piece.pendant.quaternion.clone();
        // Gravité du monde, exprimée dans la racine native puis dans le repère du pendule.
        const gravity = new THREE.Vector3(0, -9.81, 0).applyQuaternion(this.avatarRoot.getWorldQuaternion(new THREE.Quaternion()).invert()).applyQuaternion(basis.clone().invert());
        const pivot = piece.pendant.position.clone().applyMatrix4(piece.mesh.matrix);
        piece.sway.advance(delta, piece.mesh.scale.x, piece.wanted!, { gravity, pivot, basis, damping: piece.fit?.damping ?? 1, ...(piece.fit?.swing?{swing:piece.fit.swing}:{}) }); this.applyMotion(piece);
        speeds.set(piece.mesh.name,before.angleTo(piece.pendant.quaternion)/Math.min(delta,.1)); }
    }
    // Matrices visibles et picking natif partagent la même pose, y compris avant le prochain rendu.
    this.root.updateMatrixWorld(true);
    this.hair?.advanceJewelryContact?.(delta, speeds);
  }
  get pendantCount() { let count = 0; for (const piece of this.pieces.values()) if (piece.pendant) count++; return count; }
  get contactStats() {
    const pieces = [...this.pieces.values()].filter(piece => piece.fit), fits = pieces.map(piece => piece.fit!);
    const lips = [...this.pieces.values()].flatMap(piece => piece.lipContact ? [piece.lipContact] : []);
    return { corrected: pieces.filter(piece => piece.fit!.tiltDegrees > 0 || (piece.sway && piece.fit!.gain < 1)).length + lips.filter(fit => !fit.blocked && fit.tiltDegrees > 0).length,
      blocked: lips.filter(fit => fit.blocked).length, constrained: pieces.filter(piece => piece.fit!.blocked || (piece.sway && (piece.fit!.gain < 1 || piece.fit!.swing))).length,
      directional: fits.filter(fit=>fit.swing).length, maximumRootContact: Math.max(0,...fits.map(fit=>fit.contact?.root??0)),
      maximumPenetration: Math.max(0, ...fits.map(fit => fit.contact?.skin ?? 0)), maximumHairContact: Math.max(0, ...fits.map(fit => fit.contact?.hair ?? 0)), maximumTilt: Math.max(0, ...fits.map(fit => fit.tiltDegrees), ...lips.map(fit => fit.tiltDegrees)) };
  }
  get count() { return this.pieces.size; }
  get triangles() { return [...this.pieces.values()].flatMap(meshes).reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0); }
  get bytes() { return [...this.pieces.values()].flatMap(meshes).reduce((sum, mesh) => sum + mesh.geometry.index!.array.byteLength + Object.values(mesh.geometry.attributes).reduce((n, attribute) => n + attribute.array.byteLength, 0), 0); }
  dispose() {
    if (this.released) return; this.released = true;
    for (const piece of this.pieces.values()) releasePiece(piece);
    this.pieces.clear(); this.anchors.clear();
    this.hair?.setJewelryContact?.(this.avatarRoot, []); this.collision.dispose(); this.hair = null;
    this.materials.forEach(material => material.dispose()); this.materials.clear(); this.root.removeFromParent();
    this.accents.forEach(material => material.dispose()); this.accents.clear();
  }
}
