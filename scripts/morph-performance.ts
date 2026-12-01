import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { sha256 } from '../packages/project-io/src/archive';

/** Instrumentation du chemin utilisé par les curseurs, dans une étude isolée. */
export async function morphPerformance(studio: any, options: any, win: any) {
  const surface = studio.surface,
    hair = surface.visibleHair,
    samples: any[] = [],
    phases: Record<string, number[]> = {};
  let current: Record<string, number> = {};
  const wrap = (owner: any, key: string, label: string) => {
    if (!owner?.[key]) return;
    const original = owner[key];
    owner[key] = function (...args: any[]) {
      const t = performance.now();
      try {
        return original.apply(this, args);
      } finally {
        current[label] = (current[label] ?? 0) + performance.now() - t;
      }
    };
  };
  wrap(surface.shape, 'apply', 'skin');
  wrap(surface, 'updateHairShape', 'hair');
  wrap(hair, 'fitSkull', 'fibres');
  wrap(surface.faceRig, 'fitLids', 'lids');
  wrap(surface.lashes, 'setProfile', 'lashes');
  wrap(surface.brows, 'setProfile', 'brows');
  wrap(surface.jewelry, 'update', 'jewelry');
  const profile = (n: number) =>
    withFaceParameter(
      withFaceParameter(withFaceParameter(neutralFaceProfile(), 'templeWidth', n), 'faceWidth', n * 0.7),
      'headWidth',
      n * 0.6,
    );
  const hash = async (a: ArrayBufferView) => sha256(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  studio.simulationPlaying = false;
  studio.simulationFrame = 0;
  const before = await studio.captureProject();
  const frames: number[] = [];
  let previous = performance.now(),
    running = true;
  const tick = (now: number) => {
    frames.push(now - previous);
    previous = now;
    if (running) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const rendering = new URLSearchParams(location.search).has('render');
  if (rendering) {
    studio.host.style.width = '1920px';
    studio.host.style.height = '1080px';
    studio.resize();
    studio.renderer.setAnimationLoop((time: number) => studio.frame(time));
  }
  for (let i = 0; i < 25; i++) {
    await new Promise(requestAnimationFrame);
    current = {};
    const t = performance.now();
    studio.setFaceProfile(profile(Math.sin((i + 1) * 0.21)), true);
    samples.push({ i, ms: performance.now() - t, ...current });
    for (const [key, value] of Object.entries(current)) (phases[key] ??= []).push(value);
  }
  running = false;
  studio.commitFaceEdit();
  if (rendering) {
    studio.renderer.setAnimationLoop(null);
    studio.host.style.width = '960px';
    studio.host.style.height = '800px';
    studio.resize();
  }
  const quality: any[] = [];
  for (const n of [-0.8, 0, 0.8]) {
    studio.setFaceProfile(profile(n));
    await surface.scalpPending;
    await surface.hairVolumePending;
    for (let i = 0; i < 4; i++) {
      studio.screenshot();
      await new Promise(r => setTimeout(r, 20));
    }
    const image = studio.screenshot();
    win.__captures.push({ name: `pose-${n}.png`, data: image });
    const meshes = [surface.paintMesh, ...hair.cards, ...hair.fibreMeshes];
    quality.push({
      n,
      geometry: await Promise.all(
        meshes.map(async (m: any) =>
          Object.fromEntries(
            await Promise.all(
              ['position', 'normal', 'tangent']
                .filter(k => m.geometry.hasAttribute(k))
                .map(async k => [k, await hash(m.geometry.getAttribute(k).array)]),
            ),
          ),
        ),
      ),
    });
  }
  const after = await studio.captureProject(),
    sameFields =
      (await hash(before.checkpoint.scalar)) === (await hash(after.checkpoint.scalar)) &&
      (await hash(before.checkpoint.material)) === (await hash(after.checkpoint.material));
  const warm = samples
      .slice(1)
      .map(s => s.ms)
      .sort((a, b) => a - b),
    median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const result = {
    rendering,
    frameP95Ms: frames.slice(2).sort((a, b) => a - b)[Math.floor((frames.length - 2) * 0.95)],
    passed: samples[0].ms < 50 && warm[Math.floor(warm.length * 0.95)] < 33.4 && sameFields,
    coldMs: samples[0].ms,
    p95Ms: warm[Math.floor(warm.length * 0.95)],
    medianMs: median(warm),
    phases: Object.fromEntries(Object.entries(phases).map(([k, x]) => [k, { cold: x[0], median: median(x.slice(1)) }])),
    samples,
    frames,
    quality,
    sameFields,
  };
  win.__result = result;
  console.log(
    JSON.stringify({
      coldMs: result.coldMs,
      p95Ms: result.p95Ms,
      medianMs: result.medianMs,
      phases: result.phases,
      passed: result.passed,
    }),
  );
}
