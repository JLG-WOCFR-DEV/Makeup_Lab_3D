import * as THREE from 'three/webgpu';
import { HAIR_ALPHA_TEST, hairCoverageAt, type HairCoverage } from './avatar-hair';
import { JEWELRY_JOINT, JEWELRY_SWING_LIMIT, type PendantSwing } from './jewelry-physics';

/** Enveloppes conservatrices en mètres natifs, hors du solveur de maquillage. */
export const JEWELRY_CONTACT_V1 = 'pendant-contact-v1';
export const JEWELRY_CONTACT_V2 = 'jewelry-contact-v2';
export const JEWELRY_CONTACT_V3 = 'jewelry-contact-v3';
/**
 * v4 (avec jewelry-pendulum-v5) : la première pose essayée est l'équilibre de gravité, puis les plus petites inclinaisons
 * autour de lui qui dégagent la peau, affinées entre deux paliers. Sans pose libre près de la verticale, la recherche v3
 * reprend à l'identique.
 */
export const JEWELRY_CONTACT = 'jewelry-contact-v4';
const CLEARANCE = .00035, SWAY_ANGLE = .045, CELL = .0008;
// hair-fibres-v1/v2 : décollement maximal 1,8 mm + rayon maximal 0,07 mm.
const FIBRE_MARGIN = .0019;
// Favoriser quelques degrés d'écartement avant d'immobiliser le bijou.
const POSE_DEGREES = [0, 3, 6, 10, 15, 22, 30, 40, 55, 70, 85];
const POSES = POSE_DEGREES
  .flatMap(degrees => [1, .5, 0].map(gain => ({ degrees, gain })))
  .sort((a, b) => a.degrees + 12 * (1 - a.gain) - b.degrees - 12 * (1 - b.gain));
// v4 : la gravité d'abord. Inclinaison croissante, puis du balancement le plus libre au plus amorti.
const GRAVITY_POSES = [...POSES].sort((a, b) => a.degrees - b.degrees || b.gain - a.gain);
interface Face { triangle: THREE.Triangle; box: THREE.Box3; normal: THREE.Vector3; padding: number; indices: number[]; pinned: number[];
  coverage?: { mask: HairCoverage; uv: THREE.Vector2[]; span: number } }
interface Branch { box: THREE.Box3; children?: [Branch, Branch]; faces?: Face[] }
export interface ContactHair { root: THREE.Object3D; cards: readonly THREE.Mesh[]; coverageMask?: HairCoverage;
  resetJewelryContact?(): void; setJewelryContact?(root: THREE.Object3D, probes: readonly ContactProbe[], skinDistance?: (point: THREE.Vector3) => number): void;
  advanceJewelryContact?(delta: number, speeds: ReadonlyMap<string, number>): void }
export interface ContactProbe { centre: THREE.Vector3; radius: number; group?: string; guard?: boolean }
export interface PendantFit { rotation: THREE.Quaternion; gain: number; blocked: boolean; tiltDegrees: number;
  /** Résidu de l'enveloppe conservatrice, pas un motif de masquage. */
  contact?: { skin: number; hair: number; hairSurface: number; root: number; rootEnergy: number; score: number; hairEnergy: number }; damping?: number; swing?: PendantSwing }

/** Sphères couvrant l'arc entier, réutilisées par la réaction des mèches. */
export function pendantSweep(probes: readonly ContactProbe[], fit: PendantFit): ContactProbe[] {
  if(!fit.swing)return probes.map(p=>({centre:p.centre.clone().applyQuaternion(fit.rotation),radius:p.radius+p.centre.length()*SWAY_ANGLE*fit.gain}));
  const {axis:[x,z],min,max}=fit.swing,axis=new THREE.Vector3(x,0,z),rotation=new THREE.Quaternion();
  const count=Math.max(1,Math.ceil((max-min)/.011)),step=(max-min)/count,result:ContactProbe[]=[];
  for(let i=0;i<count;i++){
    rotation.setFromAxisAngle(axis,min+(i+.5)*step).premultiply(fit.rotation);
    for(const probe of probes){
      const lever=Math.sqrt(Math.max(0,probe.centre.lengthSq()-probe.centre.dot(axis)**2));
      result.push({centre:probe.centre.clone().applyQuaternion(rotation),radius:probe.radius+2*lever*Math.sin(step/4)});
    }
  }
  // Protéger aussi la pose exacte de repos ; la couverture de tout l'arc ne suffit pas
  // à empêcher qu'une déviation déplace un petit résidu d'une sonde vers une autre.
  for(const probe of probes)result.push({centre:probe.centre.clone().applyQuaternion(fit.rotation),radius:probe.radius,guard:true});
  return result;
}

