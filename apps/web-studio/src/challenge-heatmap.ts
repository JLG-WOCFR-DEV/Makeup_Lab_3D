import * as THREE from 'three/webgpu';
import { float, max, select, texture, uniform } from 'three/tsl';
import type { ChallengeHeatmapGrid } from '../../../packages/paint-engine/src/challenge-score';

/**
 * challenge-heatmap-v1 (lot 29) : carte thermique du mode Défi, affichage uniquement. Comme `zone-outlines-v1`, un
 * maillage enfant de la peau partage sa géométrie et son tableau de morphs, et lit une texture RGBA8 aux coordonnées de
 * peinture : le matériau de peau, ses textures et ses attributs de sommet ne changent jamais. Sans carte demandée, aucun
 * maillage n'existe dans la scène, donc l'image est identique à l'octet près au rendu historique.
 */
export const CHALLENGE_HEATMAP = {
  model: 'challenge-heatmap-v1',
  /** Couleurs linéaires : réussi, trop léger ou décalé, trop chargé ou bord dur. */
  good: [0.05, 0.42, 0.12],
  light: [0.95, 0.5, 0.02],
  heavy: [0.75, 0.03, 0.03],
  /** Opacité maximale de la surimpression. */
  opacity: 0.6,
} as const;

/** Pixels RGBA8 prémultipliés de la carte, lignes retournées pour `flipY = false` (ligne 0 en bas, v = 0). */
export function heatmapPixels({ size, values, active }: ChallengeHeatmapGrid) {
  const pixels = new Uint8Array(size * size * 4);
  const { good, light, heavy } = CHALLENGE_HEATMAP;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const source = y * size + x,
        target = ((size - 1 - y) * size + x) * 4;
      if (!active[source]) continue;
      const value = values[source]!,
        color = value > 0 ? heavy : value < 0 ? light : good;
      // Le vert reste discret ; l'ambre et le rouge suivent l'importance de l'écart. Couleur prémultipliée : le
      // filtrage bilinéaire vers une cellule vide n'assombrit pas la teinte.
      const alpha = value === 0 ? 0.55 : 0.6 + 0.4 * Math.abs(value);
      for (let c = 0; c < 3; c++) pixels[target + c] = Math.round(color[c]! * alpha * 255);
      pixels[target + 3] = Math.round(alpha * 255);
    }
  return pixels;
}

export class ChallengeHeatmap {
  private texture: THREE.DataTexture | null = null;
  private overlay: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial> | null = null;
  private coordinates: THREE.Node<'vec2'> | null = null;
  readonly opacity = uniform(CHALLENGE_HEATMAP.opacity);
  update(grid: ChallengeHeatmapGrid) {
    const pixels = heatmapPixels(grid);
    if (this.texture && this.texture.image.width === grid.size) {
      (this.texture.image.data as Uint8Array).set(pixels);
      this.texture.needsUpdate = true;
      return;
    }
    this.detach();
    this.texture?.dispose();
    this.texture = new THREE.DataTexture(pixels, grid.size, grid.size, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.flipY = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }
  /** Surimpression sans lumière ni écriture de profondeur, hors ombres, pré-passe et picking. */
  attach(skin: THREE.Mesh, coordinates: THREE.Node<'vec2'>) {
    if (!this.texture) return null;
    if (this.overlay?.parent === skin && this.overlay.geometry === skin.geometry && this.coordinates === coordinates)
      return this.overlay;
    this.detach();
    const sample = texture(this.texture, coordinates);
    const inside = coordinates.x
      .greaterThanEqual(0)
      .and(coordinates.x.lessThanEqual(1))
      .and(coordinates.y.greaterThanEqual(0))
      .and(coordinates.y.lessThanEqual(1));
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: (skin.material as THREE.Material).side,
    });
    // Texture prémultipliée : couleur rendue à sa teinte en divisant par la couverture filtrée.
    material.colorNode = sample.rgb.div(max(sample.a, float(1e-3)));
    material.opacityNode = select(inside, sample.a.mul(this.opacity), float(0));
    material.name = CHALLENGE_HEATMAP.model;
    const overlay = new THREE.Mesh(skin.geometry, material);
    overlay.name = CHALLENGE_HEATMAP.model;
    // Sous les contours pointillés (5), au-dessus de la peau.
    overlay.renderOrder = 4;
    overlay.frustumCulled = false;
    overlay.castShadow = overlay.receiveShadow = false;
    overlay.userData.skipAOPrepass = true;
    overlay.raycast = () => {};
    overlay.morphTargetInfluences = skin.morphTargetInfluences;
    overlay.morphTargetDictionary = skin.morphTargetDictionary;
    skin.add(overlay);
    this.overlay = overlay;
    this.coordinates = coordinates;
    return overlay;
  }
  show(visible: boolean) {
    if (!this.overlay) return;
    this.overlay.visible = visible;
    const skin = this.overlay.parent as THREE.Mesh | null;
    if (skin && this.overlay.morphTargetInfluences !== skin.morphTargetInfluences) {
      this.overlay.morphTargetInfluences = skin.morphTargetInfluences;
      this.overlay.morphTargetDictionary = skin.morphTargetDictionary;
    }
  }
  get attached() {
    return !!this.overlay;
  }
  detach() {
    if (!this.overlay) return;
    this.overlay.removeFromParent();
    this.overlay.material.dispose();
    this.overlay = null;
    this.coordinates = null;
  }
  dispose() {
    this.detach();
    this.texture?.dispose();
    this.texture = null;
  }
}
