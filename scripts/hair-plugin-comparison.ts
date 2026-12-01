/** Banc isolé : aucune préférence ni étude sauvegardée. Shader tiers figé par le script de préparation. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { sha256 } from '../packages/project-io/src/archive';
import { createHairMaterials, hairColorStyle } from '../output/hair-plugin-comparison/vendor/hair-shader.js';

const params = new URLSearchParams(location.search);
const pause = (ms = 16) => new Promise(r => setTimeout(r, ms));
const list = (key: string, fallback: string) => (params.get(key) ?? fallback).split(',');
const variants = ['studio-full', 'studio-cards', 'cg-cards'];
const names: Record<string, string> = {
  'studio-full': 'Makeup Lab · complet v11',
  'studio-cards': 'Makeup Lab · cartes seules v11',
  'cg-cards': 'Create Game Characters · cartes',
};
const views: Record<string, number[]> = {
  three: [-34, 13, 30],
  profile: [46, 9, 4],
  back: [28, 12, -34],
  close: [-16, 14, 15],
};
const host = document.querySelector<HTMLDivElement>('#stage')!;
const status = (s: string) => {
  document.querySelector('#status')!.textContent = s;
  console.log(s);
};
const options: StudioOptions = {
  tool: 'orbit',
  productId: 'blush-rose',
  radius: 0.03,
  pressure: 0.6,
  before: false,
  view: 'material',
  lighting: 'softbox',
  hairStyle: 'long-straight',
  hairMotion: false,
  faceMotion: false,
  hairShading: 'hair-shading-v11',
  hairTint: 'brown',
  hairDensity: 1.35,
  hairRoughness: 0.36,
  hairFibreMode: 'full',
};
const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, { ...options }, () => {});
// Accès de diagnostic seulement, aucun changement aux classes de production.
const s = studio as any;
const win = window as any;
win.__captures = [];
win.__progress = [];
const errors: string[] = [];
const originalError = console.error;
console.error = (...args) => {
  errors.push(args.map(String).join(' '));
  originalError(...args);
};
let variant = 'studio-full',
  releasePlugin = () => {};
const adapted = new Map<object, { atlas: THREE.Texture; tangent: THREE.Texture }>();
const readImage = (texture: THREE.Texture) => {
  const source = texture.image as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
};
function adapt(hair: any) {
  if (adapted.has(hair)) return adapted.get(hair)!;
  const attributes = readImage(hair.coverage),
    direction = readImage(hair.tangent);
  const data = new Uint8Array(attributes.data.length),
    tangentData = new Uint8Array(direction.data.length);
  // Epic : Attribute R=coverage, G=depth, B=seed; Tangent A=root→tip.
  // Tiers : R=coverage, G=root→tip, B=seed. Interpolation bilinéaire du canal A.
  const sampleRoot = (u: number, v: number) => {
    const x = Math.max(0, Math.min(direction.width - 1, u * direction.width - 0.5));
    const y = Math.max(0, Math.min(direction.height - 1, v * direction.height - 0.5));
    const a = Math.floor(x),
      b = Math.floor(y),
      dx = x - a,
      dy = y - b;
    const at = (i: number, j: number) =>
      direction.data[(Math.min(j, direction.height - 1) * direction.width + Math.min(i, direction.width - 1)) * 4 + 3]!;
    return Math.round(
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(at(a, b), at(a + 1, b), dx),
        THREE.MathUtils.lerp(at(a, b + 1), at(a + 1, b + 1), dx),
        dy,
      ),
    );
  };
  for (let y = 0; y < attributes.height; y++)
    for (let x = 0; x < attributes.width; x++) {
      const i = (y * attributes.width + x) * 4;
      data[i] = attributes.data[i]!;
      data[i + 1] = sampleRoot((x + 0.5) / attributes.width, (y + 0.5) / attributes.height);
      data[i + 2] = attributes.data[i + 2]!;
      data[i + 3] = 255;
    }
  for (let i = 0; i < tangentData.length; i += 4) {
    tangentData[i] = direction.data[i]!;
    tangentData[i + 1] = 255 - direction.data[i + 1]!;
    tangentData[i + 2] = 255;
    tangentData[i + 3] = 255;
  }
  const make = (bytes: Uint8Array, width: number, height: number) => {
    const tex = new THREE.DataTexture(bytes, width, height, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.flipY = false;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  const result = {
    atlas: make(data, attributes.width, attributes.height),
    tangent: make(tangentData, direction.width, direction.height),
  };
  adapted.set(hair, result);
  return result;
}
function installPlugin() {
  const hair = s.surface.visibleHair,
    maps = adapt(hair);
  const originals: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }[] = [],
    clones: THREE.Mesh[] = [],
    materials: THREE.Material[] = [];
  const preset = hairColorStyle(
    options.hairTint === 'blond' ? 'Blonde' : options.hairTint === 'black' ? 'Black' : 'Brown',
  );
  for (const mesh of hair.cards as THREE.Mesh[]) {
    originals.push({ mesh, material: mesh.material });
    const set = createHairMaterials(THREE, null, {
      ...preset,
      ...maps,
      renderer: s.renderer,
      anisotropyRotation: 0,
      mode: 'both',
      alphaToCoverage: true,
    });
    mesh.material = set.outer;
    materials.push(set.outer);
    for (const material of [set.inner, set.blend].filter(Boolean)) {
      const clone = mesh.clone(false);
      clone.material = material;
      clone.layers.set(0);
      clone.name += '__comparison_fringe';
      clone.castShadow = false;
      mesh.parent!.add(clone);
      clones.push(clone);
      materials.push(material);
    }
  }
  releasePlugin = () => {
    for (const { mesh, material } of originals) mesh.material = material;
    for (const clone of clones) clone.removeFromParent();
    for (const material of materials) material.dispose();
    releasePlugin = () => {};
  };
}
async function fence() {
  const backend = s.renderer.backend;
  if (backend.device) await backend.device.queue.onSubmittedWorkDone();
  else {
    const gl = backend.gl;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
}
function render() {
  s.renderHairShadow();
  if (variant === 'cg-cards') s.lighting.setHairTemporal(false, '', 0, s.camera);
  s.lighting.render();
}
async function settle() {
  for (let i = 0; studio.diagnostics().hairLoading && i < 400; i++) await pause(50);
  await s.surface.scalpPending;
  await s.surface.hairVolumePending;
  await s.surface.visibleHair?.denseJob;
  if (studio.diagnostics().error || studio.diagnostics().hairError) throw Error(JSON.stringify(studio.diagnostics()));
  if (s.surface.visibleHair?.style !== options.hairStyle)
    throw Error(`Coupe attendue ${options.hairStyle}, chargée ${s.surface.visibleHair?.style}`);
  for (let i = 0; i < 5; i++) {
    render();
    await fence();
    await pause();
  }
}
async function select(next: string) {
  releasePlugin();
  variant = next;
  studio.setOptions({ ...options, hairFibres: next === 'studio-full' ? 1 : 0 });
  await settle();
  if (next === 'cg-cards') {
    installPlugin();
    await settle();
  }
}
const signature = async () => {
  const project = await studio.captureProject();
  return {
    look: JSON.stringify(project.look),
    scalar: await sha256(new Uint8Array(project.checkpoint.scalar.buffer)),
    material: await sha256(new Uint8Array(project.checkpoint.material.buffer)),
  };
};
const capture = async (name: string) => {
  render();
  await fence();
  const data = s.renderer.domElement.toDataURL('image/png');
  win.__captures.push({ name, data });
  return data;
};
const toImage = async (src: string): Promise<HTMLImageElement> => {
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = reject;
    image.src = src;
  });
  return image;
};
async function sheet(name: string, images: string[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1440;
  canvas.height = 440;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f6f6f4';
  ctx.fillRect(0, 0, 1440, 440);
  ctx.font = '17px system-ui';
  for (let i = 0; i < images.length; i++) {
    ctx.drawImage(await toImage(images[i]!), i * 480, 40, 480, 400);
    ctx.fillStyle = '#292b26';
    ctx.fillText(names[variants[i]!]!, i * 480 + 12, 25);
  }
  win.__captures.push({ name, data: canvas.toDataURL('image/png') });
}
try {
  status('Initialisation du banc isolé');
  await studio.init();
  await studio.switchAvatar('metahuman');
  if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
  s.renderer.setAnimationLoop(null);
  s.renderer.setPixelRatio(1);
  s.resize();
  s.renderer.backend.device?.addEventListener('uncapturederror', (e: any) => errors.push(e.error.message));
  const before = await signature(),
    captures: any[] = [];
  for (const style of list('styles', 'long-straight'))
    for (const view of list('views', 'three'))
      for (const light of list('lights', 'softbox'))
        for (const tint of list('tints', 'brown,blond')) {
          Object.assign(options, { hairStyle: style, lighting: light, hairTint: tint });
          const target = view === 'close' ? [-4, 12, 4] : [0, 9, 2];
          s.controls.target.set(...target);
          s.camera.position.set(...views[view]!);
          s.controls.update();
          const images = [];
          for (const next of variants) {
            status(`${style} · ${view} · ${light} · ${tint} · ${next}`);
            await select(next);
            images.push(await capture(`${style}-${view}-${light}-${tint}-${next}.png`));
            captures.push({
              style,
              view,
              light,
              tint,
              variant: next,
              fibres: s.surface.visibleHair.fibreCount,
              triangles: s.surface.visibleHair.triangles,
            });
            if (errors.length) throw Error(errors.join('\n'));
          }
          await sheet(`compare-${style}-${view}-${light}-${tint}.png`, images);
        }
  const timing: any[] = [];
  if (params.has('timing')) {
    releasePlugin();
    host.style.width = '1920px';
    host.style.height = '1080px';
    s.resize();
    Object.assign(options, { hairStyle: 'long-straight', lighting: 'softbox', hairTint: 'brown' });
    s.controls.target.set(0, 9, 2);
    s.camera.position.set(-34, 13, 30);
    s.controls.update();
    for (let block = 0; block < 4; block++)
      for (const next of block % 2 ? [...variants].reverse() : variants) {
        status(`Mesure animée 1080p · bloc ${block + 1}/4 · ${next}`);
        await select(next);
        const times = [];
        s.renderer.info.autoReset = false;
        let draws = 0;
        for (let i = 0; i < 48; i++) {
          s.surface.animateHair(2 + i / 60);
          s.renderer.info.reset();
          const start = performance.now();
          render();
          await fence();
          if (i >= 8) {
            times.push(performance.now() - start);
            draws = s.renderer.info.render.drawCalls;
          }
          await pause(0);
        }
        s.renderer.info.autoReset = true;
        times.sort((a, b) => a - b);
        timing.push({
          variant: next,
          block,
          medianMs: (times[19]! + times[20]!) / 2,
          p95Ms: times[37],
          draws,
          frames: 40,
        });
      }
  }
  releasePlugin();
  variant = 'studio-full';
  studio.setOptions({ ...options, hairFibres: 1 });
  await settle();
  const after = await signature();
  if (JSON.stringify(before) !== JSON.stringify(after)) throw Error('Les champs du projet ont changé.');
  if (errors.length) throw Error(errors.join('\n'));
  win.__result = {
    passed: true,
    diagnostics: studio.diagnostics(),
    viewport: [960, 800],
    timingViewport: [1920, 1080],
    captures,
    timing,
    fieldsUnchanged: true,
    errors,
  };
  status('Comparaison terminée');
} catch (error) {
  win.__result = { passed: false, error: String(error), errors };
  status(`Échec : ${String(error)}`);
} finally {
  releasePlugin();
  studio.dispose();
  for (const maps of adapted.values()) {
    maps.atlas.dispose();
    maps.tangent.dispose();
  }
  console.error = originalError;
  win.__done = true;
}
