import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  FACE_MOTION,
  FACE_MOTION_CHANNELS,
  FACE_STEP_POSES,
  FaceMotionDirector,
  LIP_FINISH_STEPS,
  LIP_TRACKS,
  faceMotionEnabled,
  faceMotionSettings,
  facePoseFor,
  EYE_CONTACT,
  finishesLips,
  forcedEyePose,
  gazeToward,
  lidClosure,
  type FaceMotionChannel,
  type FaceMotionInput,
} from '../apps/web-studio/src/face-motion';
import { FaceMotionRig, loadFaceMotion } from '../apps/web-studio/src/face-motion-rig';
import { StudioShadowCache } from '../apps/web-studio/src/studio-shadow-cache';
import { surfacePaintUV } from '../apps/web-studio/src/surface-picking';
import { buildEyelashFibres } from '../apps/web-studio/src/eyelash-fibres';
import { routineStepOf } from '../packages/domain/src';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import routine from '../packages/domain/catalog/makeup-routine.v1.json';

const { FACE_MOTION_CHANNELS: BAKED_CHANNELS } = (await import('../scripts/face-motion/channels.mjs' as string)) as {
  FACE_MOTION_CHANNELS: { id: string }[];
};
const { readGLB } = (await import('../scripts/face-motion/glb-reader.mjs' as string)) as {
  readGLB(path: string): {
    json: { meshes: { primitives: { attributes: Record<string, number> }[] }[] };
    acc(index: number): ArrayLike<number>;
  };
};
const index = (id: FaceMotionChannel) => FACE_MOTION_CHANNELS.indexOf(id);
const calm: FaceMotionInput = { live: true, intensity: 1, pose: null, holdEyes: false, holdMouth: false };
function play(
  director: FaceMotionDirector,
  seconds: number,
  input: FaceMotionInput,
  visit?: (weights: Float32Array, time: number) => void,
  step = 1 / 60,
) {
  for (let t = 0; t < seconds; t += step) {
    const weights = director.step(step, input);
    visit?.(weights, t);
  }
}

