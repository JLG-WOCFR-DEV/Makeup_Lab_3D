import { createServer } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';

// Diagnostic de champs isolé, sans rendu, IndexedDB ou modification des recettes.
const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { parseLook } = await server.ssrLoadModule('/packages/domain/src/parse-look.ts');
  const { PaintAtlas } = await server.ssrLoadModule('/packages/paint-engine/src/atlas.ts');
  const { buildMask, parseCanonicalOBJ, regionGrid } = await server.ssrLoadModule(
    '/packages/face-canonical/src/model.ts',
  );
  const face = parseCanonicalOBJ(
    await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const result = [];
  for (const path of process.argv.slice(2)) {
    const look = parseLook(await readFile(path, 'utf8'));
    const atlas = new PaintAtlas(256, buildMask(face, 256, look.atlas.regionMaskVersion), (region, resolution) =>
      regionGrid(face, look.atlas.regionMaskVersion, region, resolution),
    );
    atlas.replay(look);
    const composed = atlas.compose(look, undefined, undefined, true);
    const rows = [0.625, 0.635, 0.645, 0.655, 0.665].map(v => {
      const i = Math.floor((1 - v) * 256) * 256 + Math.floor(0.35 * 256);
      return {
        u: 0.35,
        v,
        powder: composed.transmit[i * 4 + 3] / 255,
        pigment: composed.color[i * 4 + 3] / 255,
        roughnessOffset: composed.surface[i * 4 + 1] / 255,
        nativeRoughnessWeight: composed.surface[i * 4 + 2] / 255,
        clearcoat: composed.surface[i * 4] / 255,
        specularFactor: composed.finish[i * 4] / 255,
      };
    });
    let cells = 0,
      empty = 0,
      powderSum = 0;
    // Bande centrale couverte par les trajets de corps du fard : trous entre deux bandes étroites.
    for (let y = Math.floor((1 - 0.665) * 256); y <= Math.floor((1 - 0.645) * 256); y++)
      for (let x = Math.floor(0.32 * 256); x <= Math.floor(0.39 * 256); x++) {
        const i = y * 256 + x;
        if (!atlas.mask[i]) continue;
        const coverage = composed.transmit[i * 4 + 3] / 255;
        cells++;
        powderSum += coverage;
        if (coverage === 0) empty++;
      }
    result.push({
      path,
      schemaVersion: look.schemaVersion,
      rows,
      bodyBand: { cells, empty, emptyFraction: empty / cells, meanPowderCoverage: powderSum / cells },
    });
  }
  await writeFile('output/cosmetic-surface-results/style-coverage.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  await server.close();
}
