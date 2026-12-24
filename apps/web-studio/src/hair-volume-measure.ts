import * as THREE from 'three/webgpu';
import type { ScalpCards, ScalpCoverage, ScalpSkin } from './hair-scalp-map';
import { OPAQUE_COVERAGE, scalpInputs, worldRibbons } from './hair-scalp';
import { computeHairVolume, type HairVolume, type HairVolumeCone } from './hair-volume-map';
import { computeHairFlow, type HairFlowCards, type HairTangentAtlas } from './hair-flow-map';
import { hairVolumeTextures } from './hair-volume';

/** Normales et tangentes des cartes au repos, en unités du monde, pour hair-flow-v1 (copies transférables). */
function flowFrames(cardMeshes: readonly THREE.Mesh[]) {
  return cardMeshes.map(mesh => {
    mesh.updateWorldMatrix(true, false);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld),
      basis = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld);
    const sourceNormals = mesh.geometry.getAttribute('normal'),
      sourceTangents = mesh.geometry.getAttribute('tangent');
    const normals = new Float32Array(sourceNormals.count * 3),
      tangents = new Float32Array(sourceTangents.count * 4),
      v = new THREE.Vector3();
    const mirrored = basis.determinant() < 0 ? -1 : 1;
    for (let i = 0; i < sourceNormals.count; i++)
      v.fromBufferAttribute(sourceNormals, i)
        .applyMatrix3(normalMatrix)
        .normalize()
        .toArray(normals, i * 3);
    for (let i = 0; i < sourceTangents.count; i++) {
      v.set(sourceTangents.getX(i), sourceTangents.getY(i), sourceTangents.getZ(i))
        .applyMatrix3(basis)
        .normalize()
        .toArray(tangents, i * 4);
      // Un miroir de la matrice inverse aussi le sens de la bitangente, comme dans le shader.
      tangents[i * 4 + 3] = (sourceTangents.getW(i) < 0 ? -1 : 1) * mirrored;
    }
    return { normals, tangents };
  });
}

interface Measured {
  volume: HairVolume;
  flow: Uint8Array | null;
}
/**
 * Part de la largeur des mèches comptée dans la grille : 20 000 rubans opaques superposent bien plus de couches que les
 * cartes dont hair-shading-v10 lit l'épaisseur, et un voxel (7 mm) mélange le dessus et le dessous de la chevelure.
 */
export const STRAND_VOLUME = {
  share: 0.2,
  /** Peau reculée d'un voxel et demi : sinon sa coque dense déborde sur les mèches plaquées et les noircit. */
  inset: 0.85,
  /** hair-volume-cone-v1 : sinon la lumière d'ambiance coupe net la chevelure au plus large de la tête. */
  cone: { tilt: 0.6, extinction: 0.8 },
};
/** Bandes resserrées autour de leur axe : six coins par segment, comme scalpRibbons(). */
function thinRibbons(ribbons: Float32Array, share: number) {
  for (let i = 0; i < ribbons.length; i += 18)
    for (let c = 0; c < 3; c++) {
      const near = (ribbons[i + c]! + ribbons[i + 3 + c]!) / 2,
        far = (ribbons[i + 6 + c]! + ribbons[i + 15 + c]!) / 2;
      for (const corner of [0, 1, 4])
        ribbons[i + corner * 3 + c]! += (near - ribbons[i + corner * 3 + c]!) * (1 - share);
      for (const corner of [2, 3, 5])
        ribbons[i + corner * 3 + c]! += (far - ribbons[i + corner * 3 + c]!) * (1 - share);
    }
  return ribbons;
}
/** Même mesure sur les vraies mèches (hair-strands-v1) : pas d'atlas, donc pas de champ de directions. */
export async function measureStrandVolume(skinMesh: THREE.Mesh, ribbons: Float32Array, root: THREE.Object3D) {
  const cards = worldRibbons(thinRibbons(ribbons, STRAND_VOLUME.share), root),
    world = root.matrixWorld.clone(),
    [skin] = scalpInputs(skinMesh, []);
  for (let i = 0; i < skin.positions.length; i++) skin.positions[i]! -= skin.normals[i]! * STRAND_VOLUME.inset;
  const { volume } = await run(skin, [cards], OPAQUE_COVERAGE, null, null, STRAND_VOLUME.cone);
  return hairVolumeTextures(volume, world, null);
}
/** Mesure hors du fil de rendu, à la première présentation d'une coupe sur un visage. */
function measure(
  skinMesh: THREE.Mesh,
  cardMeshes: readonly THREE.Mesh[],
  coverage: ScalpCoverage,
  atlas: HairTangentAtlas | null,
): Promise<Measured> {
  const [skin, cards] = scalpInputs(skinMesh, cardMeshes);
  return run(skin, cards, coverage, atlas ? flowFrames(cardMeshes) : null, atlas);
}
function run(
  skin: ScalpSkin,
  cards: ScalpCards[],
  coverage: ScalpCoverage,
  frames: ReturnType<typeof flowFrames> | null,
  atlas: HairTangentAtlas | null,
  cone: HairVolumeCone | null = null,
): Promise<Measured> {
  const input = { positions: skin.positions, index: skin.index };
  if (typeof Worker === 'undefined') {
    const flowCards: HairFlowCards[] | null =
      frames && cards.map((part, i) => ({ ...part, positions: part.positions.slice(), ...frames[i]! }));
    const volume = computeHairVolume(input, cards, coverage, cone);
    return Promise.resolve({
      volume,
      flow: flowCards && atlas ? computeHairFlow(flowCards, atlas, coverage, volume) : null,
    });
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./hair-volume-worker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error('Le calcul du volume des cheveux a dépassé dix secondes.'));
    }, 10000);
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.onmessage = (event: MessageEvent<{ volume?: HairVolume; flow?: Uint8Array | null; error?: string }>) => {
      finish();
      if (event.data.volume) resolve({ volume: event.data.volume, flow: event.data.flow ?? null });
      else reject(new Error(event.data.error ?? 'Calcul du volume des cheveux impossible.'));
    };
    worker.onerror = () => {
      finish();
      reject(new Error('Le calcul du volume des cheveux est indisponible.'));
    };
    // Les positions sont des copies fraîches (scalpInputs) ; la couverture reste au picking, l'index aux géométries.
    // Le flux réutilise ces positions dans le worker : seules ses normales et tangentes sont ajoutées.
    worker.postMessage({ skin: input, cards, coverage, cone, flow: frames && atlas ? { frames, atlas } : null }, [
      input.positions.buffer,
      ...cards.map(part => part.positions.buffer),
      ...(frames ?? []).flatMap(frame => [frame.normals.buffer, frame.tangents.buffer]),
    ]);
  });
}

export async function measureHairVolume(
  skinMesh: THREE.Mesh,
  cardMeshes: readonly THREE.Mesh[],
  coverage: ScalpCoverage,
  root: THREE.Object3D,
  atlas: HairTangentAtlas | null = null,
) {
  root.updateWorldMatrix(true, false);
  const world = root.matrixWorld.clone();
  const { volume, flow } = await measure(skinMesh, cardMeshes, coverage, atlas);
  return hairVolumeTextures(volume, world, flow);
}
