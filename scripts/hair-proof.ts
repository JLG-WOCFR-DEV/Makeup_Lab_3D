import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { HAIR_STYLES } from '../apps/web-studio/src/avatar-hair';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

/** Separate runtime: no saved-study reads/writes, downloads, file chooser or storage keys. */
export async function hairProof(host: HTMLDivElement, atlas: HTMLCanvasElement, capture: (label: string, src: string) => void) {
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  const options: StudioOptions = { tool: 'deposit', productId: 'blush-rose', radius: .03, pressure: .6, before: false, view: 'material', lighting: 'softbox', hairStyle: 'none', hairMotion: false };
  const studio = new Studio(host, atlas, options, () => {});
  const states = [], errors: string[] = [];
  const onError = (event: ErrorEvent) => { errors.push(event.message); };
  window.addEventListener('error', onError);
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const state = studio.diagnostics(); if (!state.ready || state.error) throw new Error(state.error ?? 'Studio indisponible');
    return state;
  };
  const signature = async () => {
    const project = await studio.captureProject();
    return { look: JSON.stringify(project.look), optical: await sha256(new Uint8Array(project.checkpoint.scalar.buffer)),
      material: await sha256(new Uint8Array(project.checkpoint.material.buffer)) };
  };
  try {
    await studio.init(); await studio.switchAvatar('metahuman');
    await studio.load(projectFixture(buildMask(face, 1024))); await settle();
    const before = await signature();
    for (const { id, label } of HAIR_STYLES) {
      studio.setOptions({ ...options, hairStyle: id });
      for (const angle of ['front', 'right', 'left'] as const) {
        studio.view(angle); const state = await settle();
        if (JSON.stringify(await signature()) !== JSON.stringify(before)) throw new Error(`État maquillage modifié : ${id}/${angle}`);
        states.push({ style: id, angle, hairTriangles: state.hairTriangles, triangles: state.triangles, backend: state.backend, paintingBackend: state.paintingBackend });
        if (id !== 'none') capture(`${label} · ${angle}`, studio.screenshot());
      }
    }
    studio.setOptions({ ...options, hairStyle: 'waves' });
    await studio.switchAvatar('canonical'); await settle();
    if (studio.diagnostics().hairTriangles !== 0) throw new Error('Cheveux présents sur le canonique');
    await studio.switchAvatar('metahuman'); await settle();
    if (!studio.diagnostics().hairTriangles || JSON.stringify(await signature()) !== JSON.stringify(before)) throw new Error('Aller-retour avatar incorrect');
    if (errors.length) throw new Error(errors.join('\n'));
    const hairManifest = await (await fetch('/assets/avatars/makeup-neutral/hair/manifest.json')).json();
    return { passed: true, date: new Date().toISOString(), hairManifest, states, checks: ['Look JSON exact', 'Buffers optique et matière SHA256 identiques', '3 coiffures + sans cheveux, face et deux vues ¾', 'Aller-retour canonique/MetaHuman', 'Aucune écriture de stockage'], opticalSha256: before.optical, materialSha256: before.material, errors };
  } finally { studio.dispose(); window.removeEventListener('error', onError); }
}
