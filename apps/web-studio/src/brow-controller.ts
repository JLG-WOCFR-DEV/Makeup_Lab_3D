import type { BrushStroke, MakeupLook } from '../../../packages/domain/src';
import type { GroomSystem } from './groom-system';
import { bareCoating, type GroomCoating } from './groom-coating';
import type * as THREE from 'three/webgpu';
import { isBrowStyle, type AvatarBrows, type BrowCardStyle, type BrowStyleId } from './brows';
import type { FaceShape } from './face-shape';
import { neutralFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import type { BrowGelSource } from './brow-material';
import type { AppearanceArrival } from './appearance-arrival';

/** One displayed style, one in-flight load. Superseded loads never replace the latest choice. */
export class BrowController {
  private shown: { cards: AvatarBrows; shape: FaceShape; groom?: GroomSystem } | null = null;
  private wanted: BrowStyleId = 'none';
  private job: Promise<void> | null = null;
  private disposed = false;
  private profile: FaceProfile = neutralFaceProfile();
  private groomLook: MakeupLook | null = null;
  private before = false;
  private coating: GroomCoating = bareCoating;
  private gel: BrowGelSource | null = null;
  /** Le rig n'a pas de poids pour les cartes : elles suivent la peau animée. */
  onCards: ((meshes: THREE.Mesh[]) => void) | null = null;
  onRelease: ((meshes: THREE.Mesh[]) => void) | null = null;
  error: string | null = null;
  /** Posé pendant l'arrivée différée : les cartes se préparent masquées, puis paraissent entre deux traits. */
  arrival: AppearanceArrival | null = null;
  constructor(
    private root: THREE.Object3D,
    private load: (style: BrowCardStyle) => Promise<AvatarBrows>,
    private shapeFor: (meshes: THREE.Mesh[]) => FaceShape,
    private groomFor?: (meshes: THREE.Mesh[], fibers: THREE.Mesh[]) => GroomSystem,
  ) {}
  get style(): BrowStyleId {
    return this.shown?.cards.style ?? 'none';
  }
  get loading() {
    return this.job !== null;
  }
  get triangles() {
    return this.shown?.cards.triangles ?? 0;
  }
  get bytes() {
    return this.shown?.cards.bytes ?? 0;
  }
  get shapeBytes() {
    return this.shown?.shape.bytes ?? 0;
  }
  setProfile(profile: FaceProfile) {
    this.shown?.shape.apply(profile);
    this.shown?.groom?.rebase();
    if (this.groomLook) this.setGroom(this.groomLook, this.before);
    this.profile = structuredClone(profile);
  }
  setGroom(look: MakeupLook, before: boolean) {
    this.groomLook = look;
    this.before = before;
    this.shown?.cards.setIndividual?.(
      (look.strokes as BrushStroke[]).some(
        stroke =>
          (stroke.grooming?.model === 'fiber-groom-v2' || stroke.grooming?.model === 'fiber-groom-v3') &&
          look.layers.find(l => l.id === stroke.layerId)?.region.endsWith('Eyebrow'),
      ),
    );
    if (this.shown && this.groomFor && (this.shown.groom || look.strokes.some(stroke => 'grooming' in stroke))) {
      if (!this.shown.groom) {
        const { shape } = this.shown;
        shape.captureNeutral();
        // Champs de morphologie préparés dans les temps morts : sinon ils retardaient l'ouverture d'environ 2 s.
        void shape.warmupIdle(() => this.disposed || this.shown?.shape !== shape);
        this.shown.groom = this.groomFor(this.shown.cards.meshes, this.shown.cards.fiberMeshes);
        this.shown.groom.setCoating(this.coating);
      }
      this.shown.groom.update(look, before);
    }
  }
  setCoating(coating: GroomCoating) {
    this.coating = coating;
    this.shown?.groom?.setCoating(coating);
  }
  get groomedGuides() {
    return this.shown?.groom?.changedGuides ?? 0;
  }
  get fiberContactsPending() {
    return this.shown?.groom?.contactPending ?? false;
  }
  get fiberContactError() {
    return this.shown?.groom?.contactError ?? null;
  }
  get fiberContacts() {
    return this.shown?.groom?.contactReport ?? null;
  }
  setGel(source: BrowGelSource | null) {
    this.gel = source;
    this.shown?.cards.setGel(source);
  }
  setStyle(style: BrowStyleId): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (!isBrowStyle(style)) return Promise.reject(new Error('Style de sourcils inconnu.'));
    this.wanted = style;
    this.error = null;
    if (style === 'none') {
      this.releaseShown();
      this.shown = null;
    }
    if (!this.job && this.style !== this.wanted) {
      // Deferring the loop also prevents a synchronous completion from leaving a stale promise.
      this.job = Promise.resolve().then(() => this.run());
    }
    return this.job ?? Promise.resolve();
  }
  private releaseShown() {
    if (this.shown) this.onRelease?.([...this.shown.cards.meshes, ...(this.shown.cards.fiberMeshes ?? [])]);
    this.shown?.groom?.dispose();
    this.shown?.cards.dispose();
  }
  private async run() {
    try {
      while (!this.disposed && this.style !== this.wanted) {
        const style = this.wanted;
        if (style === 'none') return;
        let cards: AvatarBrows | null = null;
        try {
          cards = await this.load(style);
          if (this.disposed || this.wanted !== style) {
            cards.dispose();
            continue;
          }
          const { arrival } = this,
            meshes = [...cards.meshes, ...(cards.fiberMeshes ?? [])];
          if (arrival) cards.root.visible = false;
          this.root.add(cards.root);
          this.root.updateMatrixWorld(true);
          const shape = this.shapeFor(meshes);
          let { profile, gel } = this;
          shape.apply(profile);
          if (gel) cards.setGel(gel);
          if (arrival) await arrival.pace();
          this.onCards?.(meshes);
          if (arrival) {
            await arrival.pace();
            await arrival.compile(cards.root);
            await arrival.pace();
            if (this.disposed || this.wanted !== style) {
              this.onRelease?.(meshes);
              cards.dispose();
              continue;
            }
            // Le visage ou le gel ont pu changer pendant la préparation.
            if (profile !== this.profile) {
              profile = this.profile;
              shape.apply(profile);
            }
            if (gel !== this.gel) cards.setGel((gel = this.gel));
            cards.root.visible = true;
          }
          this.releaseShown();
          this.shown = { cards, shape };
          if (this.groomLook) this.setGroom(this.groomLook, this.before);
          this.error = null;
          arrival?.shown();
        } catch (error) {
          cards?.dispose();
          if (this.disposed || this.wanted !== style) continue;
          this.error = error instanceof Error ? error.message : String(error);
          return; // Keep the last successfully displayed style; a new request can retry.
        }
      }
    } finally {
      // Release in the same microtask as the final state change. An outer promise's finally
      // leaves a gap in which setStyle can see a completed job and lose a new request.
      this.job = null;
    }
  }
  dispose() {
    this.disposed = true;
    this.shown?.groom?.dispose();
    this.shown?.cards.dispose();
    this.shown = null;
  }
}
