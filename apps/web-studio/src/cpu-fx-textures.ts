import type * as THREE from 'three/webgpu';
import { paintTexture } from './cpu-paint-textures';
import { ATLAS } from '../../../packages/domain/src';

/**
 * makeup-fx-v1, repli CPU : quatre textures RGBA8 de `PaintAtlas.compose().fx`, lues par la surimpression FX seulement.
 * Créées à la première composition porteuse d'un fini FX ; la peau ne lit jamais ces textures.
 */
export class CpuFxTextures {
  readonly duo: THREE.DataTexture;
  readonly glow: THREE.DataTexture;
  readonly params: THREE.DataTexture;
  readonly tint: THREE.DataTexture;
  constructor() {
    const blank = () => paintTexture(new Uint8Array(ATLAS.width * ATLAS.height * 4));
    this.duo = blank();
    this.glow = blank();
    this.params = blank();
    this.tint = blank();
  }
  update(fx: { duo: Uint8Array; glow: Uint8Array; params: Uint8Array; tint: Uint8Array }) {
    for (const key of ['duo', 'glow', 'params', 'tint'] as const) {
      (this[key].image.data as Uint8Array).set(fx[key]);
      this[key].needsUpdate = true;
    }
  }
  clear() {
    for (const key of ['duo', 'glow', 'params', 'tint'] as const) {
      (this[key].image.data as Uint8Array).fill(0);
      this[key].needsUpdate = true;
    }
  }
  dispose() {
    this.duo.dispose();
    this.glow.dispose();
    this.params.dispose();
    this.tint.dispose();
  }
}
