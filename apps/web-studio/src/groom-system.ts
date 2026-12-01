import * as THREE from 'three/webgpu';
import type { BrushStroke, MakeupLook } from '../../../packages/domain/src';
import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import { FiberGroom } from './fiber-groom';
import { StrandGroom } from './strand-groom';
import { bareCoating, hasMascaraFilm, type GroomCoating } from './groom-coating';
import { FiberInteractions } from './fiber-interactions';

export const hasIndividualGroom = (look: MakeupLook) =>
  (look.strokes as BrushStroke[]).some(
    stroke =>
      stroke.grooming?.model === 'fiber-groom-v2' ||
      stroke.grooming?.model === 'fiber-groom-v3' ||
      hasMascaraFilm(stroke),
  );
const hasInteractions = (look: MakeupLook) =>
  (look.strokes as BrushStroke[]).some(stroke => stroke.grooming?.model === 'fiber-groom-v3' || hasMascaraFilm(stroke));

/** Préserve le solveur v1 ; la déformation individuelle se construit sur son résultat. */
export class GroomSystem {
  private legacy: FiberGroom;
  private individual: StrandGroom | null = null;
  private interactions: FiberInteractions | null = null;
  private rest: { mesh: THREE.Mesh; attributes: Map<string, Float32Array> }[] = [];
  private prefix: { stroke: BrushStroke; samples: number }[] = [];
  private key = '';
  private active = false;
  private coating: GroomCoating = bareCoating;
  private look: MakeupLook | null = null;
  private before = false;
  constructor(
    private root: THREE.Object3D,
    private meshes: THREE.Mesh[],
    private face: CanonicalFace,
    private fibers: THREE.Mesh[] = meshes,
  ) {
    this.legacy = new FiberGroom(root, meshes, face);
    this.capture();
  }
  private capture() {
    this.rest = [...new Set([...this.meshes, ...this.fibers])].map(mesh => ({
      mesh,
      attributes: new Map(
        ['position', 'normal', 'tangent'].flatMap(name => {
          const attribute = mesh.geometry.getAttribute(name);
          return attribute ? [[name, Float32Array.from(attribute.array)] as const] : [];
        }),
      ),
    }));
  }
  private restore() {
    for (const { mesh, attributes } of this.rest) {
      for (const [name, data] of attributes) {
        const attribute = mesh.geometry.getAttribute(name);
        attribute.array.set(data);
        attribute.needsUpdate = true;
      }
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
    }
  }
  rebase() {
    this.capture();
    this.legacy = new FiberGroom(this.root, this.meshes, this.face);
    this.individual = null;
    this.interactions?.dispose();
    this.interactions = null;
    this.active = false;
    this.key = '';
    this.prefix = [];
  }
  setCoating(coating: GroomCoating) {
    this.coating = coating;
    this.individual?.setCoating(coating);
    if (this.look && this.individual) {
      this.individual.update(this.look, this.before);
      this.interactions?.update(this.look, this.before, this.coating, this.individual.revision);
    }
  }
  update(look: MakeupLook, before = false) {
    this.look = look;
    this.before = before;
    const active = hasIndividualGroom(look),
      prefix = (look.strokes as BrushStroke[]).filter(stroke => stroke.grooming?.model === 'fiber-groom-v1');
    const interactive = hasInteractions(look),
      key = JSON.stringify([before, interactive, look.layers.map(l => [l.id, l.visible, l.opacity])]);
    const reset =
      active !== this.active ||
      (this.active &&
        (key !== this.key ||
          prefix.length !== this.prefix.length ||
          this.prefix.some((entry, i) => entry.stroke !== prefix[i] || entry.samples !== prefix[i]!.samples.length)));
    if (reset) {
      this.restore();
      this.legacy = new FiberGroom(this.root, this.meshes, this.face);
      this.individual = null;
      this.interactions?.dispose();
      this.interactions = null;
    }
    if (!active || !this.individual) {
      this.legacy.update(look, before);
      if (active) {
        // Sourcils : les cartes et les tubes sont deux représentations distinctes du même journal.
        const extra = this.fibers.filter(mesh => !this.meshes.includes(mesh));
        if (extra.length) new FiberGroom(this.root, extra, this.face).update(look, before);
        this.individual = new StrandGroom(this.root, this.fibers, this.face, interactive);
        this.individual.setCoating(this.coating);
        if (interactive) this.interactions = new FiberInteractions(this.root, this.fibers, this.face);
      }
    }
    this.individual?.update(look, before);
    if (this.individual) this.interactions?.update(look, before, this.coating, this.individual.revision);
    this.active = active;
    this.key = key;
    this.prefix = prefix.map(stroke => ({ stroke, samples: stroke.samples.length }));
  }
  get guideCount() {
    return this.individual?.guideCount ?? this.legacy.guideCount;
  }
  get changedGuides() {
    return this.individual?.changedGuides ?? this.legacy.changedGuides;
  }
  dispose() {
    this.interactions?.dispose();
    this.interactions = null;
  }
  get contactPending() {
    return this.interactions?.pending ?? false;
  }
  get contactError() {
    return this.interactions?.error ?? null;
  }
  get contactReport() {
    return this.interactions?.report ?? null;
  }
}
