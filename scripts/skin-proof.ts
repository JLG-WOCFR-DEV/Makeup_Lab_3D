import * as THREE from 'three/webgpu';
import { normalMap, texture, uniform, vec3, vec4 } from 'three/tsl';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { AvatarSurface, loadAvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { parseCanonicalOBJ, buildMask } from '../packages/face-canonical/src/model';
import { projectFixture } from './project-fixture';
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const check = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};

async function shaderControl(face: ReturnType<typeof parseCanonicalOBJ>) {
  const forceWebGL = new URLSearchParams(location.search).get('backend') === 'webgl';
  const renderer = new THREE.WebGPURenderer({ forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.NoToneMapping;
  const geometry = new THREE.PlaneGeometry(2, 2);
  geometry.computeTangents();
  const normal = new THREE.DataTexture(new Uint8Array([128, 191, 238, 255]), 1, 1),
    srmf = new THREE.DataTexture(new Uint8Array([191, 128, 0, 255]), 1, 1);
  normal.needsUpdate = srmf.needsUpdate = true;
  const material = new THREE.MeshPhysicalNodeMaterial({ normalMap: normal, roughnessMap: srmf });
  const mesh = new THREE.Mesh(geometry, material),
    surface = new AvatarSurface('metahuman', mesh, mesh, face, 0, [normal, srmf]);
  const debug = new THREE.MeshBasicNodeMaterial(),
    scene = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
  const target = new THREE.RenderTarget(8, 8, { depthBuffer: false });
  target.texture.colorSpace = THREE.LinearSRGBColorSpace;
  camera.position.z = 2;
  scene.add(mesh);
  mesh.material = debug as unknown as THREE.MeshPhysicalNodeMaterial;
  const read = async (node: THREE.Node<'vec4'>) => {
    debug.fragmentNode = node;
    debug.needsUpdate = true;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const pixels = await renderer.readRenderTargetPixelsAsync(target, 4, 4, 1, 1);
    return Array.from(pixels as Uint8Array).slice(0, 3);
  };
  try {
    // The control uses the actual configured normalScale and native specular node.
    const scaled = normalMap(texture(normal), uniform(material.normalScale)) as unknown as THREE.Node<'vec3'>;
    const actualNormal = await read(vec4(scaled.mul(0.5).add(0.5), 1));
    const expectedVector = new THREE.Vector3(128 / 127.5 - 1, -(191 / 127.5 - 1), 238 / 127.5 - 1).normalize();
    const expectedNormal = expectedVector.toArray().map(n => Math.round((n * 0.5 + 0.5) * 255));
    check(
      actualNormal.every((v, i) => Math.abs(v - expectedNormal[i]!) <= 2),
      'Polarité normale du shader incorrecte.',
    );
    const actualSpecular = await read(vec4(vec3(material.specularColorNode as THREE.Node<'vec3'>).mul(0.04), 1));
    const expectedSpecular = Math.round(0.08 * 191);
    check(
      actualSpecular.every(v => Math.abs(v - expectedSpecular) <= 1),
      'Lecture du canal spéculaire incorrecte.',
    );
    return {
      actualNormal,
      expectedNormal,
      actualSpecular,
      expectedSpecular,
      normalScale: material.normalScale.toArray(),
    };
  } finally {
    mesh.material = material;
    surface.dispose();
    debug.dispose();
    target.dispose();
    renderer.dispose();
  }
}

export async function skinProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  capture: (label: string, data: string) => void,
) {
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  const controls = await shaderControl(face);
  const native = await loadAvatarSurface('metahuman', face),
    material = native.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
  const nativeSettings = {
    normalScale: material.normalScale.toArray(),
    colorSpace: material.normalMap?.colorSpace,
    flipY: material.normalMap?.flipY,
    textureChannel: material.normalMap?.channel,
    hasTangents: !!native.paintMesh.geometry.getAttribute('tangent'),
    available: native.skinDetailsAvailable,
  };
  check(
    nativeSettings.available &&
      nativeSettings.hasTangents &&
      nativeSettings.colorSpace === THREE.NoColorSpace &&
      nativeSettings.flipY === false &&
      nativeSettings.textureChannel === 0,
    'Texture native mal configurée.',
  );
  native.dispose();
  const options: StudioOptions = {
    tool: 'deposit',
    productId: 'blush-rose',
    radius: 0.045,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    skinDetails: true,
  };
  const studio = new Studio(host, atlas, options, () => {});
  const settle = async () => {
    for (let i = 0; i < 4; i++) await frame();
    const deadline = performance.now() + 15000;
    while (studio.diagnostics().gpuInspectionPending && performance.now() < deadline) await frame();
    const state = studio.diagnostics();
    check(state.ready && !state.error && !state.gpuInspectionPending, state.error ?? 'Rendu non stabilisé.');
    return state;
  };
  const image = async () => {
    const img = new Image();
    img.src = studio.screenshot();
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(img, 0, 0);
    return { source: img.src, pixels: context.getImageData(0, 0, img.width, img.height).data };
  };
  try {
    await studio.init();
    check(studio.diagnostics().ready, studio.diagnostics().error ?? 'Initialisation impossible.');
    await studio.load(projectFixture(buildMask(face, 1024)));
    await settle();
    const baseline = await studio.captureProject(),
      comparisons = [];
    for (const lighting of ['softbox', 'raking', 'neutral'] as const) {
      studio.view('lips');
      studio.setOptions({ ...options, lighting, skinDetails: false });
      await settle();
      const plain = await image();
      studio.setOptions({ ...options, lighting, skinDetails: true });
      await settle();
      const detailed = await image();
      let delta = 0,
        changed = 0;
      for (let i = 0; i < plain.pixels.length; i++)
        if (i % 4 !== 3) {
          const d = Math.abs(plain.pixels[i]! - detailed.pixels[i]!);
          delta += d;
          if (d > 1) changed++;
        }
      const meanDelta = delta / (plain.pixels.length * 0.75);
      check(meanDelta > 0.1 && changed > 100, 'Le relief ne change pas le rendu.');
      if (lighting === 'softbox' || lighting === 'raking') {
        capture(lighting + ' — sans détails', plain.source);
        capture(lighting + ' — détails natifs', detailed.source);
      }
      comparisons.push({ lighting, meanDelta, changedRGBChannels: changed });
    }
    const after = await studio.captureProject();
    check(JSON.stringify(after.look) === JSON.stringify(baseline.look), 'Le rendu a modifié le look.');
    for (const field of ['scalar', 'material'] as const)
      for (let i = 0; i < after.checkpoint[field].length; i++)
        check(after.checkpoint[field][i] === baseline.checkpoint[field][i], 'Le rendu a modifié un champ.');
    const state = await settle();
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      controls,
      nativeSettings,
      comparisons,
      state,
      unchangedLookAndFields: true,
      limitations:
        'Normale neutre et F0 paramétrique ; pas de SSS, cornée, fuzz, ni identité avec le shader Unreal. Les captures ne prouvent pas un photoréalisme final.',
    };
  } finally {
    studio.dispose();
  }
}
