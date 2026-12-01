import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync, zipSync } from 'fflate';
import {
  createFilmLook,
  createLook,
  createFiniteLook,
  createFlowLook,
  createPickupLook,
  pickupLook,
  setLookFlow,
  type BrushStroke,
} from '../packages/domain/src';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import {
  decodeProject,
  encodeProject,
  openProject,
  sha256,
  MAX_PROJECT_BYTES,
} from '../packages/project-io/src/archive';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { completeFaceProfile, detailedFaceProfile, neutralFaceProfile } from '../packages/domain/src/face-profile';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
function fixture(size: number) {
  const look = createFilmLook(),
    mask = buildMask(face, size),
    atlas = new PaintAtlas(size, mask);
  look.id = 'project-unit-fixture';
  look.createdAt = '2026-10-24T00:00:00.000Z';
  for (let i = 0; i < 20; i++) {
    const layer = look.layers[i % 6]!,
      product = look.products.find(p => p.id === layer.productId)!;
    const u = layer.region === 'leftCheek' ? 0.73 : layer.region === 'rightCheek' ? 0.27 : 0.5;
    const v = layer.region.includes('Cheek') ? 0.47 : layer.region === 'upperLip' ? 0.335 : 0.28;
    const stroke: BrushStroke = {
      id: `io-${i}`,
      layerId: layer.id,
      radiusUV: 0.025,
      load: 0.65,
      mode: 'deposit',
      seed: product.parameters.seed,
      applicator: 'precision-tip',
      samples: [0, 1].map(n => ({
        uv: { u: u + n * 0.01, v },
        pressure: 0.6,
        tMs: n * 50,
        angleRad: 0,
        ...(i >= 4 ? { simulationTick: i * 6 + n } : {}),
      })),
      ...(i >= 4 ? { material: { model: 'surface-film-v1' }, transfer: { model: 'finite-brush-v1', flow: 1 } } : {}),
    };
    look.strokes.push(stroke);
  }
  look.simulation.tick = 600;
  atlas.replay(look);
  return { look, atlas, mask, checkpoint: atlas.checkpoint(look) };
}
const pack = (files: Record<string, Uint8Array>) => zipSync(files, { level: 0 });
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
function sameBytes(a: ArrayBufferView, b: ArrayBufferView) {
  expect(a.byteLength).toBe(b.byteLength);
  expect(
    Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength)),
  ).toBe(true);
}
function sameCheckpoint(a: PaintCheckpoint, b: PaintCheckpoint) {
  const { scalar: aScalar, material: aMaterial, ...aDescriptor } = a;
  const { scalar: bScalar, material: bMaterial, ...bDescriptor } = b;
  expect(aDescriptor).toEqual(bDescriptor);
  sameBytes(aScalar, bScalar);
  sameBytes(aMaterial, bMaterial);
}
async function changeDescriptor(archive: Uint8Array, edit: (value: Record<string, unknown>) => void) {
  const files = unzipSync(archive),
    descriptor = JSON.parse(new TextDecoder().decode(files['paint.json']!));
  edit(descriptor);
  files['paint.json'] = bytes(descriptor);
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']!));
  manifest.files['paint.json'] = { bytes: files['paint.json'].length, sha256: await sha256(files['paint.json']) };
  files['manifest.json'] = bytes(manifest);
  return pack(files);
}
describe('Projet portable et checkpoints exacts', () => {
  it.each(['v1', 'v2', 'v3'])(
    'conserve une morphologie %s séparée du look et refuse les paramètres invalides',
    async version => {
      const source = fixture(1024),
        faceProfile =
          version === 'v1'
            ? neutralFaceProfile()
            : version === 'v2'
              ? detailedFaceProfile(neutralFaceProfile())
              : completeFaceProfile(neutralFaceProfile());
      faceProfile.parameters.eyeSize = 0.3;
      faceProfile.parameters.lipVolume = -0.45;
      if (faceProfile.model === 'local-face-shape-v2')
        Object.assign(faceProfile.parameters, {
          eyeRoundness: -0.5,
          upperLidDrop: 0.6,
          lidHood: 0.4,
          eyeProjection: 0.7,
          lipFullness: -0.5,
        });
      if (faceProfile.model === 'local-face-shape-v3')
        Object.assign(faceProfile.parameters, {
          headWidth: 0.4,
          headHeight: -0.3,
          headDepth: 0.7,
          chinProjection: 0.5,
          noseTip: 0.35,
        });
      const project = {
        look: source.look,
        checkpoint: source.checkpoint,
        maskSha256: await sha256(source.mask),
        faceProfile,
      };
      const archive = await encodeProject(project),
        decoded = await decodeProject(archive);
      expect(decoded.faceProfile).toEqual(faceProfile);
      expect(decoded.look).toEqual(source.look);
      sameCheckpoint(decoded.checkpoint, source.checkpoint);
      expect(JSON.parse(new TextDecoder().decode(unzipSync(archive)['manifest.json']!)).format).toBe(
        'makeup-project-v2',
      );
      const files = unzipSync(archive),
        manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']!));
      manifest.faceProfile.parameters.eyeSize = 5;
      files['manifest.json'] = bytes(manifest);
      await expect(decodeProject(pack(files))).rejects.toThrow('hors limites');
      faceProfile.parameters.eyeSize = Infinity;
      await expect(encodeProject(project)).rejects.toThrow('hors limites');
    },
  );
  let saved: Awaited<ReturnType<typeof decodeProject>>, archive: Uint8Array;
  beforeAll(async () => {
    const source = fixture(1024);
    archive = await encodeProject({
      look: source.look,
      checkpoint: source.checkpoint,
      maskSha256: await sha256(source.mask),
    });
    saved = await decodeProject(archive);
  });
  it('restaure exactement vingt gestes mixtes, les deux familles de champs et le rendu CPU', () => {
    const source = fixture(128),
      restored = new PaintAtlas(128, source.mask);
    restored.restoreCheckpoint(source.look, source.checkpoint);
    sameCheckpoint(restored.checkpoint(source.look), source.checkpoint);
    const actual = restored.compose(source.look),
      expected = source.atlas.compose(source.look);
    sameBytes(actual.color, expected.color);
    sameBytes(actual.surface, expected.surface);
  });
  it('continue le séchage et la gomme depuis le checkpoint sans changer le bilan', () => {
    const source = fixture(128),
      restored = new PaintAtlas(128, source.mask);
    restored.restoreCheckpoint(source.look, source.checkpoint);
    for (const atlas of [source.atlas, restored]) {
      atlas.advanceToTick(1500);
      const stroke = source.look.strokes.at(-1)!,
        layer = source.look.layers.find(l => l.id === stroke.layerId)!,
        product = source.look.products.find(p => p.id === layer.productId)!;
      atlas.applyStroke({ ...stroke, transfer: undefined, mode: 'erase' }, product, layer);
    }
    source.look.simulation.tick = 1500;
    sameCheckpoint(restored.checkpoint(source.look), source.atlas.checkpoint(source.look));
  });
  it('archive les bits float32, le look et l’horloge sans avatar ni image', () => {
    const source = fixture(1024);
    expect(saved.look).toEqual(source.look);
    sameCheckpoint(saved.checkpoint, source.checkpoint);
    expect(Object.keys(unzipSync(archive)).sort()).toEqual(['look.json', 'manifest.json', 'paint.bin', 'paint.json']);
  });
  it('détecte une modification des gestes ou des pixels binaires', async () => {
    for (const path of ['look.json', 'paint.bin']) {
      const files = unzipSync(archive);
      files[path]![1] = files[path]![1]! ^ 1;
      await expect(decodeProject(pack(files))).rejects.toThrow('Intégrité');
    }
  });
  it('refuse une version, une horloge ou un nombre de gestes différent, même avec un hash recalculé', async () => {
    for (const edit of [
      (d: Record<string, unknown>) => {
        d.format = 'unknown';
      },
      (d: Record<string, unknown>) => {
        d.tick = 601;
      },
      (d: Record<string, unknown>) => {
        d.strokeCount = 19;
      },
    ]) {
      await expect(decodeProject(await changeDescriptor(archive, edit))).rejects.toThrow();
    }
  });
  it('refuse un autre masque ou une disposition corrompue avant de modifier l’atlas courant', () => {
    const source = fixture(128),
      other = source.mask.slice();
    other.fill(0, 0, other.length / 2);
    const atlas = new PaintAtlas(128, other);
    expect(() => atlas.restoreCheckpoint(source.look, source.checkpoint)).toThrow();
    expect(atlas.fields.size).toBe(0);
  });
  it('refuse des champs NaN, négatifs et un bilan impossible', async () => {
    for (const invalid of [NaN, -1, Infinity]) {
      const checkpoint = structuredClone(saved.checkpoint);
      checkpoint.scalar[0] = invalid;
      await expect(encodeProject({ ...saved, checkpoint })).rejects.toThrow('Champ');
    }
    const checkpoint = structuredClone(saved.checkpoint);
    checkpoint.material[2] = 1;
    checkpoint.material[3] = 0;
    await expect(encodeProject({ ...saved, checkpoint })).rejects.toThrow('Bilan');
  });
  it('garde les cinq versions JSON lisibles', async () => {
    for (const look of [createLook(), createFiniteLook(), createFilmLook(), createFlowLook(), createPickupLook()])
      expect((await openProject(bytes(look))).look).toEqual(look);
  });
  it('conserve les événements v0.4 et les bits du film étalé, puis reprend les mêmes pas', async () => {
    const source = fixture(1024);
    let look = setLookFlow(source.look, true);
    source.atlas.configureSimulation(look);
    source.atlas.advanceToTick(603);
    look.simulation.tick = 603;
    look = setLookFlow(look, false);
    source.atlas.configureSimulation(look);
    source.atlas.advanceToTick(606);
    look.simulation.tick = 606;
    look = setLookFlow(look, true);
    source.atlas.configureSimulation(look);
    source.atlas.advanceToTick(609);
    look.simulation.tick = 609;
    const checkpoint = source.atlas.checkpoint(look);
    const decoded = await decodeProject(
      await encodeProject({ look, checkpoint, maskSha256: await sha256(source.mask) }),
    );
    expect(decoded.look).toEqual(look);
    sameCheckpoint(decoded.checkpoint, checkpoint);
    const restored = new PaintAtlas(1024, source.mask);
    restored.restoreCheckpoint(decoded.look, decoded.checkpoint);
    source.atlas.advanceToTick(612);
    restored.advanceToTick(612);
    look.simulation.tick = 612;
    sameCheckpoint(source.atlas.checkpoint(look), restored.checkpoint(look));
  });
  it('lit également une archive recompressée en DEFLATE', async () => {
    const compressed = zipSync(unzipSync(archive), { level: 6 });
    expect(compressed.length).toBeLessThan(archive.length);
    const decoded = await decodeProject(compressed);
    expect(decoded.look).toEqual(saved.look);
    expect(decoded.maskSha256).toBe(saved.maskSha256);
    sameCheckpoint(decoded.checkpoint, saved.checkpoint);
  });
  it('archive la réserve retenue v0.5 et continue le transfert depuis les mêmes bits', async () => {
    const source = fixture(1024),
      look = pickupLook(source.look);
    source.atlas.configureSimulation(look);
    const last = look.strokes.at(-1)!,
      layer = look.layers.find(layer => layer.id === last.layerId)!,
      product = look.products.find(product => product.id === layer.productId)!;
    const stroke: BrushStroke = {
      ...last,
      id: 'lift-v5',
      mode: 'smudge',
      transfer: undefined,
      pickup: { model: 'brush-pickup-v1' },
      samples: [{ ...last.samples.at(-1)!, tMs: 0, simulationTick: 600 }],
    };
    source.atlas.applyStroke(stroke, product, layer);
    look.strokes.push(stroke);
    const checkpoint = source.atlas.checkpoint(look);
    expect(checkpoint.format).toBe('paint-f32-v2');
    expect(checkpoint.brush!.values.some(value => value > 0)).toBe(true);
    const encoded = await encodeProject({ look, checkpoint, maskSha256: await sha256(source.mask) }),
      decoded = await decodeProject(encoded);
    expect(decoded.look).toEqual(look);
    sameCheckpoint(checkpoint, decoded.checkpoint);
    sameBytes(checkpoint.brush!.values, decoded.checkpoint.brush!.values);
    const restored = new PaintAtlas(1024, source.mask);
    restored.restoreCheckpoint(decoded.look, decoded.checkpoint);
    const next: BrushStroke = { ...stroke, id: 'after-v5' };
    source.atlas.applyStroke(next, product, layer);
    restored.applyStroke(next, product, layer);
    look.strokes.push(next);
    sameCheckpoint(source.atlas.checkpoint(look), restored.checkpoint(look));
    const invalid = structuredClone(checkpoint);
    invalid.brush!.values[0] = 1;
    expect(() => restored.restoreCheckpoint({ ...look, strokes: look.strokes.slice(0, -1) }, invalid)).toThrow(
      'Capacité',
    );
    const malformed = await changeDescriptor(encoded, descriptor => {
      (descriptor.brush as Record<string, unknown>).channels = ['unknown'];
    });
    await expect(decodeProject(malformed)).rejects.toThrow('réserve');
  });
  it('refuse les entrées ZIP inattendues et les chemins de fichiers', async () => {
    for (const name of ['preview.png', '../portrait.png']) {
      const files = unzipSync(archive);
      files[name] = new Uint8Array([1]);
      await expect(decodeProject(pack(files))).rejects.toThrow('Entrée');
    }
  });
  it('borne la décompression avant allocation depuis les tailles du répertoire ZIP', async () => {
    const malformed = archive.slice(),
      view = new DataView(malformed.buffer);
    for (let at = 0; at < malformed.length - 46; at++)
      if (view.getUint32(at, true) === 0x02014b50) {
        view.setUint32(at + 24, MAX_PROJECT_BYTES + 1, true);
        break;
      }
    await expect(decodeProject(malformed)).rejects.toThrow('volumineux');
    await expect(openProject(new Uint8Array(MAX_PROJECT_BYTES + 1))).rejects.toThrow('96 Mio');
  });
  it('refuse une archive tronquée et une horloge de capture incohérente', async () => {
    await expect(decodeProject(archive.slice(0, -22))).rejects.toThrow();
    const source = fixture(128);
    source.look.simulation.tick++;
    expect(() => source.atlas.checkpoint(source.look)).toThrow('Horloge');
  });
});
