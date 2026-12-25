import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  HAIR_COLLISION_CAPSULES,
  HAIR_PHYSICS,
  HAIR_PHYSICS_FAMILIES,
  HairMotionTracker,
  HairPhysics,
  capsuleSignedDistance,
  hairPhysicsGroup,
} from '../apps/web-studio/src/hair-physics';
import { applyHairMotionWeights, prepareHairMotion } from '../apps/web-studio/src/hair-motion';
import { AvatarHair, type CardStyle } from '../apps/web-studio/src/avatar-hair';

const hairManifest = JSON.parse(
  await readFile('apps/web-studio/public/assets/avatars/makeup-neutral/hair/manifest.json', 'utf8'),
) as { styles: Record<CardStyle, { geometry: string }> };

describe('hair-physics-v1', () => {
  it('reste numériquement stable sur grands dt et impulsions extrêmes, sans jamais sortir des bornes', () => {
    const physics = new HairPhysics('long-straight');
    const extremeInputs = [
      {
        dt: 10,
        head: {
          angularVelocityX: 1e6,
          angularVelocityY: -1e6,
          angularVelocityZ: 1e5,
          angularAccelerationX: 1e8,
          angularAccelerationY: -1e8,
          linearAccelerationX: 1e6,
          linearAccelerationY: -1e6,
          linearAccelerationZ: 1e6,
          pitch: 10,
          roll: -10,
          expressionImpulse: 1e4,
        },
        cam: { yawVelocity: 1e6, pitchVelocity: -1e6 },
      },
      {
        dt: Number.POSITIVE_INFINITY,
        head: { angularVelocityY: Number.NaN, angularAccelerationY: Number.POSITIVE_INFINITY },
        cam: { yawVelocity: Number.NaN, pitchVelocity: Number.NEGATIVE_INFINITY },
      },
      {
        dt: Number.NaN,
        head: { pitch: Number.NaN, roll: Number.POSITIVE_INFINITY },
        cam: { yawVelocity: 500 },
      },
      {
        dt: -0.2,
        head: { angularVelocityY: 12 },
        cam: null,
      },
      {
        dt: 0.5,
        head: { angularVelocityY: -40, angularAccelerationY: -400, roll: 0.9 },
        cam: { yawVelocity: -50, pitchVelocity: 40 },
      },
    ];

    for (let i = 0; i < 60; i++) {
      const sample = extremeInputs[i % extremeInputs.length]!;
      const w = physics.step(sample.dt, sample.head, sample.cam);
      for (let k = 0; k < 4; k++) {
        expect(Number.isFinite(w[k]!)).toBe(true);
        expect(Math.abs(w[k]!)).toBeLessThanOrEqual(HAIR_PHYSICS.maxWeight);
      }
      expect(Math.hypot(w[0]!, w[1]!)).toBeLessThanOrEqual(HAIR_PHYSICS.maxWeight + 1e-6);
      expect(Math.hypot(w[2]!, w[3]!)).toBeLessThanOrEqual(HAIR_PHYSICS.maxWeight + 1e-6);
    }
  });

  it('produit un retard inertiel opposé à la rotation de tête puis amortit jusqu’au repos exact', () => {
    const physics = new HairPhysics('long-straight', { breeze: 0 });
    expect(physics.settled).toBe(true);
    expect(physics.active).toBe(false);

    // Rotation +yaw de la tête (visage tourné vers +X) pendant 120 ms.
    let peakFrontLagX = 0;
    let peakBackWhipX = 0;
    let peakW0 = 0;
    let peakW1 = 0;
    const tip: [number, number, number] = [0, 0, 0];
    const frontRestX = physics.params.tips[2][0];
    const backRestX = physics.params.tips[3][0];

    for (let i = 0; i < 8; i++) {
      const w = physics.step(1 / 60, { angularVelocityY: 3.2, angularAccelerationY: 28, roll: 0 });
      physics.guidePosition(2, tip);
      if (tip[0] - frontRestX < peakFrontLagX) peakFrontLagX = tip[0] - frontRestX;
      physics.guidePosition(3, tip);
      if (tip[0] - backRestX > peakBackWhipX) peakBackWhipX = tip[0] - backRestX;
      if (w[0]! < peakW0) peakW0 = w[0]!;
      if (w[1]! < peakW1) peakW1 = w[1]!;
    }

    // Frange en retard vers -X, arrière/pointes en sens opposé (+X), poids latéraux négatifs.
    expect(peakFrontLagX).toBeLessThan(-0.004);
    expect(peakBackWhipX).toBeGreaterThan(0.004);
    expect(peakW0).toBeLessThan(-0.08);
    expect(peakW1).toBeLessThan(-0.08);
    expect(physics.active).toBe(true);

    // Arrêt de la tête : amortissement progressif jusqu'au repos exact.
    const peakDisplacement = physics.maxDisplacement;
    for (let i = 0; i < 90; i++) physics.step(1 / 60, null, null);
    const midDisplacement = physics.maxDisplacement;
    expect(midDisplacement).toBeLessThan(peakDisplacement * 0.45);

    for (let i = 0; i < 600 && !physics.settled; i++) physics.step(1 / 60, null, null);
    expect(physics.settled).toBe(true);
    expect(physics.active).toBe(false);
    expect(Array.from(physics.weights)).toEqual([0, 0, 0, 0]);
  });

  it('maintient les 4 guides hors des capsules tête, cou et épaules au repos et sous fortes impulsions', () => {
    const tip: [number, number, number] = [0, 0, 0];

    // 1. Toutes les positions de repos sont strictement à l'extérieur de toutes les capsules.
    for (const family of ['short', 'medium', 'long', 'tied'] as const) {
      const params = HAIR_PHYSICS_FAMILIES[family];
      for (let g = 0; g < 4; g++) {
        const [x, y, z] = params.tips[g]!;
        for (const cap of HAIR_COLLISION_CAPSULES) {
          expect(capsuleSignedDistance(x, y, z, cap), `${family} guide ${g} vs ${cap.id}`).toBeGreaterThan(0.01);
        }
      }
    }

    // 2. Impulsions agressives poussant les longueurs vers le cou, les joues et les épaules.
    const physics = new HairPhysics('long-straight', { breeze: 0 });
    const impulses = [
      { linearAccelerationX: 18, linearAccelerationY: 16, linearAccelerationZ: 18, roll: 0.75, pitch: -0.55 },
      { linearAccelerationX: -18, linearAccelerationY: 16, linearAccelerationZ: 18, roll: -0.75, pitch: -0.55 },
      { angularVelocityY: 12, angularAccelerationY: 85, linearAccelerationZ: -20, pitch: 0.65 },
      { angularVelocityY: -12, angularAccelerationY: -85, linearAccelerationZ: 20, pitch: -0.65 },
    ];
    let minSignedDistance = Infinity;
    for (const impulse of impulses) {
      for (let i = 0; i < 25; i++) {
        physics.step(1 / 60, impulse, { yawVelocity: 8, pitchVelocity: -6 });
        for (let g = 0; g < 4; g++) {
          physics.guidePosition(g, tip);
          for (const cap of HAIR_COLLISION_CAPSULES) {
            const sdf = capsuleSignedDistance(tip[0], tip[1], tip[2], cap);
            if (sdf < minSignedDistance) minSignedDistance = sdf;
            expect(sdf).toBeGreaterThanOrEqual(-1e-6);
          }
        }
      }
    }
    expect(physics.collisionHits).toBeGreaterThan(0);
    expect(minSignedDistance).toBeGreaterThanOrEqual(-1e-6);
  });

  it('différencie nettement les familles de coupes (court vs mi-long vs long vs attaché)', () => {
    expect(hairPhysicsGroup('pixie')).toBe('short');
    expect(hairPhysicsGroup('waves')).toBe('medium');
    expect(hairPhysicsGroup('long-straight')).toBe('long');
    expect(hairPhysicsGroup('ponytail')).toBe('tied');

    const runImpulse = (style: CardStyle) => {
      const p = new HairPhysics(style, { breeze: 0 });
      let peakDisp = 0;
      let peakSide = 0;
      let peakBack = 0;
      const tip: [number, number, number] = [0, 0, 0];
      for (let i = 0; i < 10; i++) {
        p.step(1 / 60, { angularVelocityY: 2.5, angularAccelerationY: 22 });
        if (p.maxDisplacement > peakDisp) peakDisp = p.maxDisplacement;
        p.guidePosition(0, tip);
        const side = Math.hypot(
          tip[0] - p.params.tips[0][0],
          tip[1] - p.params.tips[0][1],
          tip[2] - p.params.tips[0][2],
        );
        if (side > peakSide) peakSide = side;
        p.guidePosition(3, tip);
        const back = Math.hypot(
          tip[0] - p.params.tips[3][0],
          tip[1] - p.params.tips[3][1],
          tip[2] - p.params.tips[3][2],
        );
        if (back > peakBack) peakBack = back;
      }
      let settleFrames = 0;
      while (!p.settled && settleFrames < 600) {
        p.step(1 / 60, null, null);
        settleFrames++;
      }
      return { peakDisp, peakSide, peakBack, settleFrames };
    };

    const short = runImpulse('pixie');
    const medium = runImpulse('waves');
    const long = runImpulse('long-straight');
    const tied = runImpulse('ponytail');

    // Court : oscillation plus réduite et amortissement plus rapide que le long.
    expect(short.peakDisp).toBeLessThan(medium.peakDisp);
    expect(medium.peakDisp).toBeLessThan(long.peakDisp);
    expect(short.settleFrames).toBeLessThan(long.settleFrames);

    // Attaché : privilégie nettement la queue/pointes arrière par rapport aux côtés.
    const tiedTailRatio = tied.peakBack / Math.max(1e-9, tied.peakSide);
    const longTailRatio = long.peakBack / Math.max(1e-9, long.peakSide);
    expect(tiedTailRatio).toBeGreaterThan(longTailRatio * 2.2);
  });

  it('réagit en douceur à l’orbite caméra et filtre les sauts de vue dans HairMotionTracker', () => {
    const physics = new HairPhysics('waves', { breeze: 0 });
    for (let i = 0; i < 10; i++) physics.step(1 / 60, null, { yawVelocity: 2.0, pitchVelocity: 0.5 });
    expect(physics.active).toBe(true);
    expect(Math.abs(physics.weights[0]!)).toBeGreaterThan(0.01);

    const tracker = new HairMotionTracker();
    // Amorçage initial sans impulsion parasite.
    expect(tracker.sample(1 / 60, 0, 0, 0, 0, 0, 0, 0, 0, 39)).toBe(false);
    // Rotation douce de la caméra (orbite interactive).
    expect(tracker.sample(1 / 60, 0, 0, 0, 0, 0, 0, 1.2, 0, 38.98)).toBe(true);
    expect(Math.abs(tracker.camera.yawVelocity!)).toBeGreaterThan(0.5);
    // Saut instantané de caméra (changement de vue prédéfini) : filtré à 0.
    tracker.sample(1 / 60, 0, 0, 0, 0, 0, 0, 39, 0, 0);
    expect(tracker.camera.yawVelocity).toBe(0);
    expect(tracker.camera.pitchVelocity).toBe(0);
  });

  it('reset() remet instantanément tous les états à 0 exact et le coût CPU reste < 0,1 ms par pas', () => {
    const physics = new HairPhysics('long-straight', { breeze: 1 });
    for (let i = 0; i < 90; i++) {
      physics.step(1 / 60, { angularVelocityY: 1.5, roll: 0.08 }, { yawVelocity: 0.8 });
    }
    expect(physics.active).toBe(true);
    expect(physics.maxDisplacement).toBeGreaterThan(0.001);

    // Remise exacte à zéro (pause / prefers-reduced-motion).
    const cleared = physics.reset();
    expect(Array.from(cleared)).toEqual([0, 0, 0, 0]);
    expect(physics.maxDisplacement).toBe(0);
    expect(physics.seconds).toBe(0);
    expect(physics.settled).toBe(true);
    expect(physics.active).toBe(false);
    const tip: [number, number, number] = [0, 0, 0];
    for (let g = 0; g < 4; g++) {
      physics.guidePosition(g, tip);
      expect(tip).toEqual([...physics.params.tips[g]!]);
    }

    // Mesure de performance sur 2 000 pas consécutifs (< 0,1 ms/pas exigé).
    const iterations = 2000;
    const head = { angularVelocityY: 1.2, angularAccelerationY: 6.5, roll: 0.05, pitch: 0.02, expressionImpulse: 0.3 };
    const cam = { yawVelocity: 0.9, pitchVelocity: -0.2 };
    // Préchauffage JIT.
    for (let i = 0; i < 200; i++) physics.step(1 / 60, head, cam);
    // Meilleure de dix séries : quand d'autres programmes prennent le processeur, l'attente n'est pas un coût du calcul.
    let msPerStep = Infinity;
    for (let batch = 0; batch < 10; batch++) {
      const start = performance.now();
      for (let i = 0; i < iterations / 10; i++) physics.step(1 / 60, head, cam);
      msPerStep = Math.min(msPerStep, ((performance.now() - start) / iterations) * 10);
    }
    expect(msPerStep).toBeLessThan(0.1);
  });

  it('préserve l’ancrage 0 mm des racines, les boîtes englobantes et la pause exacte sur vrai GLB et AvatarHair', async () => {
    const bytes = await readFile(
      `apps/web-studio/public/assets/avatars/makeup-neutral/hair/${hairManifest.styles['long-straight'].geometry}`,
    );
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
    scene.updateMatrixWorld(true);
    const hair = new AvatarHair('long-straight', scene, new THREE.Texture(), new THREE.Texture(), {
      width: 2,
      height: 2,
      red: new Uint8Array([255, 255, 255, 255]),
    });
    hair.attachPhysics(new HairPhysics('long-straight'), new HairMotionTracker());

    // Étape physique complète sur AvatarHair (cartes + fibres).
    for (let i = 0; i < 30; i++) {
      hair.stepPhysics(1 / 60, { angularVelocityY: 3.5, angularAccelerationY: 25, roll: 0.12 }, { yawVelocity: 1.5 });
    }
    expect(hair.physicsActive).toBe(true);
    const animated = new THREE.Vector3(),
      base = new THREE.Vector3();
    for (const mesh of hair.cards) {
      const pos = mesh.geometry.getAttribute('position');
      const morphs = mesh.geometry.morphAttributes.position!;
      let outsideBounds = 0,
        movedAnchors = 0,
        maxMetres = 0;
      for (let i = 0; i < pos.count; i++) {
        base.fromBufferAttribute(pos, i);
        mesh.getVertexPosition(i, animated);
        if (!mesh.geometry.boundingBox!.containsPoint(animated)) outsideBounds++;
        const metres = base.applyMatrix4(mesh.matrixWorld).distanceTo(animated.applyMatrix4(mesh.matrixWorld));
        if (metres > maxMetres) maxMetres = metres;
        const isRoot = morphs.every(t => t.getX(i) === 0 && t.getY(i) === 0 && t.getZ(i) === 0);
        if (isRoot && metres !== 0) movedAnchors++;
      }
      expect(outsideBounds).toBe(0);
      expect(movedAnchors).toBe(0);
      expect(maxMetres).toBeLessThan(0.003);
    }

    // Pause : retour exact à 0 sur toutes les cartes et toutes les fibres.
    hair.resetMotion();
    expect(hair.physicsActive).toBe(false);
    expect(hair.animationTime).toBe(0);
    for (const mesh of [...hair.cards, ...hair.fibreMeshes]) {
      expect(mesh.morphTargetInfluences).toEqual([0, 0, 0, 0]);
    }

    // Compatibilité directe avec applyHairMotionWeights / prepareHairMotion.
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.08, 1, 8));
    plane.geometry.translate(0, 1.6, 0);
    plane.updateMatrixWorld(true);
    prepareHairMotion(plane, 'bob');
    expect(applyHairMotionWeights([plane], [2.5, -2.5, Number.NaN, 0.4])).toBe(true);
    expect(plane.morphTargetInfluences).toEqual([1, -1, 0, 0.4]);

    plane.geometry.dispose();
    hair.dispose();
  });

  it('s’endort à l’équilibre gravitationnel statique (breeze = 0), ignore NaN et suspend les sauts de vue < 0,6 rad', () => {
    const physics = new HairPhysics('long-straight');
    physics.breeze = 0;
    for (let i = 0; i < 900; i++) physics.step(1 / 60, { roll: -0.08, pitch: 0.04 });
    expect(physics.active).toBe(false);
    expect(physics.maxDisplacement).toBeGreaterThan(1e-4);

    const tracker = new HairMotionTracker();
    tracker.sample(1 / 60, 0.04, 0, -0.08, 0, 0, 0, 0, 0, 1);
    // Roulis/tangage statique inchangé : le tracker ne réveille pas la boucle.
    expect(tracker.sample(1 / 60, 0.04, 0, -0.08, 0, 0, 0, 0, 0, 1)).toBe(false);
    // Une entrée NaN est ignorée sans empoisonner la suite.
    expect(tracker.sample(1 / 60, Number.NaN, 0, -0.08, 0, 0, 0, 0, 0, 1)).toBe(false);
    expect(tracker.sample(1 / 60, 0.04, 0.05, -0.08, 0, 0, 0, 0, 0, 1)).toBe(true);
    // Suspension avant un saut de vue prédéfini < 0,6 rad (ex. front → under-chin) : aucune impulsion caméra.
    tracker.suspend();
    tracker.sample(1 / 60, 0, 0, 0, 0, 0, 0, 0, -0.48, 0.88);
    expect(tracker.camera.pitchVelocity).toBe(0);
    expect(tracker.camera.yawVelocity).toBe(0);
  });
});
