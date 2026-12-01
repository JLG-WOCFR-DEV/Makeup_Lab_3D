import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { FiberContactJob } from '../apps/web-studio/src/fiber-contact-job';
import {
  contactPositions,
  packContacts,
  unpackContacts,
  type ContactPacket,
} from '../apps/web-studio/src/fiber-contact-data';
import { solveFiberContacts, type ContactFiber } from '../apps/web-studio/src/fiber-contact';
import { sameBits } from './same-bits';
import { readFileSync } from 'node:fs';
import { FiberInteractions } from '../apps/web-studio/src/fiber-interactions';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { CATALOG, createStudyLook, interactiveGroomingLook, kitFrom } from '../packages/domain/src';

class TestWorker {
  static instances: TestWorker[] = [];
  onmessage: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  sent: ContactPacket[] = [];
  terminated = false;
  constructor() {
    TestWorker.instances.push(this);
  }
  postMessage(packet: ContactPacket) {
    this.sent.push(packet);
  }
  terminate() {
    this.terminated = true;
  }
  complete() {
    const packet = this.sent.at(-1)!,
      fibers = unpackContacts(packet),
      report = solveFiberContacts(fibers, packet.groups);
    this.onmessage?.({ data: { report, positions: contactPositions(fibers) } });
  }
}
const input = (offset = 0): ContactFiber[] =>
  [0, 0.0003].map(x => ({
    points: Array.from({ length: 13 }, (_, i) => new THREE.Vector3(x + offset, i * 0.0005, 0)),
    radii: Array(13).fill(0.00003),
    mascara: Array(13).fill(0.9),
    dry: Array(13).fill(0.5),
    group: 'rightEyelashes:upper',
  }));
afterEach(() => {
  vi.unstubAllGlobals();
  TestWorker.instances = [];
});

it('le paquet transférable conserve les coordonnées et le résultat exact du solveur', () => {
  const a = input(),
    b = unpackContacts(packContacts(a, [[0, 1]]));
  solveFiberContacts(a, [[0, 1]]);
  solveFiberContacts(b, [[0, 1]]);
  expect(sameBits(contactPositions(a), contactPositions(b))).toBe(true);
});
it('un calcul en vol et seulement la dernière demande suivante, sans file croissante', async () => {
  vi.stubGlobal('Worker', TestWorker);
  const runner = new FiberContactJob(),
    worker = TestWorker.instances[0]!;
  const first = runner.run(input(), [[0, 1]]),
    superseded = runner.run(input(0.1), [[0, 1]]),
    last = runner.run(input(0.2), [[0, 1]]);
  expect(await superseded).toBeNull();
  expect(worker.sent.length).toBe(1);
  worker.complete();
  const a = await first;
  expect(a!.positions[0]).toBe(0);
  expect(worker.sent.length).toBe(2);
  worker.complete();
  const b = await last;
  expect(b!.positions[0]).toBe(0.2);
  runner.dispose();
  expect(worker.terminated).toBe(true);
});
it('libérer un style annule les réponses en vol et en attente', async () => {
  vi.stubGlobal('Worker', TestWorker);
  const runner = new FiberContactJob(),
    a = runner.run(input(), []),
    b = runner.run(input(0.1), []);
  runner.dispose();
  expect(await a).toBeNull();
  expect(await b).toBeNull();
  expect(await runner.run(input(), [])).toBeNull();
});
it('une erreur de worker est visible et conserve le repli déterministe', async () => {
  vi.stubGlobal('Worker', TestWorker);
  const runner = new FiberContactJob(),
    result = runner.run(input(), [[0, 1]]);
  TestWorker.instances[0]!.onerror?.({ message: 'worker de test indisponible' });
  expect((await result)!.report.groups).toBe(1);
  expect(runner.error).toContain('indisponible');
  expect(runner.asynchronous).toBe(false);
  runner.dispose();
});

it('une réponse sans déplacement efface aussi le dernier aperçu de paquet', async () => {
  vi.stubGlobal('Worker', TestWorker);
  const positions: number[] = [],
    normals: number[] = [],
    uv: number[] = [],
    mapped: number[] = [],
    indices: number[] = [];
  for (let f = 0; f < 2; f++)
    for (let j = 0; j <= 12; j++)
      for (let k = 0; k < 4; k++) {
        const angle = (k * Math.PI) / 2,
          i = positions.length / 3;
        positions.push(f * 0.0003 + Math.cos(angle) * 0.00003, j * 0.0005, Math.sin(angle) * 0.00003);
        normals.push(Math.cos(angle), 0, Math.sin(angle));
        uv.push(k / 4, j / 12);
        mapped.push(0.87 + f * 0.002, 0.03 + j * 0.001);
        if (j < 12) {
          const next = i - k + ((k + 1) % 4);
          indices.push(i, next, i + 4, next, next + 4, i + 4);
        }
      }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  for (const [name, values, size] of [
    ['position', positions, 3],
    ['normal', normals, 3],
    ['uv', uv, 2],
    ['makeupUV', mapped, 2],
  ] as const)
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  const mesh = new THREE.Mesh(geometry),
    root = new THREE.Group();
  root.add(mesh);
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const look = interactiveGroomingLook(createStudyLook(kitFrom(CATALOG, ['mascara-brun'])));
  look.strokes.push({
    id: 'clump',
    layerId: look.layers.find(l => l.region === 'rightEyelashes')!.id,
    mode: 'deposit',
    applicator: 'precision-tip',
    radiusUV: 0.03,
    load: 0,
    seed: 0,
    grooming: { model: 'fiber-groom-v3' },
    samples: [],
  });
  const p = geometry.getAttribute('position'),
    n = geometry.getAttribute('normal'),
    rest = Float32Array.from(p.array),
    originalNormal = Float32Array.from(n.array);
  const interactions = new FiberInteractions(root, [mesh], face),
    worker = TestWorker.instances[0]!;
  interactions.update(look, false, () => ({ coverage: 0.95, dry: 0.5, kind: 'mascara' }), 1);
  worker.complete();
  await Promise.resolve();
  expect(sameBits(rest, p.array)).toBe(false);
  p.array.set(rest);
  n.array.set(originalNormal);
  interactions.update(look, false, () => ({ coverage: 0, dry: 0, kind: 'mascara' }), 2);
  expect(interactions.pending).toBe(true);
  expect(sameBits(rest, p.array)).toBe(false);
  worker.complete();
  await Promise.resolve();
  expect(sameBits(rest, p.array)).toBe(true);
  expect(sameBits(originalNormal, n.array)).toBe(true);
  expect(interactions.pending).toBe(false);
  interactions.dispose();
  geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});

it('le paquet en attente reste figé quand les objets de l’aperçu changent', async () => {
  vi.stubGlobal('Worker', TestWorker);
  const runner = new FiberContactJob(),
    worker = TestWorker.instances[0]!;
  const first = runner.run(input(), []),
    pending = input(0.3),
    next = runner.run(pending, []);
  pending[0]!.points[0]!.set(100, 100, 100);
  worker.complete();
  await first;
  worker.complete();
  expect((await next)!.positions[0]).toBe(0.3);
  runner.dispose();
});