describe('réalisateur face-motion-v1', () => {
  it('reste exactement au repos sans micro-vie ni pose', () => {
    const director = new FaceMotionDirector(7);
    play(director, 30, { ...calm, live: false }, weights => {
      expect(weights.every(value => value === 0)).toBe(true);
    });
  });
  it('rejoue la même suite à graine égale et cligne à un rythme humain', () => {
    const [a, b] = [new FaceMotionDirector(3), new FaceMotionDirector(3)];
    play(a, 40, calm);
    play(b, 40, calm);
    expect(a.weights).toEqual(b.weights);
    let blinks = 0,
      closed = false,
      peak = 0;
    const director = new FaceMotionDirector(11);
    play(director, 120, calm, weights => {
      const shut = weights[index('blinkLeftClosed')]! > 0.5;
      if (shut && !closed) blinks++;
      closed = shut;
      peak = Math.max(peak, weights[index('softSmile')]!, weights[index('browRaise')]!);
    });
    expect(blinks).toBeGreaterThanOrEqual(12);
    expect(blinks).toBeLessThanOrEqual(45);
    expect(peak).toBeLessThan(0.55);
  });
  it('ne déclenche ni clignement ni saccade sous le pinceau', () => {
    const director = new FaceMotionDirector(5);
    play(director, 2, calm);
    const gaze = [director.weights[index('lookLeft')]!, director.weights[index('lookRight')]!];
    play(director, 0.4, { ...calm, holdEyes: true });
    play(director, 60, { ...calm, holdEyes: true }, weights => {
      expect(weights[index('blinkLeftOpen')]).toBe(0);
      expect(weights[index('lookLeft')]).toBeCloseTo(gaze[0]!, 0);
    });
  });
  it('ferme les yeux pour la pose et les rouvre, sans clignement pendant la tenue', () => {
    const director = new FaceMotionDirector(9);
    play(director, FACE_MOTION.closure.close + 0.05, { ...calm, pose: 'closed' });
    expect(director.weights[index('blinkLeftClosed')]).toBe(1);
    expect(director.weights[index('blinkRightClosed')]).toBe(1);
    expect(lidClosure(director.weights)).toBe(1);
    play(director, 20, { ...calm, pose: 'closed' }, weights => {
      expect(weights[index('blinkLeftClosed')]).toBe(1);
    });
    play(director, FACE_MOTION.closure.open + 0.05, calm);
    expect(director.weights[index('blinkLeftOpen')]).toBeLessThan(0.02);
  });
  it('garde la pose fonctionnelle même micro-vie coupée', () => {
    const director = new FaceMotionDirector(2);
    play(director, 1, { ...calm, live: false, pose: 'closed' });
    expect(director.weights[index('blinkLeftClosed')]).toBe(1);
    expect(director.weights[index('breath')]).toBe(0);
    play(director, 2, { ...calm, live: false, pose: 'up' });
    expect(director.weights[index('lookUp')]).toBeCloseTo(FACE_MOTION.lookUp, 2);
  });
  it('déroule la moue de zéro à zéro et l’interrompt sans saut sur la bouche', () => {
    for (const track of Object.values(LIP_TRACKS)) {
      expect(track[0][1]).toBe(0);
      expect(track.at(-1)![1]).toBe(0);
      expect(track.at(-1)![0]).toBeLessThanOrEqual(FACE_MOTION.lips.duration);
    }
    const director = new FaceMotionDirector(4);
    director.playLips();
    let press = 0,
      pout = 0,
      jump = 0,
      previous = 0;
    play(director, FACE_MOTION.lips.duration + 0.1, calm, weights => {
      const value = weights[index('lipsPress')]!;
      jump = Math.max(jump, Math.abs(value - previous));
      previous = value;
      press = Math.max(press, value);
      pout = Math.max(pout, weights[index('lipsPout')]!);
    });
    expect(press).toBeGreaterThan(0.95);
    expect(pout).toBeGreaterThan(0.8);
    expect(jump).toBeLessThan(0.12);
    expect(director.lipsPlaying).toBe(false);
    expect(director.weights[index('lipsPress')]).toBe(0);
    director.playLips();
    play(director, 0.4, calm);
    expect(director.weights[index('lipsPress')]).toBeGreaterThan(0.8);
    play(director, 0.3, { ...calm, holdMouth: true });
    expect(director.weights[index('lipsPress')]).toBeLessThan(0.03);
  });
  it('remet le visage à zéro pour les exports', () => {
    const director = new FaceMotionDirector(1);
    director.playLips();
    play(director, 3, { ...calm, pose: 'closed' });
    expect(director.rest().every(value => value === 0)).toBe(true);
  });
});

