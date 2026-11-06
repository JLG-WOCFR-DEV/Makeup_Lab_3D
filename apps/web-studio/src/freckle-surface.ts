import * as THREE from 'three/webgpu';
import { mix, texture, uniform, vec3 } from 'three/tsl';
import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import { FRECKLES, FRECKLE_TINTS, frecklePixels, freckleSettings, freckleSkinMask, type FreckleSettings } from './freckles';

/** Une texture de taille fixe par avatar ; motif à la demande, sans écriture dans la peinture. */
export class FreckleSurface {
  // WebGPU ne redimensionne pas une texture déjà allouée lors d'une mise à jour d'image.
  private map = new THREE.DataTexture(new Uint8Array(FRECKLES.resolution ** 2 * 4), FRECKLES.resolution, FRECKLES.resolution);
  private amount = uniform(0);
  private attenuation = uniform(new THREE.Vector3(...FRECKLE_TINTS[1].attenuation));
  private mask: Uint8Array | null = null;
  private patternKey = '';
  constructor(private face: CanonicalFace) {
    this.map.flipY = true; this.map.colorSpace = THREE.NoColorSpace;
    this.map.minFilter = THREE.LinearMipmapLinearFilter; this.map.magFilter = THREE.LinearFilter;
    this.map.generateMipmaps = true; this.map.needsUpdate = true;
  }
  set(value?: FreckleSettings) {
    const settings = freckleSettings(value);
    this.amount.value = settings.enabled ? settings.intensity : 0;
    const [r, g, b] = (FRECKLE_TINTS.find(tint => tint.id === settings.tint) ?? FRECKLE_TINTS[1]).attenuation;
    this.attenuation.value.set(r, g, b);
    const key = [settings.density, settings.size, settings.spread, settings.seed].join(':');
    if (!settings.enabled || key === this.patternKey) return;
    this.mask ??= freckleSkinMask(this.face);
    this.map.image.data = frecklePixels(settings, this.mask);
    this.map.needsUpdate = true; this.patternKey = key;
  }
  color(base: THREE.Node<'vec3'>, coordinates: THREE.Node<'vec2'>) {
    // Absorption relative à la peau : conserve sa texture et sa carnation sous les taches.
    return base.mul(mix(vec3(1), this.attenuation, texture(this.map, coordinates).r.mul(this.amount)));
  }
  dispose() { this.map.dispose(); this.mask = null; }
}
