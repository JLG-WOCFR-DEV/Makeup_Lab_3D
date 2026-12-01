import { hasWideBrowMask } from '../../../packages/domain/src/outer-skin';
import * as THREE from 'three/webgpu';
import {
  hasMascaraProfile,
  type BrushStroke,
  type CanonicalUV,
  type FaceRegion,
  type MakeupLook,
} from '../../../packages/domain/src';
import { regionClassifier, type CanonicalFace } from '../../../packages/face-canonical/src/model';
import { cardComponents } from './fiber-groom';
import {
  clumpGroups,
  emptyContactReport,
  solveFiberContacts,
  type ContactFiber,
  type ContactReport,
} from './fiber-contact';
import { bareCoating, hasMascaraFilm, MASCARA_FILM_VOLUME, type GroomCoating } from './groom-coating';
import { FiberReconstruction } from './fiber-reconstruction';
import { FiberContactJob } from './fiber-contact-job';
import { packContacts, contactPositions, type ContactResult } from './fiber-contact-data';

/** `region` : masque v4 historique ; `regionV8` : masque v8, lu pour les looks v0.21. */
type Section = {
  section: number;
  ids: number[];
  uv: CanonicalUV;
  region: FaceRegion | null;
  regionV8: FaceRegion | null;
  radius: number;
};
type Fiber = {
  sections: Section[];
  group: string;
  region: FaceRegion | null;
  regionV8: FaceRegion | null;
  state: State;
  points: THREE.Vector3[];
};
type Frames = Map<State, Map<string, Float32Array>>;
type State = {
  reconstruction: FiberReconstruction;
  mesh: THREE.Mesh;
  toRoot: THREE.Matrix4;
  toLocal: THREE.Matrix4;
  normalToRoot: THREE.Matrix3;
  normalToLocal: THREE.Matrix3;
  base: Map<string, Float32Array>;
};

