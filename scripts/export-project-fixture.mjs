import { createServer } from 'vite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { projectFixture } = await server.ssrLoadModule('/scripts/project-fixture.ts');
  const { PaintAtlas } = await server.ssrLoadModule('/packages/paint-engine/src/atlas.ts');
  const { buildMask, parseCanonicalOBJ } = await server.ssrLoadModule('/packages/face-canonical/src/model.ts');
  const { encodeProject, decodeProject, sha256 } = await server.ssrLoadModule('/packages/project-io/src/archive.ts');
  const mask = buildMask(
      parseCanonicalOBJ(await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
      1024,
    ),
    look = projectFixture(mask);
  const atlas = new PaintAtlas(1024, mask);
  atlas.replay(look);
  const archive = await encodeProject({ look, checkpoint: atlas.checkpoint(look), maskSha256: await sha256(mask) });
  const restored = await decodeProject(archive);
  if (JSON.stringify(restored.look) !== JSON.stringify(look)) throw new Error('Fixture non réouvrable.');
  await mkdir('output/project-proof', { recursive: true });
  await writeFile('output/project-proof/twenty-strokes.makeup', archive);
  await writeFile('output/project-proof/twenty-strokes.look.json', JSON.stringify(look, null, 2));
  const corrupt = archive.slice();
  corrupt[100] ^= 1;
  await writeFile('output/project-proof/corrupt.makeup', corrupt);
  console.log(
    JSON.stringify({
      bytes: archive.length,
      strokes: look.strokes.length,
      tick: restored.checkpoint.tick,
      cells: restored.checkpoint.layout.count,
      archiveSha256: await sha256(archive),
    }),
  );
} finally {
  await server.close();
}
