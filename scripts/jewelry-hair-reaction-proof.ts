import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { jewelrySettings, type JewelryStyle } from '../apps/web-studio/src/jewelry';
import {
  JewelryCollision,
  JEWELRY_CONTACT,
  JEWELRY_CONTACT_V2,
  type ContactProbe,
  type PendantFit,
} from '../apps/web-studio/src/jewelry-collision';
import { JEWELRY_PHYSICS } from '../apps/web-studio/src/jewelry-physics';
import { HAIR_JEWELRY_CONTACT } from '../apps/web-studio/src/hair-jewelry-contact';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { historyFixture } from './history-proof';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
const params = new URLSearchParams(location.search),
  sink = params.get('sink');
const tag = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'gpu-cpu' : 'gpu';
const host = document.querySelector<HTMLDivElement>('#stage')!,
  status = document.querySelector<HTMLElement>('#status')!;
const base = jewelrySettings({
  ...jewelrySettings(),
  slots: { leftLobe1: 'atelier-pearl-chain', rightLobe1: 'atelier-blossom' },
  individual: { leftLobe1: { metal: 'gold', size: 1.2 }, rightLobe1: { metal: 'rose', size: 1.1 } },
});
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
  jewelry: base,
};
const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
const runtime = studio as unknown as {
  surface: AvatarSurface;
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3; update(): void };
};
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const apply = () => studio.setOptions({ ...options });
const play = (enabled: boolean) => {
  options.jewelryMotion = enabled;
  apply();
};
function focus(side: 'left' | 'right') {
  const target = runtime.surface
    .jewelry!.anchors.get(side === 'left' ? 'leftLobe1' : 'rightLobe1')!
    .sample()
    .position.clone();
  target.y -= 0.014;
  runtime.controls.target.copy(runtime.surface.root.localToWorld(target.clone()));
  runtime.camera.position.copy(
    runtime.surface.root.localToWorld(target.add(new THREE.Vector3(side === 'left' ? 0.075 : -0.075, 0, 0.1))),
  );
  runtime.controls.update();
}
const settle = async () => {
  await wait(150);
  studio.screenshot();
  await wait(200);
  studio.screenshot();
};
const pieces = () => runtime.surface.jewelry!.root.children as THREE.Mesh[];
const fixed = () => JSON.stringify(pieces().map(mesh => mesh.matrixWorld.toArray()));
const bodies = () => pieces().flatMap(mesh => mesh.children as THREE.Mesh[]);
// Remplacer un style réinsère son mesh ; l'ordre des enfants n'identifie pas un lobe.
const bodyAt = (slot: 'leftLobe1' | 'rightLobe1') =>
  pieces().find(mesh => mesh.name === `jewelry_${slot}`)!.children[0] as THREE.Mesh;
const poses = () => JSON.stringify(bodies().map(mesh => mesh.quaternion.toArray()));
const pinnedRoots = () =>
  runtime.surface.hair?.cards.map(mesh => {
    const p = mesh.geometry.getAttribute('position'),
      morphs = mesh.geometry.morphAttributes.position ?? [],
      values: number[] = [];
    for (let i = 0; i < p.count; i++)
      if (morphs.every(m => m.getX(i) === 0 && m.getY(i) === 0 && m.getZ(i) === 0))
        values.push(p.getX(i), p.getY(i), p.getZ(i));
    return new Float32Array(values);
  }) ?? [];