describe('contact visuel eye-contact-v1', () => {
  const look = (w: Float32Array) => ({
    x: w[index('lookLeft')]! - w[index('lookRight')]!,
    y: w[index('lookUp')]! - w[index('lookDown')]!,
  });
  it('vise juste dans la course des yeux, se bute à sa limite puis revient devant', () => {
    expect(gazeToward(0, 0)).toEqual({ x: 0, y: 0 });
    expect(gazeToward(8, 0).x).toBeCloseTo(0.5, 6);
    expect(gazeToward(0, 6).y).toBeCloseTo(0.5, 6);
    expect(gazeToward(0, -8).y).toBeCloseTo(-0.5, 6);
    for (let yaw = -180; yaw <= 180; yaw += 5)
      for (let pitch = -85; pitch <= 85; pitch += 5) {
        const { x, y } = gazeToward(yaw, pitch);
        expect(Math.hypot(x, y)).toBeLessThanOrEqual(1 + 1e-9);
      }
    expect(gazeToward(35, 0).x).toBeCloseTo(1, 6);
    expect(gazeToward(EYE_CONTACT.release, 0).x).toBe(0);
    expect(gazeToward(Number.NaN, 0)).toEqual({ x: 0, y: 0 });
  });
  it('ne change rien, au bit près, quand il est coupé, et y revient après usage', () => {
    const [plain, off, back] = [new FaceMotionDirector(6), new FaceMotionDirector(6), new FaceMotionDirector(6)],
      camera = gazeToward(12, -6);
    for (let i = 0; i < 1800; i++) {
      const a = plain.step(1 / 60, calm),
        b = off.step(1 / 60, { ...calm, camera, eyeContact: false });
      expect(b).toEqual(a);
      const c = back.step(1 / 60, { ...calm, camera, eyeContact: i < 600 });
      if (i > 700) expect(c).toEqual(a);
    }
  });
  it('suit la caméra, garde de petits mouvements et cligne encore', () => {
    const director = new FaceMotionDirector(8),
      camera = gazeToward(10, 4);
    play(director, 1, { ...calm, camera, eyeContact: true });
    let worst = 0,
      moved = 0,
      blinks = 0,
      last = look(director.weights);
    play(director, 40, { ...calm, camera, eyeContact: true }, weights => {
      const at = look(weights);
      worst = Math.max(worst, Math.abs(at.x - camera.x) * EYE_CONTACT.yaw, Math.abs(at.y - camera.y) * EYE_CONTACT.up);
      moved = Math.max(moved, Math.hypot(at.x - last.x, at.y - last.y));
      last = at;
      if (weights[index('blinkLeftClosed')] === 1) blinks++;
    });
    expect(worst).toBeLessThan(2);
    expect(moved).toBeGreaterThan(0.01);
    expect(blinks).toBeGreaterThan(0);
  });
  it('ne bouge pas sous le pinceau et cède aux poses de travail', () => {
    const director = new FaceMotionDirector(12),
      on = { ...calm, eyeContact: true };
    play(director, 1, { ...on, camera: gazeToward(-9, 0) });
    play(director, 0.1, { ...on, holdEyes: true, camera: gazeToward(-9, 0) });
    const held = look(director.weights);
    play(director, 3, { ...on, holdEyes: true, camera: gazeToward(15, 9) }, weights => {
      expect(look(weights)).toEqual(held);
    });
    play(director, 0.5, { ...on, holdEyes: true, pose: 'closed', camera: gazeToward(15, 9) });
    expect(Math.abs(look(director.weights).x)).toBeLessThan(0.001);
    expect(director.settled('closed')).toBe(true);
    play(director, 1, { ...on, pose: 'up', camera: gazeToward(15, -9) });
    expect(director.weights[index('lookDown')]).toBeLessThan(0.2);
    expect(director.settled('up')).toBe(true);
    expect(director.rest().every(value => value === 0)).toBe(true);
  });
  it('discussion au salon active : le coup d’œil se fige sous le pinceau et repart sans saut', () => {
    let glanced = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const director = new FaceMotionDirector(seed),
        on = { ...calm, eyeContact: true, salonTalk: true, camera: gazeToward(5, 0) };
      play(director, 3 + seed * 0.21, on);
      const free = [...director.weights].slice(4, 8),
        sides = [director.weights[index('lookLeft')]!, director.weights[index('lookRight')]!];
      if (Math.min(...sides) > 0.004) glanced++;
      play(director, 6, { ...on, holdEyes: true }, weights => {
        expect([...weights].slice(4, 8)).toEqual(free);
      });
      let last = free;
      play(director, 1, on, weights => {
        const now = [...weights].slice(4, 8);
        // Le regard spontané a sa propre saccade : seul le côté du coup d'œil est jugé ici.
        expect(Math.abs(now[3]! - last[3]!)).toBeLessThan(0.045);
        last = now;
      });
    }
    expect(glanced).toBeGreaterThan(2);
  });
  it('« Regard caméra » vise la caméra même décentrée, et droit devant sans direction', () => {
    const director = new FaceMotionDirector(3),
      camera = gazeToward(12, -5);
    director.playExpression('gaze');
    play(director, 1, { ...calm, camera });
    expect(look(director.weights).x).toBeCloseTo(camera.x, 1);
    expect(look(director.weights).y).toBeCloseTo(camera.y, 1);
    const plain = new FaceMotionDirector(3);
    plain.playExpression('gaze');
    play(plain, 1, calm);
    expect(Math.abs(look(plain.weights).x)).toBeLessThan(0.02);
  });
  it('se mémorise ; absent, il n’a jamais été choisi', () => {
    expect(faceMotionSettings().eyeContact).toBeUndefined();
    expect(faceMotionSettings({ eyeContact: true }).eyeContact).toBe(true);
  });
});