/** Projection v3 après le coiffage individuel. Ne modifie jamais son repos ni son journal. */
export class FiberInteractions {
  private wide = false;
  private renderVolume = false;
  private states: State[] = [];
  private fibers: Fiber[] = [];
  private revision = -1;
  private job = new FiberContactJob();
  private input: Float64Array | null = null;
  private cached: ContactResult | null = null;
  private frame: Frames | null = null;
  private offsets: THREE.Vector3[][] | null = null;
  pending = false;
  get error() {
    return this.job.error;
  }
  dispose() {
    this.job.dispose();
    this.input = null;
    this.pending = false;
  }
  private key = '';
  private selected: Fiber[] = [];
  private groups: number[][] = [];
  report: ContactReport = emptyContactReport();
  constructor(root: THREE.Object3D, meshes: THREE.Mesh[], face: CanonicalFace) {
    const classifyV4 = regionClassifier(face, 'p1-regions-v4'),
      classifyV8 = regionClassifier(face, 'p1-regions-v8');
    root.updateMatrixWorld(true);
    for (const mesh of meshes) {
      const g = mesh.geometry,
        p = g.getAttribute('position'),
        uv = g.getAttribute('makeupUV') ?? g.getAttribute('browCanonicalUV'),
        t = g.getAttribute('fiberT') ?? g.getAttribute('uv');
      if (!uv || !t || !g.getAttribute('normal')) continue;
      const toRoot = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      const toLocal = toRoot.clone().invert();
      const sectionIds: number[][] = [],
        collected: Omit<Fiber, 'state'>[] = [];
      for (const ids of cardComponents(g)) {
        const rows = new Map<number, number[]>();
        for (const id of ids) {
          const key = Math.round((t.itemSize === 1 ? t.getX(id) : t.getY(id)) * 1e5),
            row = rows.get(key) ?? [];
          row.push(id);
          rows.set(key, row);
        }
        const points: THREE.Vector3[] = [];
        const sections = [...rows.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([, ids]) => {
            const vertices = ids.map(id => new THREE.Vector3().fromBufferAttribute(p, id).applyMatrix4(toRoot));
            const centre = vertices.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(ids.length);
            points.push(centre);
            const point = {
              u: ids.reduce((s, id) => s + uv.getX(id), 0) / ids.length,
              v: ids.reduce((s, id) => s + uv.getY(id), 0) / ids.length,
            };
            const section = sectionIds.length;
            sectionIds.push(ids);
            return {
              section,
              ids,
              uv: point,
              region: classifyV4(point),
              regionV8: classifyV8(point),
              radius: Math.max(...vertices.map(p => p.distanceTo(centre))),
            };
          });
        // Une fibre de la seule queue v8 n'existe pas pour les anciens looks : son classement v4 reste nul, comme avant.
        const region = sections.find(s => s.region)?.region ?? null,
          regionV8 = sections.find(s => s.regionV8)?.regionV8 ?? null,
          named = region ?? regionV8;
        if (!named || sections.length < 4) continue;
        const group = named.endsWith('Eyelashes')
          ? `${named}:${points.at(-1)!.y > points[0]!.y ? 'upper' : 'lower'}`
          : named;
        collected.push({ sections, group, region, regionV8, points });
      }
      const state: State = {
        reconstruction: new FiberReconstruction(sectionIds),
        mesh,
        toRoot,
        toLocal,
        normalToRoot: new THREE.Matrix3().getNormalMatrix(toRoot),
        normalToLocal: new THREE.Matrix3().getNormalMatrix(toLocal),
        base: new Map(),
      };
      this.states.push(state);
      for (const fiber of collected) this.fibers.push({ ...fiber, state });
    }
  }
  update(look: MakeupLook, before: boolean, coating: GroomCoating, revision: number) {
    if (revision === this.revision) return;
    this.revision = revision;
    this.renderVolume = hasMascaraProfile(look);
    // La révision garantit que StrandGroom vient de restaurer/écrire sa pose, sans la projection précédente.
    for (const state of this.states)
      for (const name of ['position', 'normal', 'tangent']) {
        const attribute = state.mesh.geometry.getAttribute(name);
        if (attribute) state.base.set(name, Float32Array.from(attribute.array));
      }
    const regions = new Set(
      (look.strokes as BrushStroke[])
        .filter(s => s.grooming?.model === 'fiber-groom-v3' || hasMascaraFilm(s))
        .flatMap(s => {
          const layer = look.layers.find(l => l.id === s.layerId)!;
          return layer.visible && layer.opacity > 0 ? [layer.region] : [];
        }),
    );
    const wide = hasWideBrowMask(look);
    const key = `${wide}|${[...regions].sort().join('|')}`;
    if (key !== this.key) {
      this.wide = wide;
      this.key = key;
      this.input = null;
      this.cached = null;
      this.frame = null;
      this.offsets = null;
      this.selected = this.fibers.filter(f => {
        const region = wide ? f.regionV8 : f.region;
        return !!region && regions.has(region);
      });
      this.groups = clumpGroups(
        this.selected.map(f => ({ points: f.points, radii: [], group: f.group, mascara: [], dry: [] })),
      );
    }
    this.report = emptyContactReport();
    if (before || !this.selected.length) {
      this.input = null;
      this.pending = false;
      return;
    }
    const vertex = new THREE.Vector3();
    const contacts: ContactFiber[] = this.selected.map(fiber => {
      const p = fiber.state.base.get('position')!;
      const points = fiber.sections.map(s =>
        s.ids
          .reduce(
            (sum, id) => sum.add(vertex.fromArray(p, id * 3).applyMatrix4(fiber.state.toRoot)),
            new THREE.Vector3(),
          )
          .divideScalar(s.ids.length),
      );
      const fields = fiber.sections.map(s => {
        const region = this.wide ? s.regionV8 : s.region;
        return region ? coating(s.uv, region) : bareCoating(s.uv, 'faceSkin');
      });
      return {
        points,
        radii: fiber.sections.map((section, j) => {
          // Les deux premières sections sont ancrées à la paupière par le solveur.
          const gain = j < 2 ? 0 : (fields[j]!.mascaraVolume ?? 0) * MASCARA_FILM_VOLUME.maxRadiusGain;
          return section.radius * (1 + gain);
        }),
        group: fiber.group,
        mascara: fields.map(c => (c.kind === 'mascara' ? c.coverage : 0)),
        dry: fields.map(c => c.dry),
      };
    });
    const base = contacts.map(f => f.points.map(p => p.clone()));
    const packet = packContacts(contacts, this.groups),
      values = packet.values;
    const frames: Frames = new Map(this.states.map(state => [state, new Map(state.base)]));
    const sameFrame =
      this.frame &&
      this.states.every(state =>
        [...state.base].every(([name, data]) => {
          const previous = this.frame!.get(state)?.get(name);
          if (!previous || previous.length !== data.length) return false;
          const a = new Uint32Array(data.buffer),
            b = new Uint32Array(previous.buffer);
          return a.every((value, i) => value === b[i]);
        }),
      );
    const same =
      sameFrame && this.input?.length === values.length && values.every((value, i) => value === this.input![i]);
    if (same) {
      if (this.cached) {
        this.report = this.cached.report;
        this.apply(contacts, base, this.cached.positions);
      } else if (this.offsets) this.preview(contacts, base);
      return;
    }
    this.input = values;
    this.frame = frames;
    this.cached = null;
    if (!this.job.asynchronous) {
      this.report = solveFiberContacts(contacts, this.groups);
      const positions = contactPositions(contacts);
      this.cached = { positions, report: this.report };
      this.apply(contacts, base, positions, frames);
      return;
    }
    this.pending = true;
    void this.job.run(contacts, this.groups, packet).then(result => {
      if (!result || this.input !== values) return;
      this.cached = result;
      this.report = result.report;
      this.pending = false;
      let cursor = 0;
      this.offsets = base.map(points =>
        points.map(point => {
          const delta = new THREE.Vector3().fromArray(result.positions, cursor).sub(point);
          cursor += 3;
          return delta;
        }),
      );
      this.apply(contacts, base, result.positions, frames);
    });
    if (this.offsets) this.preview(contacts, base);
  }
  private preview(contacts: ContactFiber[], base: THREE.Vector3[][]) {
    // Conserver la dernière correction pendant le glisser, sans ralentir la nouvelle pose du pinceau.
    const positions = contactPositions(contacts);
    let cursor = 0;
    for (const offsets of this.offsets!)
      for (const delta of offsets) {
        positions[cursor++]! += delta.x;
        positions[cursor++]! += delta.y;
        positions[cursor++]! += delta.z;
      }
    this.apply(contacts, base, positions);
  }
  private apply(contacts: ContactFiber[], base: THREE.Vector3[][], positions: Float64Array, frames?: Frames) {
    let cursor = 0;
    for (const contact of contacts)
      for (const point of contact.points) {
        point.fromArray(positions, cursor);
        cursor += 3;
      }
    const originalAxis = new THREE.Vector3(),
      currentAxis = new THREE.Vector3(),
      rotation = new THREE.Quaternion();
    const modified = new Set(this.selected.map(f => f.state));
    // Une réponse arrive après un aperçu éventuel : effacer aussi ses corrections sur les brins désormais immobiles.
    for (const state of modified)
      for (const [name, data] of frames?.get(state) ?? state.base)
        state.mesh.geometry.getAttribute(name).array.set(data);
    for (const state of modified) state.reconstruction.begin();
    for (const [i, fiber] of this.selected.entries()) {
      const state = fiber.state,
        original = base[i]!,
        current = contacts[i]!.points;
      if (current.every((p, j) => p.distanceToSquared(original[j]!) < 1e-30)) continue;
      for (let j = 1; j < fiber.sections.length; j++) {
        const next = Math.min(j + 1, fiber.sections.length - 1);
        rotation.setFromUnitVectors(
          originalAxis
            .copy(original[next]!)
            .sub(original[j - 1]!)
            .normalize(),
          currentAxis
            .copy(current[next]!)
            .sub(current[j - 1]!)
            .normalize(),
        );
        state.reconstruction.section(fiber.sections[j]!.section, original[j]!, current[j]!, rotation);
      }
    }
    for (const state of modified) {
      const mesh = state.mesh,
        source = frames?.get(state) ?? state.base,
        geometry = mesh.geometry;
      state.reconstruction.apply(
        { position: source.get('position')!, normal: source.get('normal')!, tangent: source.get('tangent') },
        {
          position: geometry.getAttribute('position').array as Float32Array,
          normal: geometry.getAttribute('normal').array as Float32Array,
          tangent: geometry.getAttribute('tangent')?.array as Float32Array | undefined,
        },
        state,
        'auto',
        geometry,
      );
      for (const name of ['position', 'normal', 'tangent']) {
        const a = mesh.geometry.getAttribute(name);
        if (a) a.needsUpdate = true;
      }
    }
    // Le solveur utilise déjà le rayon enrobé. Restituer la même section autour de son axe après
    // reconstruction, depuis la pose de base restaurée à chaque appel (aperçu, worker, rejeu).
    if (!this.renderVolume) return;
    const centre = new THREE.Vector3(),
      vertex = new THREE.Vector3();
    for (const [i, fiber] of this.selected.entries()) {
      const geometry = fiber.state.mesh.geometry,
        positions = geometry.getAttribute('position'),
        contact = contacts[i]!;
      const box = geometry.boundingBox!,
        sphere = geometry.boundingSphere!;
      let radiusSq = sphere.radius * sphere.radius;
      for (let j = 2; j < fiber.sections.length; j++) {
        const section = fiber.sections[j]!,
          radius = contact.radii[j]!;
        if (radius <= section.radius || section.radius === 0) continue;
        centre.copy(contact.points[j]!).applyMatrix4(fiber.state.toLocal);
        const scale = radius / section.radius;
        for (const id of section.ids) {
          vertex.fromBufferAttribute(positions, id).sub(centre).multiplyScalar(scale).add(centre);
          positions.setXYZ(id, vertex.x, vertex.y, vertex.z);
          // Les bornes de reconstruction précèdent le film. Inclure la position Float32 réellement rendue.
          vertex.fromBufferAttribute(positions, id);
          box.expandByPoint(vertex);
          radiusSq = Math.max(radiusSq, vertex.distanceToSquared(sphere.center));
        }
      }
      if (radiusSq > sphere.radius * sphere.radius) sphere.radius = Math.sqrt(radiusSq) * (1 + Number.EPSILON);
    }
  }
}
