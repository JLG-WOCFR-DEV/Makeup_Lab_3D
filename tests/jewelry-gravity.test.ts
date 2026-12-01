import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import { JEWELRY_PHYSICS, pendantCentre } from '../apps/web-studio/src/jewelry-physics';
import { loadFace } from './anatomy-metrics';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

/** jewelry-pendulum-v5 : une pendante articulée libre pend centre de masse sous l'attache, quelle que soit la pose de la tête. */
it('la chaîne de perles pend à la verticale, tête droite ou penchée, et retrouve sa pose au retour', async () => {
  expect(JEWELRY_PHYSICS).toBe('jewelry-pendulum-v5');
  const face = parseCanonicalOBJ(
    await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const loaded = await loadFace('makeup-neutral', face),
    jewelry = loaded.surface.jewelry!;
  jewelry.set(
    jewelrySettings({
      ...jewelrySettings(),
      slots: { leftLobe1: 'atelier-pearl-chain', rightLobe1: 'atelier-pearl-chain' },
    }),
  );
  const pendants = ['leftLobe1', 'rightLobe1'].map(
    slot => jewelry.root.getObjectByName(`pendant_${slot}`) as THREE.Mesh,
  );
  const centre = pendantCentre(pendants[0]!.geometry),
    down = new THREE.Vector3(0, -1, 0);
  const hang = (pendant: THREE.Mesh) => {
    pendant.updateWorldMatrix(true, false);
    const pivot = pendant.getWorldPosition(new THREE.Vector3()),
      mass = centre.clone().applyMatrix4(pendant.matrixWorld);
    return THREE.MathUtils.radToDeg(mass.sub(pivot).normalize().angleTo(down));
  };
  const lobeTilt = (slot: string) =>
    THREE.MathUtils.radToDeg(
      new THREE.Vector3(0, -1, 0)
        .transformDirection(jewelry.root.getObjectByName(`jewelry_${slot}`)!.matrixWorld)
        .angleTo(down),
    );
  for (let i = 1; i <= 240; i++) jewelry.animate(i / 60);
  const upright = pendants.map(hang);
  // Le lobe lui-même est incliné de plus de 10° : la v4 gardait cette inclinaison.
  expect(Math.min(lobeTilt('leftLobe1'), lobeTilt('rightLobe1'))).toBeGreaterThan(10);
  expect(Math.max(...upright)).toBeLessThan(1);
  loaded.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(20));
  loaded.root.updateMatrixWorld(true);
  jewelry.update(true);
  for (let i = 1; i <= 240; i++) jewelry.animate(4 + i / 60);
  // Tête penchée, la chaîne peut toucher la peau : elle ne s'écarte alors que de l'inclinaison qui la dégage.
  const fits = (jewelry as unknown as { pieces: Map<string, { fit?: { tiltDegrees: number } }> }).pieces;
  const tilted = pendants.map(hang),
    allowed = ['leftLobe1', 'rightLobe1'].map(slot => fits.get(slot)!.fit!.tiltDegrees);
  tilted.forEach((value, i) => expect(value).toBeLessThanOrEqual(allowed[i]! + 1));
  expect(Math.max(...allowed)).toBeLessThan(8);
  loaded.root.quaternion.identity();
  loaded.root.updateMatrixWorld(true);
  jewelry.update(true);
  for (let i = 1; i <= 240; i++) jewelry.animate(8 + i / 60);
  expect(Math.max(...pendants.map(hang))).toBeLessThan(1);
  loaded.surface.dispose();
}, 120_000);