describe('réglages et étapes', () => {
  it('borne les préférences et suit la réduction de mouvement par défaut', () => {
    expect(faceMotionSettings({ intensity: 9 }).intensity).toBe(FACE_MOTION_INTENSITY_MAX());
    expect(faceMotionSettings({ intensity: Number.NaN }).intensity).toBe(1);
    expect(faceMotionSettings(null)).toEqual({ intensity: 1, eyeSteps: true, lipFinish: true, eyes: 'auto' });
    // Une ancienne préférence sans `eyes` ou une valeur inconnue revient à l'automatique.
    expect(faceMotionSettings({ eyes: 'squint' as never }).eyes).toBe('auto');
    expect(faceMotionSettings({ eyes: 'closed' }).eyes).toBe('closed');
    expect(faceMotionEnabled(undefined, false)).toBe(false);
    expect(faceMotionEnabled(faceMotionSettings(), true)).toBe(false);
    expect(faceMotionEnabled(faceMotionSettings(), false)).toBe(true);
    expect(faceMotionEnabled(faceMotionSettings({ enabled: true }), true)).toBe(true);
  });
  it('force les yeux au-dessus des poses d’étape, sans clignement quand ils sont ouverts', () => {
    expect(forcedEyePose('auto', 'closed')).toBe('closed');
    expect(forcedEyePose('auto', null)).toBe(null);
    expect(forcedEyePose('closed', null)).toBe('closed');
    expect(forcedEyePose('closed', 'up')).toBe('closed');
    expect(forcedEyePose('open', 'closed')).toBe(null);
    expect(forcedEyePose('open', 'up')).toBe('up');
    const shut = new FaceMotionDirector(3),
      open = new FaceMotionDirector(3);
    let blinked = 0;
    for (let i = 0; i < 60 * 30; i++) {
      shut.step(1 / 60, { ...calm, pose: forcedEyePose('closed', null) });
      blinked = Math.max(
        blinked,
        lidClosure(open.step(1 / 60, { ...calm, pose: forcedEyePose('open', null), keepOpen: true })),
      );
    }
    expect(lidClosure(shut.weights)).toBe(1);
    expect(blinked).toBe(0);
  });
  it('rattache les poses à de vraies étapes de la routine', () => {
    const ids = new Set(routine.steps.map(step => step.id));
    for (const id of [...Object.keys(FACE_STEP_POSES), ...LIP_FINISH_STEPS]) expect(ids.has(id), id).toBe(true);
    expect(routineStepOf('fard-or-rose')?.id).toBe('fard-paupiere-mobile');
    expect(facePoseFor('fard-or-rose')).toBe('closed');
    expect(facePoseFor('lipstick-carmin')).toBeNull();
    expect(finishesLips('lipstick-carmin')).toBe(true);
    expect(finishesLips('gloss-clear')).toBe(true);
    expect(finishesLips('crayon-levres-nude')).toBe(false);
    expect(finishesLips('blush-rose')).toBe(false);
  });
});
const FACE_MOTION_INTENSITY_MAX = () => 1.5;

