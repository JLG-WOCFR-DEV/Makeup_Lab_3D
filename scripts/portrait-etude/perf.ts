import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../../apps/web-studio/src/studio';
import type { AvatarSurface } from '../../apps/web-studio/src/avatar-surface';

/** Banc 1080p : alterne les configurations pour limiter le biais de charge. Aucune écriture IndexedDB. */
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const sample = (ms: number, step?: () => void) => new Promise<number[]>(resolve => {
  const times: number[] = []; let last = 0; const end = performance.now() + ms;
  const tick = (now: number) => { if (last) times.push(now - last); last = now; step?.(); if (now < end) requestAnimationFrame(tick); else resolve(times); };
  requestAnimationFrame(tick);
});
const stats = (times: number[]) => { const s = [...times].sort((a, b) => a - b); return { frames: s.length, meanMs: +(s.reduce((n, v) => n + v, 0) / s.length).toFixed(1), medianMs: +s[s.length >> 1]!.toFixed(1), p95Ms: +s[Math.floor(s.length * .95)]!.toFixed(1), longOver33: s.filter(t => t > 33.4).length }; };
const CONFIGS = [
  { key: 'reference', face: 'vivian', hair: 'long-side-waves', tint: 'beige-blond' },
  { key: 'sydney', face: 'etude-sydney', hair: 'etude-sydney-waves', tint: 'etude-ombre' },
  { key: 'scarlett', face: 'etude-scarlett', hair: 'etude-scarlett-curls', tint: 'etude-roux' },
];

export async function perf() {
  const params = new URLSearchParams(location.search), sink = params.get('sink') ?? '5225', rounds = Number(params.get('rounds') ?? 3);
  const options: StudioOptions = { tool: 'orbit', productId: 'blush-rose', radius: .03, pressure: .6, before: false, view: 'material', lighting: 'softbox', hairStyle: CONFIGS[0]!.hair, hairTint: CONFIGS[0]!.tint, hairMotion: false, hairFibres: 1, hairFibreMode: 'full', brows: 'natural', browTint: 'chestnut', eyeColor: 'grey', metahumanFace: CONFIGS[0]!.face } as unknown as StudioOptions;
  const studio = new Studio(document.querySelector<HTMLDivElement>('#stage')!, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
  const runtime = studio as unknown as { renderer: THREE.WebGPURenderer; camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update(): void }; dirty: boolean; surface: AvatarSurface & { scalpPending?: Promise<unknown> } };
  await studio.init();
  const rows: Record<string, unknown>[] = [];
  if (params.has('ab')) {
    // Même page, même coupe : on alterne ombre complète et ombre allégée pour annuler la charge du Mac.
    const out: Record<string, unknown>[] = [];
    for (const config of CONFIGS) {
      await studio.switchAvatar('metahuman', config.face as StudioOptions['metahumanFace']);
      const next = { ...options, metahumanFace: config.face, hairStyle: config.hair, hairTint: config.tint, hairMotion: true } as StudioOptions;
      studio.setOptions(next);
      for (let i = 0; i < 600; i++) { const s = studio.diagnostics(); if (!s.hairLoading && !s.browLoading && s.hairShown === config.hair) break; await wait(50); }
      await runtime.surface.scalpPending; await wait(2500);
      const hair = runtime.surface.visibleHair as unknown as object, passes: Record<string, number[]> = { complete: [], allegee: [] };
      for (let i = 0; i < Number(params.get('pairs') ?? 6); i++) for (const [name, stride] of [['complete', 1], ['allegee', config.key === 'reference' ? 1 : 5]] as const) {
        if (params.has('fibres')) studio.setOptions({ ...next, hairFibres: name === 'complete' ? 1 : Number(params.get('fibres')) } as StudioOptions);
        else Object.defineProperty(hair, 'shadowStride', { value: stride, configurable: true });
        await wait(params.has('fibres') ? 1200 : 500);
        const result = stats(await sample(2500)); if (i) passes[name]!.push(result.meanMs);
      }
      out.push({ ...config, ...passes }); document.querySelector('#status')!.textContent = config.key;
      await fetch(`http://127.0.0.1:${sink}/save?name=perf-ab.json`, { method: 'POST', body: JSON.stringify(out) });
    }
    (window as unknown as { __done?: string }).__done = 'etude';
    return { ab: out.length };
  }
  for (let round = 0; round < rounds; round++) for (const config of CONFIGS) {
    const started = performance.now();
    await studio.switchAvatar('metahuman', config.face as StudioOptions['metahumanFace']);
    const next = { ...options, metahumanFace: config.face, hairStyle: config.hair, hairTint: config.tint } as StudioOptions;
    studio.setOptions(next);
    for (let i = 0; i < 600; i++) { const s = studio.diagnostics(); if (s.error || s.hairError) throw new Error(s.error ?? s.hairError ?? 'Erreur'); if (!s.hairLoading && !s.browLoading && s.hairShown === config.hair) break; await wait(50); }
    await runtime.surface.scalpPending;
    const loadMs = Math.round(performance.now() - started);
    await wait(2500);
    const still = stats(await sample(4000));
    const start = runtime.camera.position.clone(), target = runtime.controls.target.clone(), radius = start.distanceTo(target); let angle = 0;
    const orbit = stats(await sample(4000, () => { angle += .012; runtime.camera.position.set(target.x + Math.sin(angle) * radius, start.y, target.z + Math.cos(angle) * radius); runtime.controls.update(); runtime.dirty = true; }));
    runtime.camera.position.copy(start); runtime.controls.update();
    studio.setOptions({ ...next, hairMotion: true } as StudioOptions);
    await wait(800);
    const animated = stats(await sample(4000));
    // Pistes mesurées une à une, cheveux animés : ombre des cheveux coupée, puis fibres coupées.
    const shadow = (studio as unknown as { hairShadow: { render: (...args: unknown[]) => void } }).hairShadow, render = shadow.render;
    shadow.render = () => {}; await wait(600);
    const noShadow = stats(await sample(3000));
    shadow.render = render; await wait(400);
    studio.setOptions({ ...next, hairMotion: true, hairFibres: 0 } as StudioOptions); await wait(800);
    const noFibres = stats(await sample(3000));
    studio.setOptions(next); await wait(300);
    const row = { round, ...config, loadMs, triangles: runtime.renderer.info.render.triangles, still, orbit, animated, noShadow, noFibres };
    rows.push(row); document.querySelector('#status')!.textContent = `${rows.length}/${rounds * CONFIGS.length}`;
    await fetch(`http://127.0.0.1:${sink}/save?name=perf.json`, { method: 'POST', body: JSON.stringify({ size: [innerWidth, innerHeight], stage: [document.querySelector('#stage')!.clientWidth, document.querySelector('#stage')!.clientHeight], rows }) });
  }
  (window as unknown as { __done?: string }).__done = 'etude';
  return { rows: rows.length };
}
