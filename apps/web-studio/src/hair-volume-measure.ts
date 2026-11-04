import type * as THREE from 'three/webgpu';
import type { ScalpCoverage } from './hair-scalp-map';
import { scalpInputs } from './hair-scalp';
import { computeHairVolume, type HairVolume } from './hair-volume-map';
import { hairVolumeTextures } from './hair-volume';

/** Mesure hors du fil de rendu, à la première présentation d'une coupe sur un visage. */
function measure(skinMesh: THREE.Mesh, cardMeshes: readonly THREE.Mesh[], coverage: ScalpCoverage): Promise<HairVolume> {
  const [skin, cards] = scalpInputs(skinMesh, cardMeshes), input = { positions: skin.positions, index: skin.index };
  if (typeof Worker === 'undefined') return Promise.resolve(computeHairVolume(input, cards, coverage));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./hair-volume-worker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => { worker.terminate(); reject(new Error('Le calcul du volume des cheveux a dépassé dix secondes.')); }, 10000);
    const finish = () => { clearTimeout(timer); worker.terminate(); };
    worker.onmessage = (event: MessageEvent<{ volume?: HairVolume; error?: string }>) => {
      finish(); if (event.data.volume) resolve(event.data.volume); else reject(new Error(event.data.error ?? 'Calcul du volume des cheveux impossible.'));
    };
    worker.onerror = () => { finish(); reject(new Error('Le calcul du volume des cheveux est indisponible.')); };
    // Les positions sont des copies fraîches (scalpInputs) ; la couverture reste au picking, l'index aux géométries.
    worker.postMessage({ skin: input, cards, coverage }, [input.positions.buffer, ...cards.map(part => part.positions.buffer)]);
  });
}

export async function measureHairVolume(skinMesh: THREE.Mesh, cardMeshes: readonly THREE.Mesh[], coverage: ScalpCoverage, root: THREE.Object3D) {
  root.updateWorldMatrix(true, false);
  const world = root.matrixWorld.clone();
  return hairVolumeTextures(await measure(skinMesh, cardMeshes, coverage), world);
}
