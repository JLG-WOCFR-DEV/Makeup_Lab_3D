import * as THREE from 'three/webgpu';
import { texture, uniform } from 'three/tsl';
import { primaryRegions, type CosmeticProduct } from '../../../packages/domain/src';
import { REGION_IDS } from '../../../packages/face-canonical/src/model';

/** Échantillon optique sur la peau, indépendant des textures et des calques de l'étude. */
export class ShadePreview {
  private size = 256;
  private coverage = new THREE.DataTexture(new Uint8Array(this.size ** 2), this.size, this.size, THREE.RedFormat);
  private strength = uniform(0.55);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>;
  private mask: Uint8Array | null = null;
  private regionKey = '';

  constructor(skin: THREE.Mesh, coordinates: THREE.Node<'vec2'>) {
    this.coverage.minFilter = this.coverage.magFilter = THREE.LinearFilter;
    const material = new THREE.MeshStandardNodeMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: (skin.material as THREE.Material).side,
    });
    material.opacityNode = texture(this.coverage, coordinates).r.mul(this.strength);
    this.mesh = new THREE.Mesh(skin.geometry, material);
    this.mesh.name = 'Aperçu de teinte';
    this.mesh.userData.skipAOPrepass = true;
    this.mesh.raycast = () => {};
    this.mesh.frustumCulled = false;
    this.mesh.morphTargetInfluences = skin.morphTargetInfluences;
    this.mesh.morphTargetDictionary = skin.morphTargetDictionary;
    skin.add(this.mesh);
  }
  show(product: CosmeticProduct, mask: Uint8Array) {
    const regions = primaryRegions(product);
    const key = regions.join(',');
    if (mask !== this.mask || key !== this.regionKey) {
      this.mask = mask;
      this.regionKey = key;
      const codes = new Set(regions.map(region => REGION_IDS.indexOf(region) + 1));
      const data = this.coverage.image.data!,
        stride = Math.sqrt(mask.length) / this.size;
      for (let y = 0; y < this.size; y++) {
        const row = Math.floor((y + 0.5) * stride) * Math.sqrt(mask.length);
        for (let x = 0; x < this.size; x++)
          data[(this.size - 1 - y) * this.size + x] = codes.has(mask[row + Math.floor((x + 0.5) * stride)]!) ? 255 : 0;
      }
      this.coverage.needsUpdate = true;
    }
    this.mesh.material.color.setRGB(...product.parameters.opticalTintLinear);
    this.mesh.material.roughness = product.parameters.roughness;
    this.strength.value = product.family === 'gloss' ? 0.22 : 0.55;
    this.mesh.visible = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.coverage.dispose();
  }
}
