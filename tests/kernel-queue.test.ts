import { expect, test, vi } from 'vitest';
import type * as THREE from 'three/webgpu';
import { KernelQueue } from '../apps/web-studio/src/kernel-queue';

/** Moteur de rendu réduit à ce que la file lit ; `sent` garde, dans l'ordre, les réglages réellement calculés. */
function fake({ uniformBuffers = 1 } = {}) {
  const sent: { by: 'three' | 'file'; value: number; count: number }[] = [],
    ring = { destroy: vi.fn() },
    state = { value: 0 },
    kernel = (count = 64) => ({ count, workgroupSize: [64] }) as unknown as THREE.ComputeNode,
    values = new Float32Array(64);
  let written = new Float32Array(0),
    counted = 0;
  const uniforms = Array.from({ length: uniformBuffers }, () => ({
    isUniformBuffer: true,
    buffer: values,
    update: () => ((values[0] = state.value), (values[1] = counted), true),
    clearUpdateRanges: vi.fn(),
  }));
  const bindings = [{ bindings: [...uniforms, { isStorageBuffer: true, attribute: {} }] }];
  const device = {
    limits: { minUniformBufferOffsetAlignment: 256, maxComputeWorkgroupsPerDimension: 65535 },
    createBuffer: () => ring,
    createBindGroup: ({ entries }: { entries: { resource: { offset?: number } }[] }) => entries[0]!.resource.offset,
    createCommandEncoder: () => {
      let at = 0;
      return {
        beginComputePass: () => ({
          setPipeline: () => {},
          setBindGroup: (_: number, offset: number) => (at = offset / 4),
          dispatchWorkgroups: () => sent.push({ by: 'file', value: written[at]!, count: written[at + 1]! }),
          end: () => {},
        }),
        finish: () => ({}),
      };
    },
    queue: {
      writeBuffer: (_: unknown, __: number, data: Float32Array, from: number, size: number) =>
        (written = data.slice(from, from + size)),
      submit: vi.fn(),
    },
  };
  const updateBinding = vi.fn(),
    renderer = {
      backend: {
        device,
        get: () => ({ buffer: {}, pipeline: { getBindGroupLayout: () => ({}) } }),
        updateBinding,
      },
      _nodes: { updateForCompute: (k: { count: number }) => (counted = k.count) },
      _bindings: { getForCompute: () => bindings },
      _pipelines: { getForCompute: () => ({}) },
      compute: (k: { count: number }) => sent.push({ by: 'three', value: state.value, count: k.count }),
    } as unknown as THREE.WebGPURenderer;
  return { queue: new KernelQueue(renderer), kernel, state, sent, device, ring, updateBinding };
}
const launch = ({ queue, state }: ReturnType<typeof fake>, k: THREE.ComputeNode, from: number, to: number) => {
  for (let i = from; i < to; i++) {
    state.value = i;
    k.count = 64 + i;
    queue.compute(k);
  }
};

test('une suite part ensemble, dans l’ordre, chaque lancement avec ses réglages et son nombre de cellules', () => {
  const f = fake(),
    k = f.kernel();
  f.queue.run(() => launch(f, k, 0, 1200));
  expect(f.sent.map(({ value }) => value)).toEqual(Array.from({ length: 1200 }, (_, i) => i));
  // Le compte est tenu par Three : l'oublier sautait les dernières cellules d'une empreinte.
  expect(f.sent.every(({ value, count }) => count === 64 + value)).toBe(true);
  expect(f.sent.filter(({ by }) => by === 'three')).toHaveLength(1);
  expect(f.device.queue.submit).toHaveBeenCalledTimes(3);
  expect(f.queue.grouped).toBe(1199);
  expect(f.updateBinding).toHaveBeenCalledTimes(3);
});

test('un autre noyau ferme la suite avant de partir', () => {
  const f = fake(),
    a = f.kernel(),
    b = f.kernel();
  f.queue.run(() => {
    launch(f, a, 0, 3);
    launch(f, b, 3, 5);
    launch(f, a, 5, 7);
  });
  expect(f.sent.map(({ value }) => value)).toEqual([0, 1, 2, 3, 4, 5, 6]);
});

test('hors d’une suite, éteinte ou devant une forme inconnue, tout passe par Three', () => {
  const alone = fake();
  launch(alone, alone.kernel(), 0, 3);
  const off = fake();
  off.queue.enabled = false;
  off.queue.run(() => launch(off, off.kernel(), 0, 3));
  const unknown = fake({ uniformBuffers: 2 });
  unknown.queue.run(() => launch(unknown, unknown.kernel(), 0, 3));
  for (const f of [alone, off, unknown]) {
    expect(f.sent.map(({ by }) => by)).toEqual(['three', 'three', 'three']);
    expect(f.queue.grouped).toBe(0);
  }
});

test('une erreur en cours de suite n’abandonne pas ce qui était demandé, et la fermeture rend le tampon', () => {
  const f = fake();
  expect(() =>
    f.queue.run(() => {
      launch(f, f.kernel(), 0, 1);
      throw new Error('stop');
    }),
  ).toThrow('stop');
  f.queue.run(() => launch(f, f.kernel(), 1, 4));
  expect(f.sent.map(({ value }) => value)).toEqual([0, 1, 2, 3]);
  f.queue.dispose();
  expect(f.ring.destroy).toHaveBeenCalled();
});