describe('morphs cuits depuis le rig Epic', () => {
  const faces = METAHUMAN_FACES.map(face => face.id);
  it.each(faces)('%s : intégrité et paupière close', id => {
    const directory = `apps/web-studio/public/assets/avatars/${id}/`,
      meta = JSON.parse(readFileSync(directory + 'face-motion.json', 'utf8'));
    const manifest = JSON.parse(readFileSync(directory + 'manifest.json', 'utf8')),
      bytes = readFileSync(directory + meta.file);
    expect(meta.model).toBe(FACE_MOTION.model);
    expect(meta.geometrySha256).toBe(manifest.sha256);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(meta.sha256);
    expect(bytes.byteLength).toBe(meta.bytes);
    expect(meta.channels).toEqual(FACE_MOTION_CHANNELS);
    expect(meta.surfaces.map((surface: { id: string }) => surface.id).sort()).toEqual([
      'eyeLeft',
      'eyeRight',
      'eyeShell',
      'eyelashes',
      'skin',
      'tearLine',
      'teeth',
    ]);
    const { json, acc } = readGLB(directory + manifest.geometry),
      primitive = json.meshes[0]!.primitives[0]!,
      positions = acc(primitive.attributes.POSITION!) as Float32Array;
    const skin = meta.surfaces.find((surface: { id: string }) => surface.id === 'skin');
    expect(skin.vertices).toBe(positions.length / 3);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const delta = new Float32Array(skin.vertices * 3);
    for (const channel of ['blinkLeftOpen', 'blinkLeftClosed']) {
      const entry = skin.channels.find((candidate: { channel: string }) => candidate.channel === channel);
      const ids = new Uint32Array(buffer, entry.indices, entry.count),
        values = new Int16Array(buffer, entry.deltas, entry.count * 6);
      for (let i = 0; i < entry.count; i++)
        for (let axis = 0; axis < 3; axis++)
          delta[ids[i]! * 3 + axis] =
            delta[ids[i]! * 3 + axis]! + (values[i * 6 + axis]! / 32767) * entry.positionScale;
    }
    // Le bord de paupière le plus mobile finit sur la paupière inférieure. L'indicateur compare au sommet quasi fixe
    // le plus proche : il inclut l'espacement du maillage, d'où 3 mm. La fermeture visible est contrôlée en image.
    let upper = 0,
      reach = 0;
    for (let i = 0; i < skin.vertices; i++) {
      const move = Math.hypot(delta[i * 3]!, delta[i * 3 + 1]!, delta[i * 3 + 2]!);
      if (move > reach) {
        reach = move;
        upper = i;
      }
    }
    const target = [0, 1, 2].map(axis => positions[upper * 3 + axis]! + delta[upper * 3 + axis]!);
    let gap = Infinity;
    for (let i = 0; i < skin.vertices; i++) {
      if (Math.hypot(delta[i * 3]!, delta[i * 3 + 1]!, delta[i * 3 + 2]!) > reach * 0.25) continue;
      gap = Math.min(
        gap,
        Math.hypot(
          positions[i * 3]! - target[0]!,
          positions[i * 3 + 1]! - target[1]!,
          positions[i * 3 + 2]! - target[2]!,
        ),
      );
    }
    expect(reach).toBeGreaterThan(0.7);
    expect(reach).toBeLessThan(1.6);
    expect(gap).toBeLessThan(0.3);
  });
  it('garde le contrat de canaux entre le bake et le studio', () => {
    expect(BAKED_CHANNELS.map(channel => channel.id)).toEqual(FACE_MOTION_CHANNELS);
  });
});

function plane() {
  // Deux triangles : le morph lève le sommet 2 ; le maillage imite la peau et ses UV.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geometry.setAttribute('uv1', new THREE.Float32BufferAttribute([0.1, 0.1, 0.2, 0.1, -2, 3, 0.2, 0.2], 2));
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  return mesh;
}
function rigFor(
  count: number,
  channels: { channel: FaceMotionChannel; ids: number[]; deltas: number[][] }[],
  lid: [number, number, number][] = [],
) {
  const entries = [],
    parts: ArrayBuffer[] = [];
  let offset = 0;
  const push = (data: ArrayBufferView) => {
    const start = offset,
      bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
    const pad = (4 - (bytes.length % 4)) % 4;
    parts.push(bytes.buffer, new ArrayBuffer(pad));
    offset += bytes.length + pad;
    return start;
  };
  for (const { channel, ids, deltas } of channels) {
    const positionScale = Math.max(...deltas.flat().map(Math.abs)) || 1;
    const quantized = Int16Array.from(
      deltas.flatMap(d => [...d.map(v => Math.round((v / positionScale) * 32767)), 0, 0, 0]),
    );
    entries.push({
      channel,
      count: ids.length,
      indices: push(Uint32Array.from(ids)),
      deltas: push(quantized),
      positionScale,
      normalScale: 1,
    });
  }
  const lidUV = {
    count: lid.length,
    indices: push(Uint32Array.from(lid.map(l => l[0]))),
    coordinates: push(Float32Array.from(lid.flatMap(l => [l[1], l[2]]))),
    set: 'uv1-gltf-v',
  };
  const total = new Uint8Array(offset);
  let at = 0;
  for (const part of parts) {
    total.set(new Uint8Array(part), at);
    at += part.byteLength;
  }
  return new FaceMotionRig(
    {
      model: FACE_MOTION.model,
      geometrySha256: 'x',
      file: '',
      sha256: '',
      bytes: offset,
      channels: [...FACE_MOTION_CHANNELS],
      surfaces: [{ id: 'skin', vertices: count, channels: entries }],
      lidUV,
    },
    total.buffer,
  );
}

