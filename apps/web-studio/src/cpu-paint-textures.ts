import * as THREE from 'three/webgpu';
import { ATLAS } from '../../../packages/domain/src';
import type { PaintAtlas } from '../../../packages/paint-engine/src/atlas';

export function paintTexture(data: Uint8Array) {
  const texture = new THREE.DataTexture(data, ATLAS.width, ATLAS.height, THREE.RGBAFormat);
  texture.flipY = true;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

const blank = (value = 0) => {
  const data = new Uint8Array(ATLAS.width * ATLAS.height * 4);
  return paintTexture(value ? data.fill(value) : data);
};

function upload(texture: THREE.DataTexture, values: Uint8Array) {
  (texture.image.data as Uint8Array).set(values);
  texture.needsUpdate = true;
}

/** Textures persistantes du repli CPU, indépendantes du solveur et du matériau. */
export class CpuPaintTextures {
  readonly colorTex = blank();
  readonly finishTex = blank(255);
  readonly surfaceTex = blank();
  readonly transmitTex = blank(255);
  readonly browTex = blank();
  readonly fuzzTex = blank();

  update(composed: ReturnType<PaintAtlas['compose']>) {
    upload(this.colorTex, composed.color);
    upload(this.transmitTex, composed.transmit);
    upload(this.finishTex, composed.finish);
    upload(this.surfaceTex, composed.surface);
    upload(this.browTex, composed.brows);
    upload(this.fuzzTex, composed.fuzz);
  }

  dispose() {
    this.colorTex.dispose();
    this.finishTex.dispose();
    this.surfaceTex.dispose();
    this.transmitTex.dispose();
    this.browTex.dispose();
    this.fuzzTex.dispose();
  }
}
