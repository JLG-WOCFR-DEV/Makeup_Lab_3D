import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG, createStudyLook, primaryLayersLook } from '../packages/domain/src';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { MAX_PROJECT_BYTES, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { applicationKit } from '../apps/web-studio/src/kit';
import { inspectImportedProject } from '../apps/web-studio/src/import-summary';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

async function sampleArchiveBytes(title = 'Étude test') {
  const look = primaryLayersLook(createStudyLook(applicationKit([CATALOG.defaultKit[0]!])));
  look.title = title;
  const mask = buildMask(face, 1024, 'p1-regions-v5');
  const atlas = new PaintAtlas(1024, mask, (region, size) => regionGrid(face, 'p1-regions-v5', region, size));
  atlas.replay(look);
  const checkpoint = atlas.checkpoint(look);
  return encodeProject({ look, checkpoint, maskSha256: await sha256(mask) });
}

describe('import-summary (C08 / OP-04 passe 2)', () => {
  it('résume un projet .makeup valide et ajoute un avertissement si une étude active existe', async () => {
    const bytes = await sampleArchiveBytes('Mon look soir');
    const result = await inspectImportedProject({
      fileName: 'mon-look.makeup',
      bytes,
      current: { title: 'Étude en cours', strokes: 3, hasUnsavedDraft: false },
      checkCompatibility: async () => null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.canImport).toBe(true);
    expect(result.summary.format).toBe('Projet .makeup');
    expect(result.summary.title).toBe('Mon look soir');
    expect(result.summary.hasCheckpoint).toBe(true);
    expect(result.summary.warnings.some(w => w.includes('Étude en cours'))).toBe(true);
  });

  it('résume un JSON de gestes et signale le rejeu sans champs ni forme de visage', async () => {
    const look = primaryLayersLook(createStudyLook(applicationKit([CATALOG.defaultKit[0]!])));
    look.title = 'Gestes JSON';
    const bytes = new TextEncoder().encode(JSON.stringify(look));
    const result = await inspectImportedProject({
      fileName: 'look.json',
      bytes,
      checkCompatibility: async () => null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.canImport).toBe(true);
    expect(result.summary.format).toBe('Gestes JSON');
    expect(result.summary.hasCheckpoint).toBe(false);
    expect(result.summary.warnings.some(w => w.includes('sans la forme du visage ni les champs exacts'))).toBe(true);
  });

  it('refuse une archive corrompue ou trop volumineuse sans exception non gérée', async () => {
    const corrupted = await inspectImportedProject({
      fileName: 'corrompu.makeup',
      bytes: new Uint8Array([
        0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c,
        0x0d, 0x0e, 0x0f, 0x10,
      ]),
    });
    expect(corrupted.ok).toBe(false);
    if (!corrupted.ok) expect(corrupted.error.length).toBeGreaterThan(5);

    const oversized = await inspectImportedProject({
      fileName: 'geant.makeup',
      bytes: { length: MAX_PROJECT_BYTES + 1 } as Uint8Array,
    });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.error).toContain('96 Mio');
  });

  it('bloque un projet incompatible (masque anatomique différent) avant toute mutation', async () => {
    const bytes = await sampleArchiveBytes('Autre masque');
    const result = await inspectImportedProject({
      fileName: 'autre.makeup',
      bytes,
      checkCompatibility: async () => 'Ce checkpoint utilise un autre masque anatomique.',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.canImport).toBe(false);
    if (!result.canImport) {
      expect(result.incompatibility).toBe('Ce checkpoint utilise un autre masque anatomique.');
    }
  });
});
