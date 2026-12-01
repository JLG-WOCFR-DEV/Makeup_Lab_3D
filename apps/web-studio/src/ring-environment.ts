import * as THREE from 'three/webgpu';

/** Cube PMREM procédural de Ring light (studio-light-v1, Three 0.187). Six faces RGBA16F par niveau,
 * lignes alignées à 256 octets comme lors de la lecture GPU dans le banc de génération. */
const sizes = [256, 128, 64, 32, 16, 8];
const byteLength = 4214784;

export async function loadRingEnvironment(renderer: THREE.WebGPURenderer, preset: string) {
  if (preset !== 'ringlight' || !('isWebGPUBackend' in renderer.backend) || typeof DecompressionStream !== 'function')
    return null;
  try {
    const response = await fetch(new URL('./assets/ringlight-pmrem.bin.gz', import.meta.url));
    if (!response.ok || !response.body) return null;
    const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return bytes.byteLength === byteLength ? bytes : null;
  } catch {
    return null;
  }
}

export function ringEnvironmentTarget(renderer: THREE.WebGPURenderer, bytes: ArrayBuffer) {
  const target = new THREE.CubeRenderTarget(sizes[0]!, {
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: false,
    type: THREE.HalfFloatType,
    colorSpace: THREE.LinearSRGBColorSpace,
    depthBuffer: false,
  });
  // Le moteur n'utilise que les dimensions de ces niveaux alloués sur une cible de rendu.
  const levels: { width: number; height: number }[] = target.texture.mipmaps!;
  for (const side of sizes) levels.push({ width: side, height: side });
  target.texture.isPMREMTexture = true;
  try {
    renderer.initRenderTarget(target);
    const backend = renderer.backend as unknown as {
      device: GPUDevice;
      get(key: THREE.Texture): { texture: GPUTexture };
    };
    const texture = backend.get(target.texture).texture;
    if (
      texture.format !== 'rgba16float' ||
      texture.mipLevelCount !== sizes.length ||
      texture.depthOrArrayLayers !== 6
    ) {
      target.dispose();
      return null;
    }
    let offset = 0;
    for (const [mipLevel, side] of sizes.entries()) {
      const bytesPerRow = Math.ceil((side * 8) / 256) * 256;
      backend.device.queue.writeTexture({ texture, mipLevel }, bytes, { offset, bytesPerRow, rowsPerImage: side }, [
        side,
        side,
        6,
      ]);
      offset += 6 * side * bytesPerRow;
    }
    return target;
  } catch {
    target.dispose();
    return null;
  }
}
