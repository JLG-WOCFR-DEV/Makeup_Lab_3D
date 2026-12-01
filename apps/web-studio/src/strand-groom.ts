import { hasWideBrowMask } from '../../../packages/domain/src/outer-skin';
import * as THREE from 'three/webgpu';
import type { BrushStroke, CanonicalUV, FaceRegion, MakeupLook } from '../../../packages/domain/src';
import { contactWeight } from '../../../packages/domain/src/brush-contact';
import { subzoneAt } from '../../../packages/domain/src/face-subzones';
import { regionClassifier, type CanonicalFace } from '../../../packages/face-canonical/src/model';
import { FILM_HZ } from '../../../packages/paint-engine/src/film';
import { cardComponents } from './fiber-groom';
import { FiberReconstruction } from './fiber-reconstruction';
import { fiberJacobian } from './fiber-geometry';
import { bareCoating, type FiberCoating, type GroomCoating } from './groom-coating';

/** Modèle géométrique amorti, normalisé ; coefficients indépendants des modèles matière. */
export const STRAND_GROOM = {
  model: 'fiber-groom-v2',
  gain: 3.4,
  renewal: 8,
  smoothing: 3,
  browAngle: Math.PI * 0.32,
  lashAngle: Math.PI * 0.23,
  bareRetention: 0.02,
  bareSeconds: 1.8,
  gel: { wetCreep: 0.006, dryCreep: 0.0002, dryingRate: 0.012 },
  mascara: { wetCreep: 0.002, dryCreep: 0.00008, dryingRate: 0.035 },
} as const;
export function strandRetention(seconds: number, coating: FiberCoating) {
  const p = STRAND_GROOM[coating.kind],
    t = Math.max(0, seconds),
    coverage = THREE.MathUtils.clamp(coating.coverage, 0, 1);
  // Intégrale du fluage humide : le séchage ralentit le retour, sans recréer une courbure déjà perdue.
  const wetAtTouch = Math.min(1, (1 - coating.dry) * Math.exp(Math.min(700, p.dryingRate * t)));
  const creep =
    ((1 - coverage) * t) / STRAND_GROOM.bareSeconds +
    coverage * (p.dryCreep * t + (p.wetCreep * wetAtTouch * -Math.expm1(-p.dryingRate * t)) / p.dryingRate);
  return STRAND_GROOM.bareRetention + (1 - STRAND_GROOM.bareRetention) * Math.exp(-creep);
}
/** `region` : masque v4 historique ; `regionV8` : masque v8 (queue des sourcils prolongée), lu pour les looks v0.21. */
type Ring = {
  section: number;
  ids: number[];
  point: THREE.Vector3;
  uv: CanonicalUV;
  region: FaceRegion | null;
  regionV8: FaceRegion | null;
};
type Strand = {
  rings: Ring[];
  angles: Float32Array;
  workAngles: Float64Array;
  previousAngles: Float64Array;
  centres: THREE.Vector3[];
  ticks: Int32Array;
  jacobian: NonNullable<ReturnType<typeof fiberJacobian>>;
  limit: number;
  response: number;
};
type MeshState = {
  reconstruction: FiberReconstruction;
  normalToRoot: THREE.Matrix3;
  normalToLocal: THREE.Matrix3;
  mesh: THREE.Mesh;
  strands: Strand[];
  position: Float32Array;
  normal: Float32Array;
  tangent?: Float32Array;
  toRoot: THREE.Matrix4;
  toLocal: THREE.Matrix4;
};