function tree(faces: Face[]): Branch {
  const box = new THREE.Box3(); for (const face of faces) box.union(face.box);
  if (faces.length <= 8) return { box, faces };
  const size = box.getSize(new THREE.Vector3()), axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  faces.sort((a, b) => a.box.min[axis] + a.box.max[axis] - b.box.min[axis] - b.box.max[axis]);
  const half = Math.floor(faces.length / 2);
  return { box, children: [tree(faces.slice(0, half)), tree(faces.slice(half))] };
}
const boxDistanceSq = (box: THREE.Box3, p: THREE.Vector3) => {
  const x = Math.max(box.min.x - p.x, 0, p.x - box.max.x), y = Math.max(box.min.y - p.y, 0, p.y - box.max.y), z = Math.max(box.min.z - p.z, 0, p.z - box.max.z);
  return x * x + y * y + z * z;
};
function facesFor(meshes: readonly THREE.Mesh[], root: THREE.Object3D, region: THREE.Box3, hair: boolean, mask?: HairCoverage) {
  const faces: Face[] = [], inverse = root.matrixWorld.clone().invert(), delta = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const matrix = inverse.clone().multiply(mesh.matrixWorld), scale = matrix.getMaxScaleOnAxis();
    const g = mesh.geometry, p = g.getAttribute('position'), index = g.index, morphs = hair ? g.morphAttributes.position ?? [] : [];
    const paddingAt = (i: number) => {
      let bound = hair ? FIBRE_MARGIN * Math.max(1, scale) : 0;
      for (const morph of morphs) bound += delta.fromBufferAttribute(morph, i).length() * scale;
      return bound;
    };
    for (let start = 0, count = index?.count ?? p.count; start < count; start += 3) {
      const ids = [0, 1, 2].map(j => index ? index.getX(start + j) : start + j);
      const points = ids.map(i => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(matrix));
      const padding = Math.max(...ids.map(paddingAt));
      const box = new THREE.Box3().setFromPoints(points).expandByScalar(padding);
      if (hair && !box.intersectsBox(region)) continue;
      const triangle = new THREE.Triangle(points[0]!, points[1]!, points[2]!), normal = triangle.getNormal(new THREE.Vector3());
      const uv = g.getAttribute('uv');
      const coverage = mask && uv ? { mask, uv: ids.map(i => new THREE.Vector2(uv.getX(i), uv.getY(i))),
        span: Math.max(triangle.a.distanceTo(triangle.b), triangle.b.distanceTo(triangle.c), triangle.c.distanceTo(triangle.a), 1e-6) } : undefined;
      const pinned = ids.map(i => Number(hair && morphs.every(m => m.getX(i) === 0 && m.getY(i) === 0 && m.getZ(i) === 0)));
      if (normal.lengthSq() > .5) faces.push({ triangle, normal, box, padding, indices: ids, pinned, coverage });
    }
  }
  return faces;
}

/** Chaque sphère couvre des triangles entiers, pas seulement quelques sommets. */
export function pendantProbes(geometry: THREE.BufferGeometry): ContactProbe[] {
  const p = geometry.getAttribute('position'), index = geometry.index, buckets = new Map<string, ContactProbe>();
  const add = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, depth = 0) => {
    const edges = [a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)];
    const largest = Math.max(...edges);
    if (largest > CELL * CELL * 4 && depth < 12) {
      if (edges[0] === largest) { const m = a.clone().add(b).multiplyScalar(.5); add(a, m, c, depth + 1); add(m, b, c, depth + 1); }
      else if (edges[1] === largest) { const m = b.clone().add(c).multiplyScalar(.5); add(a, b, m, depth + 1); add(a, m, c, depth + 1); }
      else { const m = c.clone().add(a).multiplyScalar(.5); add(a, b, m, depth + 1); add(m, b, c, depth + 1); }
      return;
    }
    const centre = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    const key = [centre.x, centre.y, centre.z].map(v => Math.floor(v / CELL)).join(',');
    let probe = buckets.get(key);
    if (!probe) { probe = { centre, radius: 0 }; buckets.set(key, probe); }
    probe.radius = Math.max(probe.radius, probe.centre.distanceTo(a), probe.centre.distanceTo(b), probe.centre.distanceTo(c));
  };
  for (let i = 0, count = index?.count ?? p.count; i < count; i += 3) {
    const vertices = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(i + j) : i + j));
    add(vertices[0]!, vertices[1]!, vertices[2]!);
  }
  // Les sondes touchant les 1,5 mm autour du pivot appartiennent au raccord.
  return [...buckets.values()].filter(probe => probe.centre.length() - probe.radius > .0015);
}

