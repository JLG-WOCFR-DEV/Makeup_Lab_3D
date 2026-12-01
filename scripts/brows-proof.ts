import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { BROW_STYLES, type BrowStyleId } from '../apps/web-studio/src/brows';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { historyFixture } from './history-proof';
const sameBits = (a: Float32Array, b: Float32Array) => {
  if (a.length !== b.length) return false;
  const av = new Uint32Array(a.buffer, a.byteOffset, a.length),
    bv = new Uint32Array(b.buffer, b.byteOffset, b.length);
  for (let i = 0; i < av.length; i++) if (av[i] !== bv[i]) return false;
  return true;
};

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function run(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: HTMLElement,
  capture: (label: string, data: string) => void,
) {
  const options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'none',
    browTint: 'brown',
  };
  const studio = new Studio(host, atlas, options, () => {});
  const runtime = studio as unknown as {
    surface: AvatarSurface;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  const failures: string[] = [],
    rows: unknown[] = [];
  const sink = new URLSearchParams(location.search).get('sink'),
    tag = new URLSearchParams(location.search).get('backend') === 'webgl' ? 'webgl' : 'gpu';
  let captures = 0;
  const post = async (name: string, body: Blob | string) => {
    if (sink && /^\d{4,5}$/.test(sink)) {
      const response = await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${name}`, { method: 'POST', body });
      if (!response.ok) throw new Error('Capture non enregistrée');
    }
  };
  const check = (ok: boolean, detail: string) => {
    if (!ok) failures.push(detail);
  };
  const settled = async () => {
    await wait(150);
    studio.screenshot();
    await wait(200);
    studio.screenshot();
    await wait(100);
    check(!studio.diagnostics().error, studio.diagnostics().error ?? '');
  };
  const set = async (style: BrowStyleId) => {
    options.brows = style;
    studio.setOptions({ ...options });
    await runtime.surface.setBrows(style);
    await settled();
    check(
      runtime.surface.browStyle === style && !runtime.surface.browError,
      `${style}: ${runtime.surface.browError ?? runtime.surface.browStyle}`,
    );
  };
  const shot = async (label: string) => {
    status.textContent = label;
    await settled();
    const data = studio.screenshot();
    capture(label, data);
    await post(`shot-${captures++}.png`, await (await fetch(data)).blob());
  };
  const meshes = () => {
    const result: THREE.Mesh[] = [];
    runtime.surface.root.traverse(object => {
      if ((object as THREE.Mesh).isMesh && object.parent?.name.startsWith('brows_')) result.push(object as THREE.Mesh);
    });
    return result;
  };
  const attributes = () =>
    meshes().flatMap(mesh =>
      ['position', 'normal', 'tangent', 'uv'].map(key => new Float32Array(mesh.geometry.getAttribute(key).array)),
    );
  try {
    status.textContent = 'Initialisation du Studio…';
    await studio.init();
    if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
    status.textContent = 'Chargement de deux gestes synthétiques…';
    await studio.load(historyFixture(2));
    const before = await studio.captureProject(),
      look = JSON.stringify(studio.exportLook());
    studio.view('front');
    runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.6).add(runtime.controls.target);
    runtime.camera.position.y += 2;
    runtime.controls.target.y += 2;
    runtime.controls.update();
    await shot('Sans sourcils 3D');
    for (const style of BROW_STYLES.filter(style => style.id !== 'none')) {
      await set(style.id);
      rows.push({ style: style.id, triangles: runtime.surface.browTriangles, error: runtime.surface.browError });
      await shot(style.label);
    }
    await set('natural');
    const rest = attributes();
    const profile = neutralFaceProfile();
    profile.parameters.eyeSpacing = 0.8;
    profile.parameters.eyeSize = 0.4;
    studio.setFaceProfile(profile);
    await settled();
    const changed = attributes();
    check(
      changed.some((v, i) => !sameBits(v, rest[i]!)),
      'Sourcils immobiles pendant morphologie',
    );
    await shot('Morphologie modifiée');
    await set('fine');
    await set('natural');
    const reloaded = attributes();
    check(
      reloaded.every((v, i) => sameBits(v, changed[i]!)),
      'Rechargement sur visage déformé incohérent',
    );
    studio.setFaceProfile(neutralFaceProfile());
    const restored = attributes();
    check(
      restored.every((v, i) => sameBits(v, rest[i]!)),
      'Neutre non restauré bit pour bit',
    );
    options.browTint = 'blond';
    studio.setOptions({ ...options });
    await shot('Sourcils blonds');
    options.browTint = 'black';
    studio.setOptions({ ...options });
    await shot('Sourcils noirs');
    const browImage = studio.screenshot();
    studio.setOptions({ ...options, hairTint: 'blond', hairDensity: 2, hairRoughness: 0.8 });
    await settled();
    check(browImage === studio.screenshot(), 'Teinte ou densité des cheveux modifie les sourcils indépendants');
    studio.setOptions({ ...options });
    await set('none');
    await set('natural');
    const race = runtime.surface.setBrows('thin');
    runtime.surface.setBrows('full');
    runtime.surface.setBrows('arch');
    await race;
    check(runtime.surface.browStyle === 'arch', 'Dernière demande non respectée');
    for (const face of ['vivian', 'aoi', 'lani', 'zuri'] as const) {
      status.textContent = `Visage ${face}`;
      await studio.switchAvatar('metahuman', face);
      check(runtime.surface.browStyle === options.brows && !runtime.surface.browError, `Chargement ${face}`);
      rows.push({ face, style: runtime.surface.browStyle, triangles: runtime.surface.browTriangles });
    }
    const after = await studio.captureProject();
    check(look === JSON.stringify(studio.exportLook()), 'Look modifié');
    check(
      sameBits(before.checkpoint.scalar, after.checkpoint.scalar) &&
        sameBits(before.checkpoint.material, after.checkpoint.material) &&
        sameBits(before.checkpoint.brush!.values, after.checkpoint.brush!.values),
      'Champs modifiés',
    );
    const report = {
      passed: failures.length === 0,
      checkedAt: new Date().toISOString(),
      model: 'epic-brow-cards-v1',
      backend: studio.diagnostics().backend,
      rows,
      unchangedLook: look === JSON.stringify(studio.exportLook()),
      unchangedFields:
        sameBits(before.checkpoint.scalar, after.checkpoint.scalar) &&
        sameBits(before.checkpoint.material, after.checkpoint.material),
      failures,
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}