export class StrandGroom {
  /** Le look ouvert utilise le masque v8 : ses sections de la queue des sourcils sont coiffables. */
  private wide = false;
  private meshes: MeshState[];
  private journal: { stroke: BrushStroke; samples: number }[] = [];
  private layers = '';
  private coating: GroomCoating = bareCoating;
  private lastTick = -1;
  private coatingChanged = true;
  revision = 0;
  constructor(
    root: THREE.Object3D,
    meshes: THREE.Mesh[],
    face: CanonicalFace,
    private interactive = false,
  ) {
    const classifyV4 = regionClassifier(face, 'p1-regions-v4'),
      classifyV8 = regionClassifier(face, 'p1-regions-v8');
    root.updateMatrixWorld(true);
    this.meshes = meshes.flatMap(mesh => {
      const geometry = mesh.geometry,
        p = geometry.getAttribute('position'),
        n = geometry.getAttribute('normal'),
        tangent = geometry.getAttribute('tangent');
      const mapped = geometry.getAttribute('makeupUV') ?? geometry.getAttribute('browCanonicalUV'),
        native = geometry.getAttribute('fiberT') ?? geometry.getAttribute('uv');
      if (!mapped || !native || !n) return [];
      const toRoot = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld),
        toLocal = toRoot.clone().invert();
      const points = Array.from({ length: p.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(toRoot),
      );
      const coordinates = Array.from({ length: p.count }, (_, i) => ({ u: mapped.getX(i), v: mapped.getY(i) }));
      const strands: Strand[] = cardComponents(geometry).flatMap((ids, index) => {
        const rows = new Map<number, number[]>();
        for (const id of ids) {
          const key = Math.round((native.itemSize === 1 ? native.getX(id) : native.getY(id)) * 1e5),
            row = rows.get(key) ?? [];
          row.push(id);
          rows.set(key, row);
        }
        const rings = [...rows.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([, ids]) => {
            const uv = {
              u: ids.reduce((s, i) => s + mapped.getX(i), 0) / ids.length,
              v: ids.reduce((s, i) => s + mapped.getY(i), 0) / ids.length,
            };
            return {
              section: 0,
              ids,
              uv,
              point: ids.reduce((s, i) => s.add(points[i]!), new THREE.Vector3()).divideScalar(ids.length),
              region: classifyV4(uv),
              regionV8: classifyV8(uv),
            };
          });
        const jacobian = fiberJacobian(
          ids.map(i => points[i]!),
          ids.map(i => coordinates[i]!),
        );
        if (rings.length < 4 || !jacobian) return [];
        return [
          {
            rings,
            jacobian,
            angles: new Float32Array(rings.length),
            workAngles: new Float64Array(rings.length),
            previousAngles: new Float64Array(rings.length),
            centres: rings.map(() => new THREE.Vector3()),
            ticks: new Int32Array(rings.length).fill(-1),
            limit: geometry.hasAttribute('makeupUV') ? STRAND_GROOM.lashAngle : STRAND_GROOM.browAngle,
            response: 0.88 + 0.24 * (((index * 47) % 101) / 100),
          },
        ];
      });
      const sections: number[][] = [];
      for (const strand of strands)
        for (const ring of strand.rings) {
          ring.section = sections.length;
          sections.push(ring.ids);
        }
      return [
        {
          mesh,
          strands,
          toRoot,
          toLocal,
          reconstruction: new FiberReconstruction(sections),
          normalToRoot: new THREE.Matrix3().getNormalMatrix(toRoot),
          normalToLocal: new THREE.Matrix3().getNormalMatrix(toLocal),
          position: Float32Array.from(p.array),
          normal: Float32Array.from(n.array),
          ...(tangent ? { tangent: Float32Array.from(tangent.array) } : {}),
        },
      ];
    });
  }
  get guideCount() {
    return this.meshes.reduce((sum, mesh) => sum + mesh.strands.length, 0);
  }
  get changedGuides() {
    return this.meshes.reduce(
      (sum, mesh) => sum + mesh.strands.filter(strand => strand.angles.some(angle => Math.abs(angle) > 1e-5)).length,
      0,
    );
  }
  setCoating(coating: GroomCoating) {
    this.coating = coating;
    this.coatingChanged = true;
  }
  update(look: MakeupLook, before = false) {
    this.wide = hasWideBrowMask(look);
    const strokes = (look.strokes as BrushStroke[]).filter(
        s => s.grooming?.model === STRAND_GROOM.model || (this.interactive && s.grooming?.model === 'fiber-groom-v3'),
      ),
      key = JSON.stringify([before, this.wide, look.layers.map(l => [l.id, l.visible, l.opacity])]);
    const reset =
      key !== this.layers ||
      this.journal.length > strokes.length ||
      this.journal.some((entry, i) => entry.stroke !== strokes[i] || entry.samples > strokes[i]!.samples.length);
    if (reset) {
      this.journal = [];
      this.layers = key;
      for (const mesh of this.meshes)
        for (const strand of mesh.strands) {
          strand.angles.fill(0);
          strand.ticks.fill(-1);
        }
    }
    let changed = reset;
    for (const [i, stroke] of strokes.entries()) {
      const layer = look.layers.find(l => l.id === stroke.layerId)!,
        from = this.journal[i]?.samples ?? 0;
      if (!before && layer.visible && layer.opacity > 0)
        for (let sample = Math.max(1, from); sample < stroke.samples.length; sample++) {
          this.segment(stroke, sample, layer.region, layer.opacity);
          changed = true;
        }
      this.journal[i] = { stroke, samples: stroke.samples.length };
    }
    const tick = 'simulation' in look ? look.simulation.tick : 0;
    if (changed || tick !== this.lastTick || this.coatingChanged) this.deform(tick);
    this.lastTick = tick;
    this.coatingChanged = false;
  }
  private segment(stroke: BrushStroke, sample: number, region: FaceRegion, opacity: number) {
    const a = stroke.samples[sample - 1]!,
      b = stroke.samples[sample]!,
      dx = b.uv.u - a.uv.u,
      dy = b.uv.v - a.uv.v,
      squared = dx * dx + dy * dy;
    if (squared < 1e-14 || !stroke.contact) return;
    const distance = Math.sqrt(squared);
    for (const mesh of this.meshes)
      for (const strand of mesh.strands) {
        const jac = strand.jacobian,
          direction = Math.atan2(jac.uy * dx + jac.vy * dy, jac.ux * dx + jac.vx * dy);
        for (let j = 2; j < strand.rings.length; j++) {
          const ring = strand.rings[j]!,
            uv = ring.uv;
          if ((this.wide ? ring.regionV8 : ring.region) !== region || !subzoneAt(uv, stroke.contact.target, region))
            continue;
          const t = THREE.MathUtils.clamp(((uv.u - a.uv.u) * dx + (uv.v - a.uv.v) * dy) / squared, 0, 1);
          const weight = contactWeight(
            'spoolie',
            (uv.u - a.uv.u - t * dx) / stroke.radiusUV,
            (uv.v - a.uv.v - t * dy) / stroke.radiusUV,
            b.angleRad,
          );
          if (weight < 1e-6) continue;
          const previous = strand.rings[j - 1]!.point,
            rest = Math.atan2(ring.point.y - previous.y, ring.point.x - previous.x);
          const delta = direction - rest,
            target = THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -strand.limit, strand.limit);
          const influence = -Math.expm1(
            ((-STRAND_GROOM.gain * strand.response * distance) / stroke.radiusUV) *
              (a.pressure + b.pressure) *
              0.5 *
              opacity *
              weight,
          );
          if (influence <= 0) continue;
          strand.angles[j] = strand.angles[j]! + (target - strand.angles[j]!) * influence;
          const now = b.simulationTick ?? 0,
            previousTick = strand.ticks[j]!;
          // Un effleurement ne réactive pas d’un coup toute la courbure d’un ancien passage.
          strand.ticks[j] =
            previousTick < 0
              ? now
              : Math.round(previousTick + (now - previousTick) * -Math.expm1(-STRAND_GROOM.renewal * influence));
        }
      }
  }
  private deform(tick: number) {
    this.revision++;
    const z = new THREE.Vector3(0, 0, 1);
    const step = new THREE.Vector3(),
      originalAxis = new THREE.Vector3(),
      axis = new THREE.Vector3(),
      rotation = new THREE.Quaternion();
    for (const mesh of this.meshes) {
      const geometry = mesh.mesh.geometry,
        p = geometry.getAttribute('position'),
        n = geometry.getAttribute('normal'),
        tangent = geometry.getAttribute('tangent');
      p.array.set(mesh.position);
      n.array.set(mesh.normal);
      if (tangent && mesh.tangent) tangent.array.set(mesh.tangent);
      mesh.reconstruction.begin();
      for (const strand of mesh.strands) {
        if (!strand.angles.some(value => value !== 0)) continue;
        const rings = strand.rings,
          angles = strand.workAngles;
        for (let j = 0; j < angles.length; j++) {
          const angle = strand.angles[j]!;
          const ring = rings[j]!,
            ringRegion = this.wide ? ring.regionV8 : ring.region,
            coating = ringRegion ? this.coating(ring.uv, ringRegion) : bareCoating(ring.uv, 'faceSkin');
          angles[j] =
            angle * strandRetention((tick - strand.ticks[j]!) / FILM_HZ, coating) * (j / (rings.length - 1)) ** 1.3;
        }
        // Courbure continue entre articulations ; racine et première tangente ancrées.
        for (let pass = 0; pass < STRAND_GROOM.smoothing; pass++) {
          const previous = strand.previousAngles;
          previous.set(angles);
          for (let j = 2; j < angles.length; j++)
            angles[j] =
              0.2 * previous[j - 1]! + 0.6 * previous[j]! + 0.2 * previous[Math.min(j + 1, angles.length - 1)]!;
        }
        const centres = strand.centres;
        centres[0]!.copy(rings[0]!.point);
        for (let j = 1; j < rings.length; j++) {
          // Rotation de chaque segment : sa longueur et sa composante de profondeur sont conservées.
          step
            .copy(rings[j]!.point)
            .sub(rings[j - 1]!.point)
            .applyAxisAngle(z, angles[j]!);
          centres[j]!.copy(centres[j - 1]!).add(step);
        }
        for (let j = 1; j < rings.length; j++) {
          const ring = rings[j]!,
            before = rings[Math.max(0, j - 1)]!.point,
            after = rings[Math.min(j + 1, rings.length - 1)]!.point;
          originalAxis.copy(after).sub(before).normalize();
          axis
            .copy(centres[Math.min(j + 1, rings.length - 1)]!)
            .sub(centres[Math.max(0, j - 1)]!)
            .normalize();
          rotation.setFromUnitVectors(originalAxis, axis);
          mesh.reconstruction.section(ring.section, ring.point, centres[j]!, rotation);
        }
      }
      mesh.reconstruction.apply(
        mesh,
        {
          position: p.array as Float32Array,
          normal: n.array as Float32Array,
          tangent: tangent?.array as Float32Array | undefined,
        },
        mesh,
        'auto',
        geometry,
      );
      p.needsUpdate = true;
      n.needsUpdate = true;
      if (tangent) tangent.needsUpdate = true;
    }
  }
}
