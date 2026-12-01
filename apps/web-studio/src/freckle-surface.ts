import * as THREE from 'three/webgpu';
import { mix, texture, uniform, vec3 } from 'three/tsl';
import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import {
  FRECKLES,
  FRECKLE_TINTS,
  frecklePixels,
  freckleSettings,
  freckleSkinMask,
  type FreckleSettings,
} from './freckles';
import {
  VITILIGO,
  vitiligoField,
  vitiligoInside,
  vitiligoMask,
  vitiligoSettings,
  type VitiligoSettings,
} from './vitiligo';

/** Une texture de taille fixe par avatar ; motifs à la demande, sans écriture dans la peinture. R : taches de rousseur, G : plages de vitiligo. */
export class FreckleSurface {
  // WebGPU ne redimensionne pas une texture déjà allouée lors d'une mise à jour d'image.
  private map = new THREE.DataTexture(
    new Uint8Array(FRECKLES.resolution ** 2 * 4),
    FRECKLES.resolution,
    FRECKLES.resolution,
  );
  private amount = uniform(0);
  private attenuation = uniform(new THREE.Vector3(...FRECKLE_TINTS[1].attenuation));
  private mask: Uint8Array | null = null;
  private patternKey = '';
  private vitiligoAmount = uniform(0);
  private vitiligoField: Float32Array | null = null;
  private vitiligoPlaques: Uint8Array | null = null;
  private fieldKey = '';
  private plaqueKey = '';
  constructor(private face: CanonicalFace) {
    this.map.flipY = true;
    this.map.colorSpace = THREE.NoColorSpace;
    this.map.minFilter = THREE.LinearMipmapLinearFilter;
    this.map.magFilter = THREE.LinearFilter;
    this.map.generateMipmaps = true;
    this.map.needsUpdate = true;
  }
  set(value?: FreckleSettings) {
    const settings = freckleSettings(value);
    this.amount.value = settings.enabled ? settings.intensity : 0;
    const [r, g, b] = (FRECKLE_TINTS.find(tint => tint.id === settings.tint) ?? FRECKLE_TINTS[1]).attenuation;
    this.attenuation.value.set(r, g, b);
    const key = [settings.density, settings.size, settings.spread, settings.seed].join(':');
    if (!settings.enabled || key === this.patternKey) return;
    this.mask ??= freckleSkinMask(this.face);
    const pixels = frecklePixels(settings, this.mask);
    // Le motif des taches n'écrit que R : les plages de vitiligo déjà calculées reprennent leur canal.
    if (this.vitiligoPlaques)
      for (let i = 0; i < this.vitiligoPlaques.length; i++) pixels[i * 4 + 1] = this.vitiligoPlaques[i]!;
    this.map.image.data = pixels;
    this.map.needsUpdate = true;
    this.patternKey = key;
  }
  setVitiligo(value?: VitiligoSettings) {
    const settings = vitiligoSettings(value);
    this.vitiligoAmount.value = settings.enabled ? settings.intensity : 0;
    const fieldKey = [settings.seed, settings.symmetry].join(':'),
      plaqueKey = [fieldKey, settings.coverage, settings.softness].join(':');
    if (!settings.enabled || plaqueKey === this.plaqueKey) return;
    this.mask ??= freckleSkinMask(this.face);
    if (fieldKey !== this.fieldKey || !this.vitiligoField) {
      this.vitiligoField = vitiligoField(settings, vitiligoInside(this.mask));
      this.fieldKey = fieldKey;
    }
    this.vitiligoPlaques = vitiligoMask(settings, this.vitiligoField, this.mask);
    const pixels = this.map.image.data as Uint8Array;
    for (let i = 0; i < this.vitiligoPlaques.length; i++) pixels[i * 4 + 1] = this.vitiligoPlaques[i]!;
    this.map.needsUpdate = true;
    this.plaqueKey = plaqueKey;
  }
  color(base: THREE.Node<'vec3'>, coordinates: THREE.Node<'vec2'>) {
    // Absorption relative à la peau : conserve sa texture et sa carnation sous les taches.
    const sample = texture(this.map, coordinates),
      plaque = sample.g.mul(this.vitiligoAmount);
    // Une plage dépigmentée n'a plus de mélanine : pas de tache de rousseur dessus, et la peau s'éclaircit en gardant son grain.
    const freckled = base.mul(mix(vec3(1), this.attenuation, sample.r.mul(this.amount).mul(plaque.oneMinus())));
    const lifted = base
      .max(0)
      .pow(VITILIGO.lift)
      .mul(vec3(...VITILIGO.tint));
    return mix(freckled, mix(lifted, vec3(...VITILIGO.pale), VITILIGO.cover), plaque);
  }
  dispose() {
    this.map.dispose();
    this.mask = null;
    this.vitiligoField = null;
    this.vitiligoPlaques = null;
  }
}
