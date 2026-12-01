import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CATALOG, createStudyLook, interactiveGroomingLook, kitFrom } from '../packages/domain/src';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { buildEyelashFibres, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import { GroomSystem } from '../apps/web-studio/src/groom-system';
import { unpackContacts, contactPositions, type ContactPacket } from '../apps/web-studio/src/fiber-contact-data';
import { solveFiberContacts, type ContactFiber } from '../apps/web-studio/src/fiber-contact';
import { contactMetrics, renderedContacts } from './fiber-contact-metrics';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import type { EyelashSettings } from '../apps/web-studio/src/eyelash-styles';

const settingsList = [
  { style: 'natural', length: 1, thickness: 1, density: 1 },
  { style: 'full', length: 1, thickness: 1, density: 1 },
  { style: 'volume', length: 1, thickness: 1.6, density: 1.8 },
] satisfies EyelashSettings[];
it.each(METAHUMAN_FACES.flatMap(({ id }) => settingsList.map(settings => ({ id, ...settings }))))(
  '$id / $style : cils chargés séparés jusque dans le maillage rendu',
  async ({ id, ...settings }) => {
    const directory = `apps/web-studio/public/assets/avatars/${id}/`,
      meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync(directory + meta.geometry.file)).buffer,
      '',
    );
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    let result = { maxPenetration: 0, count: 0, pinned: 0, maxPinned: 0 };
    let rest: ContactFiber[] = [],
      maxStretch = 0,
      rootError = 0,
      converged = false;
    class LocalWorker {
      onmessage: ((event: unknown) => void) | null = null;
      postMessage(packet: ContactPacket) {
        const fibers = unpackContacts(packet),
          before = contactMetrics(fibers),
          start = performance.now();
        rest = unpackContacts(packet);
        const lengths = fibers.map(f => f.points.slice(1).map((p, j) => p.distanceTo(f.points[j]!)));
        const report = solveFiberContacts(fibers, packet.groups),
          ms = performance.now() - start;
        let totalStretch = 0;
        converged = report.converged;
        fibers.forEach((f, i) => {
          rootError = Math.max(rootError, f.points[0]!.distanceTo(rest[i]!.points[0]!));
          let total = 0;
          f.points.slice(1).forEach((p, j) => {
            const l = p.distanceTo(f.points[j]!);
            total += l;
            maxStretch = Math.max(maxStretch, Math.abs(l / lengths[i]![j]! - 1));
          });
          totalStretch = Math.max(totalStretch, Math.abs(total / lengths[i]!.reduce((a, b) => a + b, 0) - 1));
        });
        result = contactMetrics(fibers);
        console.info('cils réels', {
          id,
          style: settings.style,
          before,
          after: result,
          iterations: report.iterations,
          maxStretch,
          totalStretch,
          ms,
        });
        this.onmessage?.({ data: { report, positions: contactPositions(fibers) } });
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', LocalWorker);
    const face = parseCanonicalOBJ(
      readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    const look = interactiveGroomingLook(createStudyLook(kitFrom(CATALOG, ['mascara-brun'])));
    look.strokes.push({
      id: 'dense',
      layerId: look.layers.find(l => l.region === 'rightEyelashes')!.id,
      mode: 'deposit',
      applicator: 'precision-tip',
      radiusUV: 0.04,
      load: 0,
      seed: 1,
      grooming: { model: 'fiber-groom-v3' },
      contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
      samples: [
        { uv: { u: 0.82, v: 0.035 }, pressure: 1, angleRad: 0, tMs: 0, simulationTick: 0 },
        { uv: { u: 0.97, v: 0.045 }, pressure: 1, angleRad: 0, tMs: 80, simulationTick: 0 },
      ],
    });
    try {
      for (const mesh of meshes) {
        bindLashMakeupUV(mesh);
        const original = mesh.geometry;
        mesh.geometry = buildEyelashFibres(mesh, undefined, settings);
        original.dispose();
        const groom = new GroomSystem(scene, [mesh], face);
        groom.setCoating(() => ({ coverage: 0.95, dry: 0.8, kind: 'mascara' }));
        groom.update(look);
        await Promise.resolve();
        expect(result.maxPenetration).toBeLessThanOrEqual(1e-7);
        expect(rootError).toBe(0);
        expect(maxStretch).toBeLessThan(1e-9);
        expect(converged).toBe(true);
        const rendered = renderedContacts(scene, mesh, rest, EYELASH_FIBRES.sections, EYELASH_FIBRES.sides);
        expect(rendered.length).toBe(rest.length);
        expect(contactMetrics(rendered).maxPenetration).toBeLessThanOrEqual(1e-7);
        groom.dispose();
      }
    } finally {
      vi.unstubAllGlobals();
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    }
  },
);
