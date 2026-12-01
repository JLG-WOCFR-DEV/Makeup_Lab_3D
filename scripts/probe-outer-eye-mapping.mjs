import { createServer } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import * as THREE from 'three/webgpu';
const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { loadFace } = await server.ssrLoadModule('/tests/anatomy-metrics.ts');
  const { parseCanonicalOBJ, regionClassifier } = await server.ssrLoadModule('/packages/face-canonical/src/model.ts');
  const { FaceMotionRig } = await server.ssrLoadModule('/apps/web-studio/src/face-motion-rig.ts');
  const { surfacePaintUV } = await server.ssrLoadModule('/apps/web-studio/src/surface-picking.ts');
  const face = parseCanonicalOBJ(
    await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const loaded = await loadFace('makeup-neutral', face),
    classify = regionClassifier(face, 'p1-regions-v5');
  try {
    const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
    const meta = JSON.parse(await readFile(directory + 'face-motion.json', 'utf8'));
    const rig = new FaceMotionRig(meta, Uint8Array.from(await readFile(directory + meta.file)).buffer);
    rig.bind(loaded.skin, 'skin');
    rig.bindLidUV(loaded.skin);
    const weights = new Float32Array(16);
    weights.fill(1, 0, 4);
    rig.apply(weights);
    loaded.skin.geometry.computeBoundingSphere();
    const rows = [];
    for (const side of [0, 1])
      for (const u0 of [0.27, 0.28, 0.29, 0.3, 0.31, 0.32])
        for (const v of [0.63, 0.64, 0.65, 0.66, 0.67]) {
          const u = side ? 1 - u0 : u0,
            point = loaded.surface.paintWorldPoint({ u, v });
          const hit =
            point &&
            new THREE.Raycaster(
              point.clone().add(new THREE.Vector3(0, 0, 1)),
              new THREE.Vector3(0, 0, -1),
            ).intersectObject(loaded.skin)[0];
          const picked = hit && surfacePaintUV(hit, false);
          rows.push({
            u,
            v,
            projected: !!point,
            picked: picked ?? null,
            region: picked && classify(picked),
            error: picked ? Math.hypot(picked.u - u, picked.v - v) : null,
          });
        }
    const result = { missing: rows.filter(r => !r.picked), maxError: Math.max(...rows.map(r => r.error ?? 0)), rows };
    await writeFile('output/cosmetic-surface-results/outer-eye-mapping.json', JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally {
    loaded.surface.dispose();
  }
} finally {
  await server.close();
}
