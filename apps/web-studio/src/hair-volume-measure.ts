import * as THREE from 'three/webgpu';
import type { ScalpCoverage } from './hair-scalp-map';
import { scalpInputs } from './hair-scalp';
import { computeHairVolume, type HairVolume } from './hair-volume-map';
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
/** Mesure hors du fil de rendu, à la première présentation d'une coupe sur un visage. */
function measure(
  skinMesh: THREE.Mesh,
  cardMeshes: readonly THREE.Mesh[],
  coverage: ScalpCoverage,
  atlas: HairTangentAtlas | null,
): Promise<Measured> {
  const [skin, cards] = scalpInputs(skinMesh, cardMeshes),
    input = { positions: skin.positions, index: skin.index };
  const frames = atlas ? flowFrames(cardMeshes) : null;
  if (typeof Worker === 'undefined') {
    const flowCards: HairFlowCards[] | null =
      frames && cards.map((part, i) => ({ ...part, positions: part.positions.slice(), ...frames[i]! }));
    const volume = computeHairVolume(input, cards, coverage);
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
    worker.postMessage({ skin: input, cards, coverage, flow: frames && atlas ? { frames, atlas } : null }, [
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