describe('liaison au maillage', () => {
  it('refuse une surface incompatible et applique les poids par canal', () => {
    const mesh = plane(),
      rig = rigFor(4, [{ channel: 'lipsPress', ids: [2], deltas: [[0, 0, 1]] }]);
    expect(() => rig.bind(plane().clone(), 'teeth')).toThrow(/incompatible/);
    rig.bind(mesh, 'skin');
    const weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    weights[index('lipsPress')] = 0.5;
    rig.apply(weights);
    expect(mesh.morphTargetInfluences).toEqual([0.5]);
    expect(mesh.geometry.morphTargetsRelative).toBe(true);
    const point = mesh.getVertexPosition(2, new THREE.Vector3());
    expect(point.z).toBeCloseTo(0.5, 4);
    rig.apply(weights.fill(0));
    expect(mesh.getVertexPosition(2, new THREE.Vector3()).toArray()).toEqual([0, 1, 0]);
  });
  it('fait suivre le pinceau à la surface déformée', () => {
    const mesh = plane(),
      rig = rigFor(
        4,
        [
          {
            channel: 'lipsPress',
            ids: [0, 1, 2, 3],
            deltas: [
              [0, 0, 2],
              [0, 0, 2],
              [0, 0, 2],
              [0, 0, 2],
            ],
          },
        ],
        [[2, 0.1, 0.2]],
      );
    rig.bind(mesh, 'skin');
    rig.bindLidUV(mesh);
    const weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    weights[index('lipsPress')] = 1;
    rig.apply(weights);
    const ray = new THREE.Raycaster(new THREE.Vector3(0.2, 0.2, 5), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(mesh)[0]!;
    expect(hit.point.z).toBeCloseTo(2, 3);
    // Le triangle a un sommet sans UV1 : seule l'extension de paupière le rend maquillable.
    const uv = surfacePaintUV(hit, false)!;
    expect(uv.u).toBeCloseTo(0.1 + 0.2 * 0.1, 5);
    expect(uv.v).toBeCloseTo(1 - (0.1 + 0.2 * 0.1), 1);
    const lid = mesh.geometry.getAttribute('lidUV');
    expect(lid.itemSize).toBe(4);
    expect(lid.getZ(0)).toBe(1);
    expect(lid.getZ(2)).toBe(1);
  });
  it('adapte la fin de course de la paupière à l’ouverture déformée, puis rétablit le neutre', () => {
    const mesh = plane(),
      rig = rigFor(4, [
        { channel: 'blinkLeftOpen', ids: [2], deltas: [[0, -0.55, 0]] },
        { channel: 'blinkLeftClosed', ids: [2], deltas: [[0, -0.45, 0]] },
      ]);
    rig.bind(mesh, 'skin');
    const weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    weights[index('blinkLeftOpen')] = 1;
    weights[index('blinkLeftClosed')] = 1;
    rig.apply(weights);
    expect(mesh.morphTargetInfluences).toEqual([1, 1]);
    const positions = mesh.geometry.getAttribute('position');
    positions.setY(2, 1.2);
    rig.fitLids();
    expect(mesh.morphTargetInfluences![1]).toBeCloseTo((1.2 - 0.55) / 0.45, 4);
    positions.setY(2, 1);
    rig.fitLids();
    expect(mesh.morphTargetInfluences![1]).toBeCloseTo(1, 6);
  });
  it('rejoue les cartes de cils sur les brins, racines comprises', () => {
    const source = new THREE.BufferGeometry(),
      rows = 4,
      p: number[] = [],
      uv: number[] = [],
      makeup: number[] = [],
      indices: number[] = [];
    for (let row = 0; row < rows; row++)
      for (let side = 0; side < 2; side++) {
        p.push(side * 0.05 + 0.5, 160 + row * 0.3, 10 + row * 0.1);
        uv.push(side, row / 3);
        makeup.push(0.8, 0.1);
      }
    for (let row = 0; row + 1 < rows; row++) {
      const a = row * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    source.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    source.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    source.setAttribute('makeupUV', new THREE.Float32BufferAttribute(makeup, 2));
    source.setIndex(indices);
    const built = buildEyelashFibres({
      geometry: source,
      matrixWorld: new THREE.Matrix4().makeScale(0.01, 0.01, 0.01),
    });
    const mesh = new THREE.Mesh(built, new THREE.MeshBasicMaterial());
    const rig = new FaceMotionRig(
      {
        model: FACE_MOTION.model,
        geometrySha256: '',
        file: '',
        sha256: '',
        bytes: 0,
        channels: [...FACE_MOTION_CHANNELS],
        surfaces: [],
        lidUV: { count: 0, indices: 0, coordinates: 0, set: '' },
      },
      new ArrayBuffer(0),
    );
    (rig as unknown as { lashCards: Map<string, Float32Array> }).lashCards.set(
      'blinkLeftOpen',
      new Float32Array(rows * 2 * 3).fill(0.25),
    );
    rig.bindEyelashes(mesh);
    const morph = built.morphAttributes.position![0]!;
    expect(morph.count).toBe(built.getAttribute('position').count);
    for (let i = 0; i < morph.count; i++) expect(morph.getY(i)).toBeCloseTo(0.25, 5);
  });
  it('ne refait pas l’ombre pour la micro-vie, seulement pour une pose franche', () => {
    const scene = new THREE.Scene(),
      light = new THREE.DirectionalLight();
    light.castShadow = true;
    scene.add(light, light.target);
    const mesh = plane(),
      rig = rigFor(4, [{ channel: 'breath', ids: [2], deltas: [[0, 0, 1]] }]);
    rig.bind(mesh, 'skin');
    mesh.castShadow = true;
    scene.add(mesh);
    const cache = new StudioShadowCache(),
      weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    cache.update(scene, light);
    weights[index('breath')] = 0.04;
    rig.apply(weights);
    expect(cache.update(scene, light)).toBe(false);
    weights[index('breath')] = 1;
    rig.apply(weights);
    expect(cache.update(scene, light)).toBe(true);
  });
});

describe('chargement', () => {
  beforeAll(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    );
  });
  it('laisse un visage statique quand le bake est absent', async () => {
    await expect(loadFaceMotion('/nulle-part/', 'abc')).resolves.toBeNull();
    vi.unstubAllGlobals();
  });
});