const post = async (name: string, body: Blob | string) => {
  if (sink && /^\d{4,5}$/.test(sink))
    await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${name}`, { method: 'POST', body });
};
const shot = async (name: string) => {
  const data = studio.screenshot();
  await post(name + '.png', await (await fetch(data)).blob());
  return data;
};
const failures: string[] = [],
  rows: unknown[] = [];
const check = (value: boolean, message: string) => {
  if (!value) failures.push(message);
};
function contacts(label: string) {
  const jewelry = runtime.surface.jewelry!;
  const state = jewelry as unknown as {
    collision: JewelryCollision;
    pieces: Map<
      string,
      { mesh: THREE.Mesh; pendant?: THREE.Mesh; probes?: ContactProbe[]; fit?: PendantFit; sway?: unknown }
    >;
  };
  let pivotError = 0,
    visible = 0,
    skinDepth = 0,
    hairDepth = 0;
  const contacts: unknown[] = [];
  for (const [slot, piece] of state.pieces)
    if (piece.pendant) {
      const carrier = piece.mesh,
        body = piece.pendant,
        fit = piece.fit!;
      const matrix = runtime.surface.root.matrixWorld.clone().invert().multiply(carrier.matrixWorld);
      pivotError = Math.max(
        pivotError,
        carrier.position.distanceTo(jewelry.anchors.get(slot as 'leftLobe1' | 'rightLobe1')!.sample().position),
        body.position.clone().applyMatrix4(carrier.matrixWorld).distanceTo(body.getWorldPosition(new THREE.Vector3())),
      );
      const contact = state.collision.measure(
        piece.probes!,
        matrix,
        body.position,
        matrix.getMaxScaleOnAxis(),
        body.quaternion,
      );
      skinDepth = Math.max(skinDepth, contact.skin);
      hairDepth = Math.max(hairDepth, contact.hairSurface);
      check(body.visible, `${label}/${slot}: corps masqué`);
      check(contact.skin < 1e-7, `${label}/${slot}: contact peau ${contact.skin}`);
      let previous;
      if (params.has('roots')) {
        const old = state.collision.fit(
          runtime.surface.root,
          carrier,
          body,
          piece.probes!,
          !!piece.sway,
          JEWELRY_CONTACT_V2,
        );
        previous = state.collision.measure(
          piece.probes!,
          matrix,
          body.position,
          matrix.getMaxScaleOnAxis(),
          old.rotation,
        );
        check(contact.root <= previous.root + 0.0000051, `${label}/${slot}: racines aggravées`);
        if (previous.root > 0.0005)
          check(contact.root < previous.root * 0.5, `${label}/${slot}: réduction des racines insuffisante`);
      }
      contacts.push({
        slot,
        ...contact,
        gain: fit.gain,
        swing: fit.swing,
        tiltDegrees: fit.tiltDegrees,
        rotation: body.quaternion.toArray(),
        previous,
      });
      if (body.visible) visible++;
    }
  check(pivotError < 1e-12, `${label}: attache déplacée`);
  const reaction = runtime.surface.hair?.jewelryContactStats;
  if (reaction?.energyBefore) {
    check(reaction.energyAfter < reaction.energyBefore, `${label}: réaction sans réduction du contact`);
    check(reaction.after <= reaction.before + 1e-7, `${label}: contact aggravé`);
  }
  check(!reaction || reaction.maximumDisplacement <= 0.0027001, `${label}: déviation excessive`);
  return { pivotError, visible, skinDepth, hairDepth, contacts, ...jewelry.contactStats, reaction };
}
function sameBits(a: Float32Array, b: Float32Array) {
  const aa = new Uint32Array(a.buffer, a.byteOffset, a.length),
    bb = new Uint32Array(b.buffer, b.byteOffset, b.length);
  return aa.length === bb.length && aa.every((v, i) => v === bb[i]);
}
async function qualify() {
  try {
    status.textContent = 'Chargement des gestes synthétiques…';
    await studio.load(historyFixture(2));
    const before = await studio.captureProject(),
      look = JSON.stringify(studio.exportLook());
    focus('left');
    play(true);
    await wait(1300);
    const attachment = fixed(),
      first = poses(),
      rigid = bodyAt('rightLobe1').quaternion.clone();
    await shot('perle-or');
    await wait(650);
    check(attachment === fixed(), 'Attaches animées');
    check(first !== poses(), 'Pendante immobile');
    check(rigid.equals(bodyAt('rightLobe1').quaternion), 'Fleur animée');
    play(false);
    await settle();
    const pause = studio.screenshot();
    await wait(500);
    const pausePixelIdentical = pause === studio.screenshot();
    check(pausePixelIdentical, 'Pause instable');
    focus('right');
    await settle();
    await shot('fleur-rose');
    for (const face of METAHUMAN_FACES.filter(face => !params.has('dense') || face.id === 'makeup-neutral')) {
      if (runtime.surface.metahumanFace !== face.id) await studio.switchAvatar('metahuman', face.id);
      const hairStyles: HairStyleId[] = params.has('dense')
        ? ['bob', 'waves', 'long-straight']
        : face.id === 'makeup-neutral'
          ? ['none', 'pixie', 'bun', 'bob', 'waves', 'long-straight']
          : ['none'];
      for (const hair of hairStyles) {
        status.textContent = `Contacts : ${face.label}, ${hair}`;
        options.hairStyle = hair;
        options.hairMotion = true;
        apply();
        await runtime.surface.setHair(hair);
        studio.setFaceProfile(
          withFaceParameter(
            withFaceParameter(withFaceParameter(neutralFaceProfile(), 'faceLength', -0.9), 'faceWidth', 1),
            'headWidth',
            -0.7,
          ),
        );
        for (const style of ['atelier-pearl-chain', 'atelier-twist'] as const) {
          options.jewelry = jewelrySettings({ ...base, slots: { ...base.slots, leftLobe1: style } });
          apply();
          focus('left');
          play(true);
          await settle();
          const anchor = fixed(),
            rigid = bodyAt('rightLobe1').quaternion.clone(),
            roots = pinnedRoots();
          await wait(350);
          check(anchor === fixed(), `${face.id}/${hair}/${style}: attache mobile`);
          check(rigid.equals(bodyAt('rightLobe1').quaternion), 'Fleur mobile');
          play(false);
          options.hairMotion = false;
          apply();
          await settle();
          const pose = poses();
          studio.undoFace();
          studio.redoFace();
          await settle();
          check(pose === poses(), `${face.id}/${hair}/${style}: retour de forme instable`);
          check(
            pinnedRoots().every((p, i) => sameBits(p, roots[i]!)),
            `${face.id}/${hair}/${style}: racines déplacées`,
          );
          const result = contacts(`${face.id}/${hair}/${style}`);
          check(result.visible === 2, `${face.id}/${style}: corps masqué sans cheveux`);
          check(!runtime.surface.hairError, `${face.id}/${hair}: ${runtime.surface.hairError}`);
          rows.push({ face: face.id, hair, styles: [style, 'atelier-blossom'], ...result });
          if (face.id === 'makeup-neutral') {
            await shot(`${style}-${hair}`);
            if (params.has('roots') && hair === 'long-straight') {
              focus('right');
              await settle();
              await shot(`${style}-${hair}-racines`);
              focus('left');
            }
          }
        }
        studio.setFaceProfile(neutralFaceProfile());
      }
    }
    options.hairStyle = 'none';
    apply();
    await studio.switchAvatar('metahuman', 'makeup-neutral');
    await runtime.surface.setHair('none');
    // Tous les nouveaux styles aux bornes de taille ; les métaux ne changent pas les pierres.
    for (const style of ['atelier-pearl-chain', 'atelier-twist'] satisfies JewelryStyle[]) {
      for (const size of [0.6, 1.5]) {
        options.jewelry = jewelrySettings({
          ...base,
          slots: { leftLobe1: style, rightLobe1: style },
          individual: { leftLobe1: { metal: 'black', size }, rightLobe1: { metal: 'gold', size } },
        });
        apply();
        await settle();
        const result = contacts(`${style}/${size}`);
        check(result.visible === 2, `${style}/${size}: masqué au neutre`);
        rows.push({ style, size, ...result });
      }
      focus('right');
      await settle();
      await shot(`${style}-or-150`);
    }
    for (const face of ['lani', 'zuri', 'makeup-neutral'] as const) {
      if (params.has('dense') && face !== 'makeup-neutral') continue;
      await studio.switchAvatar('metahuman', face);
      for (const slot of ['labret', 'leftLip', 'rightLip'] as const) {
        options.jewelry = jewelrySettings({
          ...base,
          slots: { [slot]: 'hoop' },
          individual: { [slot]: { size: 1.5, metal: 'gold' } },
        });
        apply();
        const anchor = runtime.surface.jewelry!.anchors.get(slot)!.sample().position.clone();
        runtime.controls.target.copy(
          runtime.surface.root.localToWorld(anchor.clone().add(new THREE.Vector3(0, 0.007, 0))),
        );
        runtime.camera.position.copy(
          runtime.surface.root.localToWorld(anchor.clone().add(new THREE.Vector3(0.045, 0.009, 0.11))),
        );
        runtime.controls.update();
        await settle();
        const ring = runtime.surface.jewelry!.root.getObjectByName('jewelry_' + slot)!;
        check(ring.visible, face + '/' + slot + ': anneau masqué');
        check(ring.position.distanceTo(anchor) < 1e-12, 'Attache de lèvre déplacée');
        rows.push({ face, slot, size: 1.5, visible: ring.visible, anchorError: ring.position.distanceTo(anchor) });
        await shot(face + '-' + slot + '-150');
      }
    }
    const after = await studio.captureProject();
    const unchangedFields =
      sameBits(before.checkpoint.scalar, after.checkpoint.scalar) &&
      sameBits(before.checkpoint.material, after.checkpoint.material) &&
      sameBits(before.checkpoint.brush!.values, after.checkpoint.brush!.values);
    check(unchangedFields, 'Champs modifiés');
    check(look === JSON.stringify(studio.exportLook()), 'Look modifié');
    check(!studio.diagnostics().error, studio.diagnostics().error ?? 'Erreur moteur');
    const report = {
      model: params.has('roots') ? JEWELRY_CONTACT : HAIR_JEWELRY_CONTACT.model,
      physics: JEWELRY_PHYSICS,
      checkedAt: new Date().toISOString(),
      passed: !failures.length,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      denseOnly: params.has('dense'),
      pausePixelIdentical,
      unchangedFields,
      unchangedLook: look === JSON.stringify(studio.exportLook()),
      rows,
      failures,
    };
    document.querySelector('#report')!.textContent = JSON.stringify(report, null, 2);
    await post('report.json', JSON.stringify(report, null, 2));
    status.textContent = report.passed ? 'Contrôles réussis.' : 'Échec des contrôles.';
  } catch (error) {
    status.textContent = String(error);
    await post(
      'error.json',
      JSON.stringify({
        error: String(error),
        stack: error instanceof Error ? error.stack : null,
        diagnostics: studio.diagnostics(),
      }),
    );
  }
}
try {
  await studio.init();
  if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
  for (const [label, action] of [
    ['Perle', () => focus('left')],
    ['Fleur', () => focus('right')],
    ['Qualifier', () => void qualify()],
  ] as const) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = action;
    document.querySelector('#controls')!.append(b);
  }
  focus('left');
  status.textContent = 'Prêt';
  if (params.has('audit')) await qualify();
} catch (error) {
  status.textContent = String(error);
}
if (import.meta.hot) import.meta.hot.dispose(() => studio.dispose());
