import * as THREE from 'three/webgpu';
import { screenUV } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { MAKEUP_FX_HALO, MakeupFxHalo } from '../apps/web-studio/src/makeup-fx-halo';

describe('makeup-fx-halo-v1', () => {
  it('répartit tout le halo entre les niveaux de flou', () => {
    expect(MAKEUP_FX_HALO.levels.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 12);
    expect(MAKEUP_FX_HALO.layer).toBeGreaterThan(0);
    expect(MAKEUP_FX_HALO.threshold).toBeGreaterThan(0);
  });

  it("n'est actif que si la surimpression est affichée et le halo autorisé", () => {
    let shown = false;
    const halo = new MakeupFxHalo(() => shown);
    expect(halo.active).toBe(false);
    shown = true;
    expect(halo.active).toBe(true);
    halo.enabled = false;
    expect(halo.active).toBe(false);
  });

  it('garde une seule passe par caméra et lit la profondeur de la pré-passe', () => {
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera();
    const prepass = new THREE.PassNode(THREE.PassNode.COLOR, scene, camera);
    const halo = new MakeupFxHalo(() => true);
    const first = halo.node(scene, camera, prepass);
    expect(halo.node(scene, camera, prepass)).toBe(first);
    // La profondeur se lit au pixel de l'écran, jamais aux UV du maillage (défaut de `getViewZNode()` hors d'un quad).
    const reads: { value: THREE.Texture; uvNode: THREE.Node | null }[] = [];
    halo.sceneViewZ!.traverse(node => {
      if ((node as { isTextureNode?: boolean }).isTextureNode) reads.push(node as never);
    });
    const depth = prepass.getTexture('depth');
    expect(reads.length > 0 && reads.every(read => read.value === depth)).toBe(true);
    expect(reads.some(read => read.uvNode === screenUV)).toBe(true);
    expect(halo.node(scene, new THREE.PerspectiveCamera(), prepass)).not.toBe(first);
    halo.dispose();
  });
});