it('articule la perle sous le dernier anneau et garde la caméra indépendante du pendule', async () => {
  const face = parseCanonicalOBJ(
    await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const { surface, root } = await loadFace('makeup-neutral', face);
  try {
    const jewelry = surface.jewelry!;
    jewelry.set(
      jewelrySettings({ ...jewelrySettings(), slots: { leftLobe1: 'atelier-pearl-chain', rightLobe1: 'stud' } }),
    );
    const chain = jewelry.root.getObjectByName('pendant_leftLobe1') as THREE.Mesh;
    const pearl = chain.getObjectByName('pearl_leftLobe1') as THREE.Mesh;
    const pivot = pearl.position.clone(),
      stud = jewelry.root.getObjectByName('jewelry_rightLobe1') as THREE.Mesh;
    const studRest = stud.matrix.clone(),
      camera = new THREE.PerspectiveCamera();
    expect(pearl.geometry.userData.jewelryRoles).toEqual(['metal', 'pearl']);
    expect(jewelry.triangles).toBe(5824 + stud.geometry.index!.count / 3);
    let time = 0;
    const step = () => jewelry.animate((time += 1 / 120));
    for (let i = 0; i < 1200; i++) step();
    const atRest = pearl.quaternion.clone();
    for (let i = 0; i < 120; i++) {
      camera.position.x += 0.1;
      camera.lookAt(root.position);
      step();
    }
    expect(pearl.quaternion.angleTo(atRest)).toBeLessThan(1e-6);
    const chainRest = chain.quaternion.clone();
    let chainPeak = 0,
      pearlPeak = 0;
    for (let i = 0; i < 120; i++) {
      root.rotation.z = 0.008 * Math.sin((i / 119) * Math.PI);
      root.updateMatrixWorld(true);
      step();
      chainPeak = Math.max(chainPeak, chain.quaternion.angleTo(chainRest));
      pearlPeak = Math.max(pearlPeak, pearl.quaternion.angleTo(atRest));
    }
    expect(chainPeak).toBeGreaterThan(0.001);
    expect(pearlPeak).toBeGreaterThan(0.0001);
    expect(pearl.position.equals(pivot)).toBe(true);
    expect(stud.matrix.equals(studRest)).toBe(true);
  } finally {
    surface.dispose();
  }
}, 120_000);

/** jewelry-joint-v1 : une mèche contre le lobe n'est pas un support rigide ; la perle garde son mouvement. */
it('laisse pendre la chaîne et la perle contre des cheveux, sans butée', async () => {
  const face = parseCanonicalOBJ(
    await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const { surface, root } = await loadFace('makeup-neutral', face);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.08, 6, 8)),
    hairRoot = new THREE.Group();
  try {
    const jewelry = surface.jewelry!;
    const settings = jewelrySettings({ ...jewelrySettings(), slots: { leftLobe1: 'atelier-pearl-chain' } });
    jewelry.set(settings);
    const chain = jewelry.root.getObjectByName('pendant_leftLobe1') as THREE.Mesh,
      bead = chain.getObjectByName('pearl_leftLobe1') as THREE.Mesh;
    const lobe = jewelry.root.getObjectByName('jewelry_leftLobe1')!,
      down = new THREE.Vector3(0, -1, 0);
    const angleOf = (mesh: THREE.Mesh, centre: THREE.Vector3) => {
      mesh.updateWorldMatrix(true, false);
      return THREE.MathUtils.radToDeg(
        centre.clone().applyMatrix4(mesh.matrixWorld).sub(mesh.getWorldPosition(new THREE.Vector3())).angleTo(down),
      );
    };
    const chainCentre = pendantCentre(chain.geometry),
      beadCentre = pendantCentre(bead.geometry);
    hairRoot.position.copy(lobe.position).add(new THREE.Vector3(0, -0.03, 0.0005));
    hairRoot.add(card);
    const avatarRoot = (jewelry as unknown as { avatarRoot: THREE.Object3D }).avatarRoot;
    avatarRoot.add(hairRoot);
    avatarRoot.updateMatrixWorld(true);
    jewelry.setHair({ root: hairRoot, cards: [card] });
    let time = 0;
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) jewelry.animate((time += 1 / 60));
    };
    run(300);
    expect(angleOf(chain, chainCentre)).toBeLessThan(31);
    expect(angleOf(bead, beadCentre)).toBeLessThan(31);
    const piece = (
      jewelry as unknown as {
        pieces: Map<
          string,
          { fit: { contact: { skin: number } }; pearl: { limit: number; fit: { rotation: THREE.Quaternion } } }
        >;
      }
    ).pieces.get('leftLobe1')!;
    expect(piece.fit.contact.skin).toBeLessThan(1e-7);
    expect(piece.pearl.limit).toBeGreaterThan(0.01);
    let limited = 0;
    for (let i = 0; i < 180; i++) {
      root.rotation.z = 0.025 * Math.sin((i / 60) * Math.PI);
      root.updateMatrixWorld(true);
      run(1);
      if (bead.quaternion.angleTo(piece.pearl.fit.rotation) > piece.pearl.limit * 0.98) limited++;
    }
    expect(limited).toBe(0);
    root.rotation.z = 0;
    root.updateMatrixWorld(true);
    jewelry.setHair(null);
    run(300);
    expect(angleOf(chain, chainCentre)).toBeLessThan(1);
    expect(angleOf(bead, beadCentre)).toBeLessThan(1);
  } finally {
    card.geometry.dispose();
    surface.dispose();
  }
}, 120_000);