export class JewelryCollision {
  private skinTree: Branch | null = null;
  private hairTree: Branch | null = null;
  private closest = new THREE.Vector3();
  private point = new THREE.Vector3();
  private toRoot = new THREE.Matrix4();
  private euler = new THREE.Euler();
  private rotation = new THREE.Quaternion();
  private skinFaces: Face[] = [];
  private skinGeometry: THREE.BufferGeometry | null = null;
  private barycentric = new THREE.Vector3();
  private coverageUV = new THREE.Vector2();
  private coverageSample = new THREE.Vector2();
  lastBuildMs = 0;
  rebuild(root: THREE.Object3D, skin: THREE.Mesh, hair: ContactHair | null, anchors: readonly THREE.Vector3[]) {
    const started = performance.now();
    root.updateWorldMatrix(true, true);
    const region = new THREE.Box3().setFromPoints([...anchors]).expandByScalar(.075);
    if (this.skinTree && this.skinGeometry === skin.geometry) {
      const matrix = root.matrixWorld.clone().invert().multiply(skin.matrixWorld), p = skin.geometry.getAttribute('position');
      for (const face of this.skinFaces) {
        face.triangle.a.fromBufferAttribute(p, face.indices[0]!).applyMatrix4(matrix);
        face.triangle.b.fromBufferAttribute(p, face.indices[1]!).applyMatrix4(matrix);
        face.triangle.c.fromBufferAttribute(p, face.indices[2]!).applyMatrix4(matrix);
        face.box.makeEmpty().expandByPoint(face.triangle.a).expandByPoint(face.triangle.b).expandByPoint(face.triangle.c);
        face.triangle.getNormal(face.normal);
      }
      const refit = (branch: Branch) => {
        branch.box.makeEmpty();
        if (branch.children) for (const child of branch.children) { refit(child); branch.box.union(child.box); }
        else for (const face of branch.faces!) branch.box.union(face.box);
      };
      refit(this.skinTree);
    } else {
      this.skinFaces = facesFor([skin], root, region, false); this.skinGeometry = skin.geometry; this.skinTree = tree(this.skinFaces.slice());
    }
    // Enveloppe de toutes les flexions signées : pas de reconstruction à chaque frame.
    // La couverture alpha retire les trous ; la réserve de flexion reste conservatrice.
    this.hairTree = hair ? tree(facesFor(hair.cards, root, region, true, hair.coverageMask)) : null;
    this.lastBuildMs = performance.now() - started;
  }
  private skinDistance(point: THREE.Vector3) {
    let best = Infinity, sign = 1;
    const visit = (branch: Branch) => {
      if (boxDistanceSq(branch.box, point) > best) return;
      if (branch.children) {
        const [a, b] = branch.children;
        if (boxDistanceSq(a.box, point) < boxDistanceSq(b.box, point)) { visit(a); visit(b); } else { visit(b); visit(a); }
      } else for (const face of branch.faces!) {
        face.triangle.closestPointToPoint(point, this.closest);
        const distance = point.distanceToSquared(this.closest);
        if (distance < best) { best = distance; sign = this.closest.subVectors(point, this.closest).dot(face.normal) < 0 ? -1 : 1; }
      }
    };
    if (this.skinTree) visit(this.skinTree);
    return Math.sqrt(best) * sign;
  }
  distanceToSkin(point: THREE.Vector3) { return this.skinDistance(point); }
  private hairIntersects(point: THREE.Vector3, radius: number) {
    const visit = (branch: Branch): boolean => {
      if (boxDistanceSq(branch.box, point) > radius * radius) return false;
      if (branch.children) return visit(branch.children[0]) || visit(branch.children[1]);
      return branch.faces!.some(face => {
        face.triangle.closestPointToPoint(point, this.closest);
        return point.distanceToSquared(this.closest) < (radius + face.padding) ** 2 && this.covered(face, radius);
      });
    };
    return this.hairTree ? visit(this.hairTree) : false;
  }
  private covered(face: Face, radius: number) {
    if (!face.coverage) return true;
    const { mask, uv, span } = face.coverage;
    face.triangle.getBarycoord(this.closest, this.barycentric);
    this.coverageUV.set(0, 0);
    for (let i = 0; i < 3; i++) this.coverageUV.addScaledVector(uv[i]!, this.barycentric.getComponent(i));
    if (hairCoverageAt(mask, this.coverageUV) > HAIR_ALPHA_TEST) return true;
    // Échantillonner aussi le voisinage du contact pour ne pas traverser une fibre située à côté du centre.
    for (let i = 1; i < 3; i++) for (const sign of [-1, 1]) {
      this.coverageSample.subVectors(uv[i]!, uv[0]!).multiplyScalar(sign * radius / span).add(this.coverageUV);
      if (hairCoverageAt(mask, this.coverageSample) > HAIR_ALPHA_TEST) return true;
    }
    return false;
  }
  private hairDepth(point: THREE.Vector3, radius: number) {
    let envelope = 0, surface = 0, root = 0;
    const visit = (branch: Branch) => {
      if (boxDistanceSq(branch.box, point) > radius * radius) return;
      if (branch.children) { visit(branch.children[0]); visit(branch.children[1]); }
      else for (const face of branch.faces!) {
        if (boxDistanceSq(face.box, point) > radius * radius) continue;
        face.triangle.closestPointToPoint(point, this.closest);
        const distance = point.distanceTo(this.closest);
        if (radius + face.padding - distance <= envelope && radius - distance <= surface && radius - distance <= root) continue;
        if (!this.covered(face, radius)) continue;
        envelope = Math.max(envelope, radius + face.padding - distance);
        surface = Math.max(surface, radius - distance);
        face.triangle.getBarycoord(this.closest, this.barycentric);
        const fixed = face.pinned.reduce((sum, pinned, i) => sum + pinned * this.barycentric.getComponent(i), 0);
        root = Math.max(root, (radius - distance) * fixed);
      }
    };
    if (this.hairTree) visit(this.hairTree);
    return { envelope, surface, root };
  }
  /** Coût de contact continu : peau prioritaire, cartes ensuite, réserve de flexion souple. */
  measure(probes: readonly ContactProbe[], carrier: THREE.Matrix4, pivot: THREE.Vector3, scale: number, rotation: THREE.Quaternion, gain = 0) {
    let skin = 0, hair = 0, hairSurface = 0, root = 0, rootEnergy = 0, energy = 0, hairEnergy = 0;
    for (const probe of probes) {
      this.point.copy(probe.centre).applyQuaternion(rotation).add(pivot).applyMatrix4(carrier);
      const radius = scale * (probe.radius + probe.centre.length() * SWAY_ANGLE * gain) + CLEARANCE;
      const depth = Math.max(0, radius - this.skinDistance(this.point)), h = this.hairDepth(this.point, radius);
      skin = Math.max(skin, depth); hair = Math.max(hair, h.envelope); hairSurface = Math.max(hairSurface, h.surface);
      root = Math.max(root, h.root); rootEnergy += h.root * h.root;
      hairEnergy += h.surface * h.surface;
      energy += 10000 * depth * depth + 100 * h.surface * h.surface + h.envelope * h.envelope;
    }
    return { skin, hair, hairSurface, root, hairEnergy: hairEnergy / Math.max(1, probes.length), rootEnergy: rootEnergy / Math.max(1, probes.length), score: energy / Math.max(1, probes.length) + 10000 * skin * skin + 100 * hairSurface * hairSurface + hair * hair };
  }
  /** Vérifie toute l'enveloppe du balancement autour de la pose choisie. */
  clear(probes: readonly ContactProbe[], carrier: THREE.Matrix4, pivot: THREE.Vector3, scale: number, rotation: THREE.Quaternion, gain: number) {
    for (const probe of probes) {
      this.point.copy(probe.centre).applyQuaternion(rotation).add(pivot).applyMatrix4(carrier);
      const radius = scale * (probe.radius + probe.centre.length() * SWAY_ANGLE * gain) + CLEARANCE;
      if (this.skinDistance(this.point) < radius || this.hairIntersects(this.point, radius)) return false;
    }
    return true;
  }
  fit(root: THREE.Object3D, carrier: THREE.Mesh, pendant: THREE.Mesh, probes: readonly ContactProbe[], animated = true, model: typeof JEWELRY_CONTACT | typeof JEWELRY_CONTACT_V3 | typeof JEWELRY_CONTACT_V2 = JEWELRY_CONTACT, gravity?: THREE.Quaternion): PendantFit {
    this.toRoot.copy(root.matrixWorld).invert().multiply(carrier.matrixWorld);
    const scale = this.toRoot.getMaxScaleOnAxis();
    if (model === JEWELRY_CONTACT && gravity) {
      // Au repos, la pendante ne s'écarte de la verticale que de l'inclinaison nécessaire pour dégager la peau
      // (enveloppe statique, affinée entre deux paliers) ; son balancement garde ensuite la liberté qui passe.
      const pose = (degrees: number, direction: number) => { const a = THREE.MathUtils.degToRad(degrees);
        return this.rotation.copy(gravity).multiply(new THREE.Quaternion().setFromEuler(this.euler.set(-a * Math.cos(direction), 0, a * Math.sin(direction)))); };
      for (const { degrees, gain } of GRAVITY_POSES) {
        if (!animated && gain !== 0) continue;
        for (const direction of degrees === 0 ? [0] : [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI]) {
          if (!this.clear(probes, this.toRoot, pendant.position, scale, pose(degrees, direction), gain)) continue;
          let tilt = degrees;
          if (degrees > 0) {
            let low = POSE_DEGREES[POSE_DEGREES.indexOf(degrees) - 1]!, high = degrees;
            for (let i = 0; i < 7; i++) { const middle = (low + high) / 2; if (this.clear(probes, this.toRoot, pendant.position, scale, pose(middle, direction), 0)) high = middle; else low = middle; }
            tilt = high; pose(high, direction);
          }
          const freedom = [1, .5, 0].find(g => g <= gain && (!animated ? g === 0 : true) && this.clear(probes, this.toRoot, pendant.position, scale, this.rotation, g)) ?? 0;
          return this.directionalSwing({ rotation: this.rotation.clone(), gain: freedom, blocked: false, tiltDegrees: tilt }, pendant, probes, scale, animated);
        }
      }
    }
    for (const { degrees, gain } of POSES) {
      if (!animated && gain !== 0) continue;
      for (const direction of degrees === 0 ? [0] : [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI]) {
        const angle = THREE.MathUtils.degToRad(degrees);
        this.rotation.setFromEuler(this.euler.set(-angle * Math.cos(direction), 0, angle * Math.sin(direction)));
        if (this.clear(probes, this.toRoot, pendant.position, scale, this.rotation, gain)) {
          const fit = { rotation: this.rotation.clone(), gain, blocked: false, tiltDegrees: degrees };
          return model === JEWELRY_CONTACT_V2 ? fit : this.directionalSwing(fit,pendant,probes,scale,animated);
        }
      }
    }
    const previous = this.constrainedFit(pendant, probes, scale, animated);
    return model === JEWELRY_CONTACT_V2 ? previous : this.directionalSwing(this.rootFit(previous, pendant, probes, scale, animated),pendant,probes,scale,animated);
  }
  /**
   * jewelry-joint-v1 : pose d'un corps suspendu par une charnière. La peau est un obstacle ferme ; les cheveux pèsent
   * comme un appui souple, en concurrence avec la gravité : ils écartent la pièce, sans la tenir à l'horizontale.
   */
  hangFit(root: THREE.Object3D, carrier: THREE.Mesh, pendant: THREE.Mesh, probes: readonly ContactProbe[], gravity: THREE.Quaternion, limit: number, loss: number, reach = 0): PendantFit & { limit: number } {
    this.toRoot.copy(root.matrixWorld).invert().multiply(carrier.matrixWorld);
    const scale = this.toRoot.getMaxScaleOnAxis(), pivot = pendant.position;
    // `reach` : débattement de la pièce qui porte la charnière.
    const points = reach ? probes.map(probe => ({ centre: probe.centre, radius: probe.radius + reach })) : probes;
    const tilt = new THREE.Quaternion(), candidate = new THREE.Quaternion();
    const at = (degrees: number, direction: number) => { const a = THREE.MathUtils.degToRad(degrees);
      return candidate.copy(gravity).multiply(tilt.setFromEuler(this.euler.set(-a * Math.cos(direction), 0, a * Math.sin(direction)))); };
    const cost = (c: ReturnType<JewelryCollision['measure']>, degrees: number) => 7.5 * (1 - Math.cos(THREE.MathUtils.degToRad(degrees))) + c.hairEnergy / .0027 ** 2 + 1e10 * c.skin * c.skin;
    let best = { degrees: 0, direction: 0, contact: this.measure(points, this.toRoot, pivot, scale, at(0, 0)), cost: 0 };
    best.cost = cost(best.contact, 0);
    const offer = (degrees: number, direction: number) => {
      if (!(degrees > 0)) return;
      const contact = this.measure(points, this.toRoot, pivot, scale, at(degrees, direction)), value = cost(contact, degrees);
      if (value < best.cost - 1e-12) best = { degrees, direction, contact, cost: value };
    };
    if (best.contact.skin > 1e-7 || best.contact.hairSurface > 1e-7) {
      for (const degrees of [4, 8, 13, 20, JEWELRY_JOINT.hang]) for (let i = 0; i < 12; i++) offer(degrees, i * Math.PI / 6);
      // La peau seule peut exiger davantage ; les cheveux, jamais.
      if (best.contact.skin > 1e-7) for (const degrees of [40, 55, 70]) for (let i = 0; i < 12; i++) offer(degrees, i * Math.PI / 6);
      for (let pass = 0, turn = Math.PI / 12, slope = 3; pass < 6; pass++, turn /= 2, slope /= 2) {
        const { degrees, direction } = best;
        offer(degrees - slope, direction); offer(degrees + slope, direction); offer(degrees, direction - turn); offer(degrees, direction + turn);
      }
    }
    const rotation = at(best.degrees, best.direction).clone(), { contact } = best;
    const free = [1, .75, .5, .25, .1].find(part => this.measure(points, this.toRoot, pivot, scale, rotation, part * limit / SWAY_ANGLE).skin <= Math.max(1e-7, contact.skin));
    const room = limit * (free ?? 0);
    // `gain` reste la part d'enveloppe libre exposée aux diagnostics ; le pendule, lui, est borné par `limit`.
    return { rotation, gain: Math.min(1, room / SWAY_ANGLE), limit: room, contact, tiltDegrees: best.degrees, blocked: contact.skin > 1e-7 || best.degrees > 0 || contact.hairSurface > .0001,
      // Frottement des mèches, progressif avec la profondeur du contact.
      damping: loss + JEWELRY_JOINT.damping * Math.min(1, contact.hairSurface / .0027) };
  }
  /** Préparer une direction libre, puis vérifier les arcs balayés, plutôt qu'une sphère dans toutes les directions. */
  private directionalSwing(fit:PendantFit,pendant:THREE.Mesh,probes:readonly ContactProbe[],scale:number,animated:boolean):PendantFit {
    if(!animated||fit.gain===1)return fit;
    const baseline=fit.contact??this.measure(probes,this.toRoot,pendant.position,scale,fit.rotation);
    if(baseline.skin>1e-7)return fit;
    const q=new THREE.Quaternion(),axis=new THREE.Vector3(),down=new THREE.Vector3(0,-1,0),moved=new THREE.Vector3();
    const allowed=(contact:typeof baseline)=>contact.skin<1e-7&&contact.root<=baseline.root+.000005&&contact.hairSurface<=baseline.hairSurface+.00002;
    const at=(angle:number,points:readonly ContactProbe[])=>{
      q.setFromAxisAngle(axis,angle).premultiply(fit.rotation);
      if(moved.copy(down).applyQuaternion(q).dot(down)<Math.cos(THREE.MathUtils.degToRad(88)))return false;
      return allowed(this.measure(points,this.toRoot,pendant.position,scale,q));
    };
    // Les petits échantillons classent les axes ; seule la vérification intégrale peut les accepter.
    const coarse=probes.filter((_,i)=>i%Math.max(1,Math.ceil(probes.length/48))===0);
    const candidates:Array<{axis:[number,number];width:number}>=[];
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/8;axis.set(Math.cos(angle),0,Math.sin(angle));let width=0;
      for(const sign of [-1,1])for(let step=1;step<=4;step++){
        if(!at(sign*JEWELRY_SWING_LIMIT*step/4,coarse))break;
        width+=JEWELRY_SWING_LIMIT/4;
      }
      candidates.push({axis:[axis.x,axis.z],width});
    }
    candidates.sort((a,b)=>b.width-a.width);
    let chosen:PendantSwing|undefined,width=2*JEWELRY_SWING_LIMIT*fit.gain;
    for(const candidate of candidates.slice(0,2)){
      axis.set(candidate.axis[0],0,candidate.axis[1]);
      const levers=probes.map(p=>Math.sqrt(Math.max(0,p.centre.lengthSq()-p.centre.dot(axis)**2)));
      const covered=(lo:number,hi:number,depth=0):boolean=>{
        if(!at(hi,probes))return false;
        const mid=(lo+hi)/2,half=Math.abs(hi-lo)/2;
        const swept=probes.map((p,i)=>({centre:p.centre,radius:p.radius+2*levers[i]!*Math.sin(half/2)}));
        if(at(mid,swept))return true;
        return depth<3&&covered(lo,mid,depth+1)&&covered(mid,hi,depth+1);
      };
      const range=[0,0];
      for(const [i,sign] of [[0,-1],[1,1]] as const)for(let step=1;step<=8;step++){
        const next=sign*JEWELRY_SWING_LIMIT*step/8;
        if(!covered(range[i]!,next))break;
        range[i]=next;
      }
      if(range[1]!-range[0]!>width+1e-7){width=range[1]!-range[0]!;chosen={axis:candidate.axis,min:range[0]!,max:range[1]!};}
    }
    return chosen?{...fit,contact:baseline,swing:chosen,gain:Math.max(-chosen.min,chosen.max)/JEWELRY_SWING_LIMIT}:fit;
  }
  /** Les zones ancrées ne peuvent pas céder : le métal présente d'abord son profil à ces contacts. */
  private rootFit(previous: PendantFit, pendant: THREE.Mesh, probes: readonly ContactProbe[], scale: number, animated: boolean): PendantFit {
    const baseline = previous.contact!;
    const axes = [new THREE.Vector3(1,0,0), new THREE.Vector3(0,1,0), new THREE.Vector3(0,0,1)];
    const turn = new THREE.Quaternion(), candidate = new THREE.Quaternion(), down = new THREE.Vector3(0,-1,0), moved = new THREE.Vector3();
    const measure = (q:THREE.Quaternion) => this.measure(probes,this.toRoot,pendant.position,scale,q);
    const cost = (c:ReturnType<typeof measure>) => c.score + 1e8*c.skin*c.skin + 10000*(c.root*c.root+c.rootEnergy);
    const legal = (q:THREE.Quaternion) => moved.copy(down).applyQuaternion(q).dot(down)>=Math.cos(THREE.MathUtils.degToRad(88));
    // Une longueur souple peut céder dans sa réserve de 2,7 mm ; une racine ne le peut pas.
    const surfaceBudget=baseline.root>1e-6?Math.max(baseline.hairSurface,.0027):baseline.hairSurface+(baseline.skin>1e-7?.00002:1e-7);
    const admissible = (c:ReturnType<typeof measure>) => c.skin<=Math.max(1e-7,baseline.skin) && c.hairSurface<=surfaceBudget && c.root<=baseline.root+1e-7;
    const seeds = [{rotation:previous.rotation.clone(), contact:baseline}];
    if(baseline.root>1e-6){
      const coarse=probes.filter((_,i)=>i%Math.max(1,Math.ceil(probes.length/64))===0), starts:Array<{rotation:THREE.Quaternion;value:number}>=[];
      const tilt=new THREE.Quaternion();
      for(const degrees of [0,20,40,60,80])for(let direction=0;direction<(degrees?12:1);direction++){
        const angle=THREE.MathUtils.degToRad(degrees),azimuth=direction*Math.PI/6;
        tilt.setFromEuler(new THREE.Euler(-angle*Math.cos(azimuth),0,angle*Math.sin(azimuth)));
        for(let spin=0;spin<8;spin++){
          candidate.copy(tilt).multiply(turn.setFromAxisAngle(axes[1]!,spin*Math.PI/4));
          if(!legal(candidate))continue;
          const c=this.measure(coarse,this.toRoot,pendant.position,scale,candidate);
          starts.push({rotation:candidate.clone(),value:cost(c)});
        }
      }
      starts.sort((a,b)=>a.value-b.value);
      for(const start of starts.slice(0,12)){
        const contact=measure(start.rotation);
        if(admissible(contact))seeds.push({rotation:start.rotation,contact});
      }
    }
    for(const axis of axes)for(const degrees of [-30,-12,12,30]){
      candidate.copy(previous.rotation).multiply(turn.setFromAxisAngle(axis,THREE.MathUtils.degToRad(degrees)));
      if(!legal(candidate))continue;
      const contact=measure(candidate);
      if(admissible(contact))seeds.push({rotation:candidate.clone(),contact});
    }
    seeds.sort((a,b)=>cost(a.contact)-cost(b.contact));
    let best=previous.rotation.clone(),contact=baseline;
    for(const seed of seeds.slice(0,2)){
      const pose=seed.rotation.clone();let current=seed.contact;
      for(const step of [5,2,.5,.1,.025])for(let pass=0;pass<2;pass++){
        let improved=false;
        for(const axis of axes)for(const sign of [-1,1]){
          candidate.copy(pose).multiply(turn.setFromAxisAngle(axis,THREE.MathUtils.degToRad(step*sign)));
          if(!legal(candidate))continue;
          const next=measure(candidate);
          if(admissible(next)&&cost(next)<cost(current)-1e-15){pose.copy(candidate);current=next;improved=true;}
        }
        if(!improved)break;
      }
      if(cost(current)<cost(contact)){best.copy(pose);contact=current;}
    }
    // Une nouvelle orientation exige sa propre enveloppe : ne pas réutiliser le gain de v2.
    let gain=0;
    if(animated&&contact.skin<1e-7&&contact.hairSurface<1e-7)for(const g of [1,.5,.25,.1]){
      const sweep=this.measure(probes,this.toRoot,pendant.position,scale,best,g);
      if(sweep.skin<1e-7&&sweep.hairSurface<1e-7&&sweep.hair<=contact.hair+.0002){gain=g;break;}
    }
    return {rotation:best,gain,contact,blocked:contact.skin>1e-7||contact.hair>1e-7,
      tiltDegrees:THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(moved.copy(down).applyQuaternion(best).dot(down),-1,1))),
      damping:contact.hair>1e-7?3:1};
  }
  private constrainedFit(pendant: THREE.Mesh, probes: readonly ContactProbe[], scale: number, animated: boolean): PendantFit {
    // Recherche grossière bornée, puis ajustement continu sur TOUS les triangles du bijou.
    // Le roulis manquait à v1 : une créole peut présenter son profil à une mèche.
    const stride = Math.max(1, Math.ceil(probes.length / 32)), coarse = probes.filter((_, i) => i % stride === 0);
    const y = new THREE.Vector3(0, 1, 0), roll = new THREE.Quaternion(), candidate = new THREE.Quaternion();
    const score = (q: THREE.Quaternion, points: readonly ContactProbe[]) => this.measure(points, this.toRoot, pendant.position, scale, q).score;
    const seeds: { rotation: THREE.Quaternion; score: number }[] = [];
    const offer = (q: THREE.Quaternion) => {
      const value = score(q, coarse);
      if (seeds.length < 6 || value < seeds[seeds.length - 1]!.score) {
        seeds.push({ rotation: q.clone(), score: value }); seeds.sort((a, b) => a.score - b.score); seeds.length = Math.min(seeds.length, 6);
      }
    };
    for (const degrees of [0, 20, 40, 60, 85]) for (let direction = 0; direction < (degrees ? 12 : 1); direction++) {
      const angle = THREE.MathUtils.degToRad(degrees), azimuth = direction * Math.PI / 6;
      const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-angle * Math.cos(azimuth), 0, angle * Math.sin(azimuth)));
      for (const spin of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4]) offer(candidate.copy(tilt).multiply(roll.setFromAxisAngle(y, spin)));
    }
    seeds.forEach(seed => { seed.score = score(seed.rotation, probes); }); seeds.sort((a, b) => a.score - b.score);
    let best = seeds[0]!.rotation.clone(), bestScore = seeds[0]!.score;
    const axes = [new THREE.Vector3(1, 0, 0), y, new THREE.Vector3(0, 0, 1)];
    const down = new THREE.Vector3(0, -1, 0), moved = new THREE.Vector3();
    for (const seed of seeds.slice(0, 2)) {
      let pose = seed.rotation.clone(), value = score(pose, probes);
      for (const step of [10, 4, 1, .25]) for (let iteration = 0; iteration < 2; iteration++) {
        let improved = false;
        for (const axis of axes) for (const sign of [-1, 1]) {
          candidate.copy(pose).multiply(roll.setFromAxisAngle(axis, THREE.MathUtils.degToRad(step * sign)));
          // La pièce reste sous son attache, même si une pose retournée réduirait le coût.
          if (moved.copy(down).applyQuaternion(candidate).dot(down) < Math.cos(THREE.MathUtils.degToRad(88))) continue;
          const next = score(candidate, probes);
          if (next < value - 1e-15) { pose.copy(candidate); value = next; improved = true; }
        }
        if (!improved) break;
      }
      if (value < bestScore) { best.copy(pose); bestScore = value; }
    }
    const contact = this.measure(probes, this.toRoot, pendant.position, scale, best);
    let gain = 0;
    if (animated && contact.skin < 1e-7 && contact.hairSurface < 1e-7) {
      // Une mèche souple peut occuper sa réserve de flexion sans annuler toute oscillation.
      for (const g of [1, .5, .25, .1]) {
        const envelope = this.measure(probes, this.toRoot, pendant.position, scale, best, g);
        if (envelope.skin < 1e-7 && envelope.hairSurface < 1e-7 && envelope.hair <= contact.hair + .0002) { gain = g; break; }
      }
    }
    const tiltDegrees = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(moved.copy(down).applyQuaternion(best).dot(down), -1, 1)));
    return { rotation: best, gain, blocked: contact.skin > 1e-7 || contact.hair > 1e-7, tiltDegrees, contact,
      damping: contact.hair > 1e-7 ? 3 : 1 };
  }
  dispose() { this.skinTree = null; this.hairTree = null; this.skinFaces = []; this.skinGeometry = null; }
}
