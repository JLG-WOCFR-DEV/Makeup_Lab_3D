import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import { LipRingFit } from './jewelry-lip-fit';
import { JewelryAnchor } from './jewelry-anchor';
import { extensionGeometry, extensionRotation } from './jewelry-extension';
import { earringGeometry, pendantGeometry } from './jewelry-earrings';
import {
  JEWELRY_JOINT,
  JEWELRY_SWING_LIMIT,
  PendantPendulum,
  gravityRest,
  pendantCentre,
  pendulumLength,
} from './jewelry-physics';
import {
  JewelryCollision,
  pendantProbes,
  pendantSweep,
  type ContactHair,
  type ContactProbe,
  type PendantFit,
} from './jewelry-collision';
import { articulatedPearl, importedPendant, jewelryReady, loadJewelry } from './jewelry-import';
import {
  JEWELRY_METALS,
  JEWELRY_MODEL,
  JEWELRY_SLOTS,
  jewelryAppearance,
  jewelrySettings,
  type JewelryMetal,
  type JewelrySettings,
  type JewelrySlot,
  type JewelryStyle,
} from './jewelry';

/** Relevés UV0 glTF sur MakeupNeutral, sans inversion V (celle du look ne s'applique pas ici). */
export const JEWELRY_UV: Record<JewelrySlot, readonly [number, number]> = {
  leftLobe1: [0.835399121, 0.5285822299],
  leftLobe2: [0.8431271706, 0.5183092768],
  leftLobe3: [0.851739082, 0.5071016463],
  rightLobe1: [0.165273568, 0.5289116711],
  rightLobe2: [0.1580422718, 0.5182417496],
  rightLobe3: [0.1496493308, 0.5072708324],
  leftNostril: [0.5455954904, 0.4824828903],
  rightNostril: [0.4546798346, 0.482645933],
  septum: [0.5004547476, 0.503072961],
  leftHelix: [0.8660722553, 0.4239498644],
  rightHelix: [0.1341961107, 0.4226040807],
  leftTragus: [0.8164091461, 0.4585224088],
  rightTragus: [0.18422295, 0.4574733002],
  leftEyebrow: [0.604656035, 0.3032753623],
  rightEyebrow: [0.3963189474, 0.3030915856],
  labret: [0.5001495698, 0.63128832],
  leftLip: [0.5566271154, 0.6163020052],
  rightLip: [0.4430749647, 0.6162202909],
  medusa: [0.5001253158, 0.5379884738],
};
const upright = (normal: THREE.Vector3) => {
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(normal, -normal.y).normalize();
  const right = new THREE.Vector3().crossVectors(up, normal).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
};
/** Les dimensions sont en mètres dans la racine native ; aucune déformation du maillage métallique. */
function geometryFor(slot: JewelrySlot, style: Exclude<JewelryStyle, 'none'>) {
  const earring = earringGeometry(slot, style);
  if (earring) return earring;
  const extension = extensionGeometry(slot, style);
  if (extension) return extension;
  const lobe = slot.includes('Lobe'),
    septum = slot === 'septum';
  const parts: THREE.BufferGeometry[] = [];
  if (style === 'stud') {
    const radius = lobe ? 0.00125 : 0.00085;
    parts.push(new THREE.SphereGeometry(radius, 20, 12).translate(0, 0, radius * 0.65));
    parts.push(
      new THREE.CylinderGeometry(0.0003, 0.0003, lobe ? 0.004 : 0.002, 12)
        .rotateX(Math.PI / 2)
        .translate(0, 0, lobe ? -0.0015 : -0.0006),
    );
  } else {
    const radius = lobe ? 0.0045 : septum ? 0.004 : 0.0038,
      tube = lobe ? 0.0006 : 0.0004;
    const ring = new THREE.TorusGeometry(radius, tube, 10, 72, style === 'horseshoe' ? (Math.PI * 5) / 3 : Math.PI * 2);
    if (style === 'horseshoe') {
      ring.rotateZ(-Math.PI / 3);
      for (const angle of [(Math.PI * 4) / 3, (Math.PI * 5) / 3])
        parts.push(
          new THREE.SphereGeometry(0.00075, 16, 10).translate(
            radius * Math.cos(angle),
            radius * Math.sin(angle) - radius,
            0,
          ),
        );
    }
    // Créole/narine : plan normal-vertical, tangente du sommet traversant l'attache.
    if (!septum) ring.rotateY(Math.PI / 2);
    ring.translate(0, -radius, 0);
    parts.push(ring);
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
interface Piece {
  mesh: THREE.Mesh;
  anchor: JewelryAnchor;
  restRotation: THREE.Quaternion;
  pendant?: THREE.Mesh;
  sway?: PendantPendulum;
  /** jewelry-pendulum-v5 : centre de masse de la pendante et son équilibre de gravité, dans le repère de la monture. */
  centre?: THREE.Vector3;
  gravity?: THREE.Quaternion;
  /** jewelry-joint-v1 : la perle a son propre repos et son propre contact ; `support` compense l'appui qui tient chaque pièce. */
  pearl?: {
    mesh: THREE.Mesh;
    sway: PendantPendulum;
    probes: ContactProbe[];
    centre: THREE.Vector3;
    wanted: THREE.Quaternion;
    fit?: PendantFit & { limit: number };
    limit: number;
    support: THREE.Quaternion;
  };
  links?: ContactProbe[];
  support?: THREE.Quaternion;
  probes?: ContactProbe[];
  fit?: PendantFit;
  /** Densité de mèches autour de la pendante, de 0 à 1. */
  cushion?: number;
  wanted?: THREE.Quaternion;
  lipContact?: { blocked: boolean; tiltDegrees: number };
  rest?: THREE.Vector3;
}
const meshes = (piece: Piece) =>
  piece.pearl && piece.pendant
    ? [piece.mesh, piece.pendant, piece.pearl.mesh]
    : piece.pendant
      ? [piece.mesh, piece.pendant]
      : [piece.mesh];
const releasePiece = (piece: Piece) => {
  piece.mesh.removeFromParent();
  meshes(piece).forEach(mesh => mesh.geometry.dispose());
};
export class AvatarJewelry {
  readonly root = new THREE.Group();
  readonly anchors = new Map<JewelrySlot, JewelryAnchor>();
  private pieces = new Map<JewelrySlot, Piece>();
  private settings = jewelrySettings();
  /** Choix demandés ; `settings` garde ce qui est affiché tant qu'une géométrie se charge. */
  private wanted = this.settings;
  private loadFailed = false;
  /** Une géométrie demandée plus tôt vient d'être montée, ou a échoué. */
  onLoad: (() => void) | null = null;
  private materials = new Map<JewelryMetal, THREE.MeshPhysicalNodeMaterial>();
  private accents = new Map<string, THREE.MeshPhysicalNodeMaterial>();
  /** pearl-luster-v1 : nacre prêtée par le studio, qui la libère ; `null` = perle d'origine. */
  private nacre: THREE.MeshPhysicalNodeMaterial | null = null;
  private released = false;
  private motionSeconds = 0;
  private collision = new JewelryCollision();
  private collisionDirty = true;
  private hair: ContactHair | null = null;
  private anchorError: string | null = null;
  private lipFit: LipRingFit | null;
  get error() {
    if (this.anchorError) return this.anchorError;
    if (this.loadFailed) return 'Un bijou n’a pas pu être chargé. Choisissez-le de nouveau pour réessayer.';
    if ([...this.pieces.values()].some(p => p.lipContact?.blocked))
      return 'Un anneau manque d’espace au bord de la lèvre. Réduisez sa taille ou ajustez le visage.';
    return this.contactStats.constrained ? 'Bijoux au contact : orientation ajustée et balancement amorti.' : null;
  }
  constructor(
    private avatarRoot: THREE.Object3D,
    private skin: THREE.Mesh,
    face?: CanonicalFace,
  ) {
    this.lipFit = face ? new LipRingFit(avatarRoot, skin, face) : null;
    const root = avatarRoot;
    this.root.name = JEWELRY_MODEL;
    root.add(this.root);
    // Préparé au neutre avant toute morphologie, même si le premier bijou arrive plus tard.
    for (const { id } of JEWELRY_SLOTS) {
      try {
        this.anchors.set(id, new JewelryAnchor(root, skin, JEWELRY_UV[id]));
      } catch {
        /* Un emplacement absent sera signalé uniquement s'il est demandé. */
      }
    }
  }
  set(source?: JewelrySettings) {
    if (this.released) return;
    const next = jewelrySettings(source);
    this.anchorError = null;
    this.loadFailed = false;
    this.wanted = structuredClone(next);
    // Modèle pas encore lu : l'emplacement garde son bijou affiché, puis tout le choix est repris.
    const missing = new Set<JewelryStyle>();
    for (const { id } of JEWELRY_SLOTS)
      if (!jewelryReady(next.slots[id])) {
        missing.add(next.slots[id]);
        next.slots[id] = this.settings.slots[id];
      }
    for (const style of missing) void this.load(style);
    const refit = JEWELRY_SLOTS.some(
      ({ id }) =>
        next.slots[id] !== this.settings.slots[id] ||
        jewelryAppearance(next, id).size !== jewelryAppearance(this.settings, id).size,
    );
    for (const { id } of JEWELRY_SLOTS) {
      const style = next.slots[id],
        old = this.pieces.get(id);
      if (old && this.settings.slots[id] !== style) {
        releasePiece(old);
        this.pieces.delete(id);
      }
      const anchor = this.anchors.get(id);
      if (style === 'none') continue;
      if (!anchor) {
        this.anchorError = 'Un emplacement ne peut pas être ajusté à ce visage.';
        continue;
      }
      const appearance = jewelryAppearance(next, id);
      let material = this.materials.get(appearance.metal);
      if (!material) {
        const metal = JEWELRY_METALS.find(value => value.id === appearance.metal);
        material = new THREE.MeshPhysicalNodeMaterial({
          color: metal?.color ?? '#e8e9ed',
          metalness: 1,
          roughness: 0.22,
        });
        this.materials.set(appearance.metal, material);
      }
      if (!this.pieces.has(id)) {
        const assembly = importedPendant(style) ?? pendantGeometry(id, style);
        const mesh = new THREE.Mesh(assembly?.attachment ?? geometryFor(id, style), material);
        mesh.name = `jewelry_${id}`;
        mesh.userData.makeupSurface = 'jewelry';
        mesh.raycast = function (raycaster, hits) {
          if (this.visible) THREE.Mesh.prototype.raycast.call(this, raycaster, hits);
        };
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
        const restRotation =
          id === 'septum' ? new THREE.Quaternion() : upright(anchor.restNormal).multiply(extensionRotation(id));
        const piece: Piece = { mesh, anchor, restRotation };
        if (assembly) {
          const pendant = new THREE.Mesh(assembly.pendant, material);
          pendant.name = `pendant_${id}`;
          pendant.userData.makeupSurface = 'jewelry';
          // Le picking suit la visibilité effective, comme le rendu.
          pendant.raycast = function (raycaster, hits) {
            if (this.visible) THREE.Mesh.prototype.raycast.call(this, raycaster, hits);
          };
          pendant.castShadow = true;
          pendant.receiveShadow = true;
          pendant.position.copy(assembly.pivot);
          mesh.add(pendant);
          piece.pendant = pendant;
          if (!('animated' in assembly) || assembly.animated) {
            piece.sway = new PendantPendulum(id, pendulumLength(pendant.geometry));
            piece.centre = pendantCentre(pendant.geometry);
            piece.gravity = new THREE.Quaternion();
          }
          piece.probes = pendantProbes(pendant.geometry);
          piece.wanted = new THREE.Quaternion();
          if (style === 'atelier-pearl-chain') {
            const { chain, pearl, pivot } = articulatedPearl();
            // Le contact de la chaîne couvre aussi le débattement courant de la partie basse.
            const sphere = pearl.boundingSphere!;
            const reach = sphere.center.length() + sphere.radius;
            const extra = 2 * reach * Math.sin(JEWELRY_SWING_LIMIT / 2);
            for (const probe of piece.probes) {
              if (probe.centre.distanceTo(pivot) <= reach + probe.radius) probe.radius += extra;
            }
            piece.links = pendantProbes(chain);
            pendant.geometry.dispose();
            pendant.geometry = chain;
            const bead = new THREE.Mesh(pearl, material);
            bead.name = `pearl_${id}`;
            bead.userData.makeupSurface = 'jewelry';
            bead.position.copy(pivot);
            bead.castShadow = bead.receiveShadow = true;
            bead.raycast = function (raycaster, hits) {
              if (pendant.visible && mesh.visible) pendant.raycast.call(this, raycaster, hits);
            };
            pendant.add(bead);
            // Balancement sous 0,6° : la carte d’ombre existante reste valable.
            for (const part of [pendant, bead]) part.userData.shadowSlack = 0.8;
            piece.pearl = {
              mesh: bead,
              sway: new PendantPendulum(id, pendulumLength(pearl), true),
              probes: pendantProbes(pearl),
              centre: pendantCentre(pearl),
              wanted: new THREE.Quaternion(),
              limit: JEWELRY_JOINT.pearl,
              support: new THREE.Quaternion(),
            };
          }
        }
        this.pieces.set(id, piece);
      }
      const piece = this.pieces.get(id)!;
      meshes(piece).forEach(mesh => {
        mesh.material = this.materialsFor(mesh.geometry, material!);
      });
      piece.mesh.scale.setScalar(appearance.size);
    }
    this.settings = next;
    this.update();
    if (refit) this.fitPendents();
  }
  private async load(style: JewelryStyle) {
    const asked = () => !this.released && Object.values(this.wanted.slots).includes(style);
    const failed = await loadJewelry(style).then(
      () => false,
      () => true,
    );
    if (!asked()) return;
    if (failed) this.loadFailed = true;
    else this.set(this.wanted);
    this.onLoad?.();
  }
  private materialsFor(geometry: THREE.BufferGeometry, metal: THREE.MeshPhysicalNodeMaterial) {
    const roles = geometry.userData.jewelryRoles as string[] | undefined;
    if (!roles) return metal;
    return roles.map(role => {
      if (role === 'metal') return metal;
      if (role === 'pearl' && this.nacre) return this.nacre;
      let material = this.accents.get(role);
      if (!material) {
        const crystal = role === 'crystal' || role === 'rose-crystal' || role === 'amethyst';
        const colors: Record<string, string> = {
          pearl: '#f3eee1',
          crystal: '#eaf3ff',
          'rose-crystal': '#e7adc5',
          amethyst: '#a04d99',
        };
        material = new THREE.MeshPhysicalNodeMaterial({
          color: colors[role] ?? '#78c4a8',
          metalness: 0,
          roughness: role === 'pearl' ? 0.24 : crystal ? 0.065 : 0.13,
          clearcoat: 0.8,
          clearcoatRoughness: 0.1,
          ior: crystal ? 1.75 : 1.5,
          transmission: crystal ? 0.8 : 0,
          thickness: crystal ? 0.0015 : 0,
        });
        this.accents.set(role, material);
      }
      return material;
    });
  }
  /** Change la matière des perles déjà posées ; vrai si l'une d'elles change. */
  setPearl(nacre: THREE.MeshPhysicalNodeMaterial | null) {
    if (nacre === this.nacre) return false;
    this.nacre = nacre;
    let changed = false;
    for (const [id, piece] of this.pieces) {
      const metal = this.materials.get(jewelryAppearance(this.settings, id).metal)!;
      for (const mesh of meshes(piece)) {
        if (!(mesh.geometry.userData.jewelryRoles as string[] | undefined)?.includes('pearl')) continue;
        mesh.material = this.materialsFor(mesh.geometry, metal);
        changed = true;
      }
    }
    return changed;
  }
  /** `again` : même coupe, mais affichée ou coiffée autrement. */
  setHair(hair: ContactHair | null, again = false) {
    if (this.hair === hair && !again) return;
    this.hair?.setJewelryContact?.(this.avatarRoot, []);
    this.hair = hair;
    this.collisionDirty = true;
    this.fitPendents();
  }
  update(shapeChanged = false) {
    if (this.released) return;
    if (shapeChanged) this.lipFit?.update();
    for (const [id, piece] of this.pieces) {
      const { mesh, anchor, restRotation } = piece;
      const { position, rotation } = anchor.sample();
      mesh.position.copy(position);
      mesh.quaternion.copy(rotation).multiply(restRotation);
      // Attache cachée dans la base de la columelle ; ne pas faire flotter le sommet de l'anneau.
      if (id === 'septum') mesh.position.add(new THREE.Vector3(0, 0.001, -0.0015).applyQuaternion(rotation));
      piece.rest = mesh.position.clone();
      // Seules les pendantes articulées pendent : la verticale du monde, vue depuis la monture. Un corps rigide reste fixé au lobe.
      if (piece.centre && piece.gravity) {
        mesh.updateWorldMatrix(true, false);
        gravityRest(
          piece.centre,
          new THREE.Vector3(0, -1, 0).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()).invert()),
          piece.gravity,
        );
      }
      if (this.settings.slots[id] === 'hoop' && ['labret', 'leftLip', 'rightLip'].includes(id)) {
        const tilt = this.lipFit?.fit(mesh);
        mesh.visible = tilt !== null;
        piece.lipContact = { blocked: tilt === null, tiltDegrees: tilt ?? 0 };
      }
    }
    this.root.updateMatrixWorld(true);
    if (shapeChanged) {
      this.collisionDirty = true;
      this.fitPendents();
    }
  }
  /** face-motion-v1 : les bijoux suivent la peau animée en translation, sans refaire leurs contacts. */
  followFace() {
    if (this.released || !this.pieces.size) return;
    const offset = new THREE.Vector3();
    for (const piece of this.pieces.values())
      if (piece.rest) piece.mesh.position.copy(piece.rest).add(piece.anchor.motion(offset));
    this.root.updateMatrixWorld(true);
  }
  /** Pièces d'oreille que les vraies mèches contournent ; une puce tient dans le lobe. */
  get hairBodies(): readonly THREE.Mesh[] {
    const bodies: THREE.Mesh[] = [];
    for (const [id, piece] of this.pieces)
      if (id.includes('Lobe') && this.settings.slots[id] !== 'stud' && piece.mesh.visible)
        bodies.push(...(piece.pendant ? meshes(piece).slice(1) : [piece.mesh]));
    return bodies;
  }
  private fitPendents() {
    if (this.released) return;
    this.hair?.resetJewelryContact?.();
    if (!this.pendantCount) {
      this.hair?.setJewelryContact?.(this.avatarRoot, []);
      return;
    }
    if (this.hair?.setJewelryContact) this.collisionDirty = true;
    if (this.collisionDirty) {
      const anchors = [...this.anchors]
        .filter(([id]) => id.includes('Lobe'))
        .map(([, anchor]) => anchor.sample().position);
      this.collision.rebuild(this.avatarRoot, this.skin, this.hair, anchors);
      this.collisionDirty = false;
    }
    for (const piece of this.pieces.values())
      if (piece.pendant) {
        if (piece.pearl) {
          this.hangPearl(piece);
          continue;
        }
        piece.fit = this.collision.fit(
          this.avatarRoot,
          piece.mesh,
          piece.pendant,
          piece.probes!,
          !!piece.sway,
          undefined,
          piece.gravity,
        );
        piece.sway?.pose(piece.wanted!);
        if (piece.fit.swing) piece.sway?.restrict(piece.fit.swing, piece.wanted!);
        this.applyMotion(piece);
      }
    this.root.updateMatrixWorld(true);
    // Une pendante prise dans la chevelure s'y balance moins longtemps.
    for (const piece of this.pieces.values())
      if (piece.pendant) piece.cushion = this.hair?.cushion?.(piece.pendant.getWorldPosition(new THREE.Vector3())) ?? 0;
    const probes: ContactProbe[] = [];
    if (this.hair?.setJewelryContact)
      for (const piece of this.pieces.values())
        if (piece.pendant) {
          const matrix = this.avatarRoot.matrixWorld.clone().invert().multiply(piece.mesh.matrixWorld),
            scale = matrix.getMaxScaleOnAxis();
          // Chaîne articulée : les mèches s'écartent de la perle là où elle pend, et d'un balancement courant.
          const bead = piece.pearl,
            body = bead?.fit
              ? [
                  ...piece.links!,
                  ...bead.probes.map(probe => ({
                    centre: probe.centre.clone().applyQuaternion(bead.fit!.rotation).add(bead.mesh.position),
                    radius: probe.radius + probe.centre.length() * Math.min(bead.limit, JEWELRY_SWING_LIMIT),
                  })),
                ]
              : piece.probes!;
          for (const probe of pendantSweep(body, piece.fit!))
            probes.push({
              centre: probe.centre.add(piece.pendant.position).applyMatrix4(matrix),
              radius: scale * probe.radius + 0.00035,
              group: piece.mesh.name,
              ...(probe.guard ? { guard: true } : {}),
            });
        }
    this.hair?.setJewelryContact?.(this.avatarRoot, probes, point => this.collision.distanceToSkin(point));
  }
  /** jewelry-joint-v1 : la chaîne puis la perle prennent chacune leur équilibre, l'une portant l'autre. */
  private hangPearl(piece: Piece) {
    const pendant = piece.pendant!,
      bead = piece.pearl!,
      down = new THREE.Vector3(0, -1, 0),
      rest = new THREE.Vector3(0, -1, 0);
    const fit = this.collision.hangFit(
      this.avatarRoot,
      piece.mesh,
      pendant,
      piece.probes!,
      piece.gravity!,
      JEWELRY_JOINT.chain,
      JEWELRY_JOINT.chainLoss,
    );
    piece.fit = fit;
    piece.sway!.limit = fit.limit;
    // L'appui (mèche, cou) porte la part de la gravité qui écarterait la pièce de son repos.
    const supportFrom = (basis: THREE.Quaternion, target: THREE.Quaternion) =>
      target.setFromUnitVectors(down.set(0, -1, 0).applyQuaternion(basis.invert()), rest);
    piece.support = supportFrom(
      piece.mesh.getWorldQuaternion(new THREE.Quaternion()).multiply(fit.rotation),
      piece.support ?? new THREE.Quaternion(),
    );
    // La perle se règle chaîne au repos, puis chacune reprend son balancement en cours.
    pendant.quaternion.copy(fit.rotation);
    pendant.updateWorldMatrix(true, true);
    const local = pendant.getWorldQuaternion(new THREE.Quaternion());
    const hang = gravityRest(
      bead.centre,
      down.set(0, -1, 0).applyQuaternion(local.clone().invert()),
      new THREE.Quaternion(),
    );
    bead.fit = this.collision.hangFit(
      this.avatarRoot,
      pendant,
      bead.mesh,
      bead.probes,
      hang,
      JEWELRY_JOINT.pearl,
      JEWELRY_JOINT.pearlLoss,
      bead.mesh.position.length() * fit.limit,
    );
    bead.limit = bead.sway.limit = bead.fit.limit;
    supportFrom(local.multiply(bead.fit.rotation), bead.support);
    piece.sway!.pose(piece.wanted!);
    this.applyMotion(piece);
    bead.sway.pose(bead.wanted);
    bead.mesh.quaternion.copy(bead.wanted).premultiply(bead.fit.rotation);
  }
  private applyMotion(piece: Piece) {
    const { pendant, fit, wanted } = piece;
    if (!pendant || !fit || !wanted) return;
    pendant.visible = true;
    if (fit.swing || piece.pearl) pendant.quaternion.copy(wanted).premultiply(fit.rotation);
    else pendant.quaternion.identity().slerp(wanted, fit.gain).premultiply(fit.rotation);
  }
  animate(seconds: number) {
    if (this.released || !Number.isFinite(seconds) || seconds <= this.motionSeconds) return;
    const delta = seconds - this.motionSeconds;
    this.motionSeconds = seconds;
    const speeds = new Map<string, number>();
    const scale = this.avatarRoot.getWorldScale(new THREE.Vector3()).x;
    for (const piece of this.pieces.values()) {
      if (!piece.pendant || !piece.sway || !piece.fit) continue;
      const before = piece.pendant.quaternion.clone();
      // Les deux pivots sont lus dans le monde et ramenés en mètres. Une orbite caméra ne les déplace pas.
      const basis = piece.mesh.getWorldQuaternion(new THREE.Quaternion()).multiply(piece.fit.rotation);
      const forcesAt = (mesh: THREE.Mesh, basis: THREE.Quaternion, damping = 1, support?: THREE.Quaternion) => {
        const gravity = new THREE.Vector3(0, -9.81, 0).applyQuaternion(basis.clone().invert());
        return {
          basis,
          pivot: mesh.getWorldPosition(new THREE.Vector3()).divideScalar(scale),
          gravity: support ? gravity.applyQuaternion(support) : gravity,
          damping: damping * (1 + 2 * (piece.cushion ?? 0)),
        };
      };
      piece.sway.advance(delta, piece.mesh.scale.x, piece.wanted!, {
        ...forcesAt(piece.pendant, basis, piece.fit.damping, piece.support),
        swing: piece.fit.swing,
      });
      this.applyMotion(piece);
      if (piece.pearl?.fit) {
        const { mesh: bead, sway, wanted, fit, support } = piece.pearl;
        sway.advance(
          delta,
          piece.mesh.scale.x,
          wanted,
          forcesAt(bead, piece.pendant.getWorldQuaternion(basis).multiply(fit.rotation), fit.damping, support),
        );
        bead.quaternion.copy(wanted).premultiply(fit.rotation);
      }
      speeds.set(piece.mesh.name, before.angleTo(piece.pendant.quaternion) / Math.min(delta, 0.1));
    }
    // Matrices visibles et picking natif partagent la même pose, y compris avant le prochain rendu.
    this.root.updateMatrixWorld(true);
    this.hair?.advanceJewelryContact?.(delta, speeds);
  }
  get pendantCount() {
    let count = 0;
    for (const piece of this.pieces.values()) if (piece.pendant) count++;
    return count;
  }
  get contactStats() {
    const pieces = [...this.pieces.values()].filter(piece => piece.fit),
      fits = pieces.flatMap(piece => (piece.pearl?.fit ? [piece.fit!, piece.pearl.fit] : [piece.fit!]));
    const lips = [...this.pieces.values()].flatMap(piece => (piece.lipContact ? [piece.lipContact] : []));
    return {
      corrected:
        pieces.filter(piece => piece.fit!.tiltDegrees > 0 || (piece.sway && piece.fit!.gain < 1)).length +
        lips.filter(fit => !fit.blocked && fit.tiltDegrees > 0).length,
      blocked: lips.filter(fit => fit.blocked).length,
      constrained: pieces.filter(
        piece => piece.fit!.blocked || (piece.sway && (piece.fit!.gain < 1 || piece.fit!.swing)),
      ).length,
      directional: fits.filter(fit => fit.swing).length,
      maximumRootContact: Math.max(0, ...fits.map(fit => fit.contact?.root ?? 0)),
      maximumPenetration: Math.max(0, ...fits.map(fit => fit.contact?.skin ?? 0)),
      maximumHairContact: Math.max(0, ...fits.map(fit => fit.contact?.hair ?? 0)),
      maximumTilt: Math.max(0, ...fits.map(fit => fit.tiltDegrees), ...lips.map(fit => fit.tiltDegrees)),
    };
  }
  get count() {
    return this.pieces.size;
  }
  get triangles() {
    return [...this.pieces.values()].flatMap(meshes).reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0);
  }
  get bytes() {
    return [...this.pieces.values()]
      .flatMap(meshes)
      .reduce(
        (sum, mesh) =>
          sum +
          mesh.geometry.index!.array.byteLength +
          Object.values(mesh.geometry.attributes).reduce((n, attribute) => n + attribute.array.byteLength, 0),
        0,
      );
  }
  dispose() {
    if (this.released) return;
    this.released = true;
    for (const piece of this.pieces.values()) releasePiece(piece);
    this.pieces.clear();
    this.anchors.clear();
    this.hair?.setJewelryContact?.(this.avatarRoot, []);
    this.collision.dispose();
    this.hair = null;
    this.materials.forEach(material => material.dispose());
    this.materials.clear();
    this.root.removeFromParent();
    this.accents.forEach(material => material.dispose());
    this.accents.clear();
  }
}