describe('bijoux', () => {
  it('suit la peau animée en translation et revient exactement au neutre', async () => {
    const { JewelryAnchor } = await import('../apps/web-studio/src/jewelry-anchor');
    const mesh = plane(),
      root = new THREE.Group();
    root.add(mesh);
    root.updateMatrixWorld(true);
    const rig = rigFor(4, [
      {
        channel: 'lipsPress',
        ids: [0, 1, 2],
        deltas: [
          [0, 0.5, 0],
          [0, 0.5, 0],
          [0, 0.5, 0],
        ],
      },
    ]);
    rig.bind(mesh, 'skin');
    const anchor = new JewelryAnchor(root, mesh, [0.25, 0.25]),
      offset = new THREE.Vector3();
    expect(anchor.motion(offset).length()).toBe(0);
    const weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    weights[index('lipsPress')] = 1;
    rig.apply(weights);
    expect(anchor.motion(offset).y).toBeCloseTo(0.5, 4);
    rig.apply(weights.fill(0));
    expect(anchor.motion(offset).length()).toBe(0);
  });
});

describe('picking', () => {
  it('ignore la micro-vie imperceptible mais suit la pose franche', () => {
    const mesh = plane(),
      rig = rigFor(4, [
        { channel: 'breath', ids: [0], deltas: [[0, 0, 0.5]] },
        { channel: 'lipsPress', ids: [0], deltas: [[0, 0, 0.5]] },
      ]);
    rig.bind(mesh, 'skin');
    const weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    weights[index('breath')] = 0.02;
    rig.apply(weights);
    expect(mesh.morphTargetInfluences).toEqual([0.019999999552965164, 0]);
    expect(mesh.getVertexPosition(0, new THREE.Vector3()).z).toBe(0);
    weights[index('lipsPress')] = 1;
    rig.apply(weights);
    expect(mesh.getVertexPosition(0, new THREE.Vector3()).z).toBeCloseTo(0.5, 4);
    expect(mesh.getVertexPosition(3, new THREE.Vector3()).toArray()).toEqual([1, 1, 0]);
  });
});
