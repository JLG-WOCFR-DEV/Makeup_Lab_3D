import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CATALOG, createStudyLook, kitFrom, setLookFlow, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { encodeProject, decodeProject, sha256 } from '../packages/project-io/src/archive';
import { sameBits } from './same-bits';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const kit = ['teint-cou-clair', 'voile-duvet', 'mascara-brun', 'gel-sourcils-transparent'];
const study = () => setLookFlow(createStudyLook(kitFrom(CATALOG, kit)), false);
const grid = (region: Parameters<typeof regionGrid>[2], size: number) =>
  regionGrid(face, 'p1-regions-v4', region, size);
function painted(size: number) {
  const look = study(),
    mask = buildMask(face, size, 'p1-regions-v4'),
    atlas = new PaintAtlas(size, mask, grid);
  for (const [region, productId, u, v, brush] of [
    ['neck', kit[0]!, 0.09, 0.08, 'kabuki'],
    ['faceSkin', kit[1]!, 0.5, 0.82, 'powder'],
    ['rightEyelashes', kit[2]!, 0.89, 0.035, 'spoolie'],
    ['leftEyelashes', kit[2]!, 0.89, 0.105, 'spoolie'],
  ] as const) {
    const layer = look.layers.find(layer => layer.productId === productId && layer.region === region)!;
    const stroke: BrushStroke = {
      id: region,
      layerId: layer.id,
      mode: 'deposit',
      applicator: 'soft-brush',
      radiusUV: 0.025,
      load: 0.65,
      seed: 12,
      contact: { model: 'brush-contact-v1', brush, target: region === 'faceSkin' ? 'all' : region },
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v1', flow: 1 },
      samples: [0, 1].map(i => ({
        uv: { u: u + i * 0.008, v },
        angleRad: 0.4,
        pressure: 0.7,
        tMs: i * 100,
        simulationTick: 0,
      })),
    };
    look.strokes.push(stroke);
  }
  atlas.replay(look);
  return { look, atlas, mask };
}

it('ajoute trois îlots sans changer les neuf régions du masque v3', () => {
  const previous = buildMask(face, 256, 'p1-regions-v3'),
    next = buildMask(face, 256, 'p1-regions-v4');
  let changed = 0;
  const counts = new Uint32Array(13);
  for (let i = 0; i < next.length; i++) {
    if (previous[i] && previous[i] !== next[i]) changed++;
    counts[next[i]!]!++;
  }
  expect(changed).toBe(0);
  expect([counts[10], counts[11], counts[12]].every(n => n! > 100)).toBe(true);
});
it('isole le voile du duvet de tous les canaux de peau', () => {
  const { look, atlas } = painted(256);
  const withFuzz = atlas.compose(look, undefined, undefined, true);
  const expected = {
    color: withFuzz.color.slice(),
    surface: withFuzz.surface.slice(),
    transmit: withFuzz.transmit.slice(),
    fuzz: withFuzz.fuzz.slice(),
  };
  const without = atlas.compose(
    { ...look, layers: look.layers.filter(l => l.productId !== 'voile-duvet') },
    undefined,
    undefined,
    true,
  );
  expect(sameBits(expected.color, without.color)).toBe(true);
  expect(sameBits(expected.surface, without.surface)).toBe(true);
  expect(sameBits(expected.transmit, without.transmit)).toBe(true);
  expect(expected.fuzz.some(n => n > 0)).toBe(true);
  expect(without.fuzz.every(n => n === 0)).toBe(true);
});
it('valide le contrat v0.10 et refuse les effets sur la mauvaise surface', () => {
  const { look } = painted(128);
  expect(parseLook(JSON.stringify(look)).schemaVersion).toBe('0.10.0');
  for (const kind of ['fuzz', 'unknown']) {
    const invalid = structuredClone(look);
    Object.assign(invalid.products[2]!.surfaceCosmetic!, { kind });
    expect(() => parseLook(JSON.stringify(invalid))).toThrow();
  }
  expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.9.0' }))).toThrow();
});
it('archive, importe et rejoue le cou, le duvet et les cils sans perte', async () => {
  const { look, atlas, mask } = painted(1024),
    checkpoint = atlas.checkpoint(look);
  const project = await decodeProject(await encodeProject({ look, checkpoint, maskSha256: await sha256(mask) }));
  expect(sameBits(project.checkpoint.material, checkpoint.material)).toBe(true);
  const replay = new PaintAtlas(1024, mask, grid);
  replay.replay(project.look);
  expect(sameBits(replay.checkpoint(project.look).material, checkpoint.material)).toBe(true);
  for (const stroke of look.strokes)
    expect(
      atlas.materialFields.get(stroke.layerId)?.some(n => n > 0),
      stroke.id,
    ).toBe(true);
});
