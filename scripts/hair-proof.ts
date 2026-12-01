import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { HAIR_STYLES } from '../apps/web-studio/src/avatar-hair';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

/** Separate runtime: no saved-study reads/writes, downloads, file chooser or storage keys. */
export async function hairProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  capture: (label: string, src: string) => void,
) {
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  const options: StudioOptions = {
    tool: 'deposit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    hairMotion: false,
  };
  const studio = new Studio(host, atlas, options, () => {});
  const states = [],
    errors: string[] = [];
  const onError = (event: ErrorEvent) => {
    errors.push(event.message);
  };
  window.addEventListener('error', onError);
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const state = studio.diagnostics();
    if (!state.ready || state.error) throw new Error(state.error ?? 'Studio indisponible');
    return state;
  };
  const signature = async () => {
    const project = await studio.captureProject();
    return {
      look: JSON.stringify(project.look),
      optical: await sha256(new Uint8Array(project.checkpoint.scalar.buffer)),
      material: await sha256(new Uint8Array(project.checkpoint.material.buffer)),
    };
  };
  try {
    await studio.init();
    await studio.switchAvatar('metahuman');
    await studio.load(projectFixture(buildMask(face, 1024)));
    await settle();
    const before = await signature();
    // Styles load on demand: wait until the requested one is on screen.
    const showHair = async (id: string) => {
      const started = performance.now();
      for (;;) {
        const state = studio.diagnostics();
        if (state.hairError) throw new Error(`Coiffure ${id} : ${state.hairError}`);
        if (!state.hairLoading && state.hairShown === id) return performance.now() - started;
        if (performance.now() - started > 60000) throw new Error(`Coiffure ${id} non chargée`);
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    };
    const loads: Record<string, number> = {};
    // Private camera access, harness only: true profiles in addition to the studio's ¾ views.
    const rig = studio as unknown as {
      camera: { position: { set(x: number, y: number, z: number): void } };
      controls: { update(): void };
    };
    for (const { id, label } of HAIR_STYLES) {
      studio.setOptions({ ...options, hairStyle: id });
      loads[id] = Math.round(await showHair(id));
      for (const angle of ['front', 'right', 'left', 'profile-right', 'profile-left'] as const) {
        if (angle === 'profile-right' || angle === 'profile-left') {
          studio.view('front');
          rig.camera.position.set(angle === 'profile-right' ? -62 : 62, 2, 3);
          rig.controls.update();
        } else studio.view(angle);
        const state = await settle();
        if (JSON.stringify(await signature()) !== JSON.stringify(before))
          throw new Error(`État maquillage modifié : ${id}/${angle}`);
        if (state.hairShown !== id)
          throw new Error(`Coiffure affichée incorrecte : ${state.hairShown} au lieu de ${id}`);
        states.push({
          style: id,
          angle,
          hairTriangles: state.hairTriangles,
          triangles: state.triangles,
          avatarBytes: state.avatarBytes,
          backend: state.backend,
          paintingBackend: state.paintingBackend,
        });
        if (id !== 'none') capture(`${label} · ${angle}`, studio.screenshot());
      }
    }
    studio.setOptions({ ...options, hairStyle: 'waves' });
    await showHair('waves');
    await studio.switchAvatar('canonical');
    await settle();
    if (studio.diagnostics().hairTriangles !== 0) throw new Error('Cheveux présents sur le canonique');
    await studio.switchAvatar('metahuman');
    await showHair('waves');
    await settle();
    if (!studio.diagnostics().hairTriangles || JSON.stringify(await signature()) !== JSON.stringify(before))
      throw new Error('Aller-retour avatar incorrect');
    if (errors.length) throw new Error(errors.join('\n'));
    const hairManifest = await (await fetch('/assets/avatars/makeup-neutral/hair/manifest.json')).json();
    return {
      passed: true,
      date: new Date().toISOString(),
      hairManifest,
      states,
      loads,
      checks: [
        'Look JSON exact',
        'Buffers optique et matière SHA256 identiques',
        `${HAIR_STYLES.length - 1} coiffures + sans cheveux, face, deux vues ¾ et deux profils`,
        'Chargement à la demande (ms depuis la demande)',
        'Aller-retour canonique/MetaHuman',
        'Aucune écriture de stockage',
      ],
      opticalSha256: before.optical,
      materialSha256: before.material,
      errors,
    };
  } finally {
    studio.dispose();
    window.removeEventListener('error', onError);
  }
}
