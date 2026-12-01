import * as THREE from 'three/webgpu';
import { Fn, instanceIndex, storage, float, texture, textureStore, uvec2, vec4 } from 'three/tsl';

export interface ComputeProbe {
  status: 'passed' | 'unavailable' | 'failed';
  detail: string;
  durationMs?: number;
}

export async function probeCompute(renderer: THREE.WebGPURenderer): Promise<ComputeProbe> {
  if (!('isWebGPUBackend' in renderer.backend))
    return { status: 'unavailable', detail: 'Backend WebGL2 : calcul GPU indisponible. Dépôt de référence CPU.' };
  const started = performance.now();
  const tex = new THREE.StorageTexture(16, 16);
  const target = new THREE.RenderTarget(16, 16, { type: THREE.UnsignedByteType, depthBuffer: false });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.MeshBasicNodeMaterial();
  try {
    const attribute = new THREE.StorageBufferAttribute(new Float32Array(32), 1);
    const output = storage(attribute, 'float', 32);
    const bufferKernel = Fn(() => {
      output.element(instanceIndex).assign(float(instanceIndex).mul(2).add(1));
    })().compute(32);
    await renderer.computeAsync(bufferKernel);
    const values = new Float32Array(await renderer.getArrayBufferAsync(attribute));
    if (values.length !== 32 || values.some((n, i) => n !== i * 2 + 1))
      throw new Error('Relecture du buffer compute incorrecte.');
    const kernel = Fn(() => {
      const x = instanceIndex.mod(16),
        y = instanceIndex.div(16);
      textureStore(tex, uvec2(x, y), vec4(float(x).div(15), float(y).div(15), 0.25, 1)).toWriteOnly();
    })().compute(256);
    await renderer.computeAsync(kernel);
    material.fragmentNode = texture(tex);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(geometry, material));
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, 16, 16);
    let correct = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (Math.abs(Number(pixels[i + 2]) - 64) <= 1 && pixels[i + 3] === 255) correct++;
    if (correct !== 256) throw new Error(`Relecture StorageTexture : ${correct}/256 texels conformes.`);
    return {
      status: 'passed',
      detail: '32 valeurs de buffer et 256 texels calculés, rendus et relus correctement.',
      durationMs: performance.now() - started,
    };
  } catch (error) {
    return { status: 'failed', detail: error instanceof Error ? error.message : String(error) };
  } finally {
    renderer.setRenderTarget(null);
    tex.dispose();
    target.dispose();
    geometry.dispose();
    material.dispose();
  }
}
