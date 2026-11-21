import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import { JEWELRY_PHYSICS, pendantCentre } from '../apps/web-studio/src/jewelry-physics';
import { loadFace } from './anatomy-metrics';

/** jewelry-pendulum-v5 : une pendante articulée libre pend centre de masse sous l'attache, quelle que soit la pose de la tête. */
it('la chaîne de perles pend à la verticale, tête droite ou penchée, et retrouve sa pose au retour', async () => {
  expect(JEWELRY_PHYSICS).toBe('jewelry-pendulum-v5');
  const face = parseCanonicalOBJ(await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
  const loaded = await loadFace('makeup-neutral', face), jewelry = loaded.surface.jewelry!;
  jewelry.set(jewelrySettings({ ...jewelrySettings(), slots: { leftLobe1: 'atelier-pearl-chain', rightLobe1: 'atelier-pearl-chain' } }));
  const pendants = ['leftLobe1', 'rightLobe1'].map(slot => jewelry.root.getObjectByName(`pendant_${slot}`) as THREE.Mesh);
  const centre = pendantCentre(pendants[0]!.geometry), down = new THREE.Vector3(0, -1, 0);
  const hang = (pendant: THREE.Mesh) => {
    pendant.updateWorldMatrix(true, false);
    const pivot = pendant.getWorldPosition(new THREE.Vector3()), mass = centre.clone().applyMatrix4(pendant.matrixWorld);
    return THREE.MathUtils.radToDeg(mass.sub(pivot).normalize().angleTo(down));
  };
  const lobeTilt = (slot: string) => THREE.MathUtils.radToDeg(new THREE.Vector3(0, -1, 0).transformDirection(jewelry.root.getObjectByName(`jewelry_${slot}`)!.matrixWorld).angleTo(down));
  for (let i = 1; i <= 240; i++) jewelry.animate(i / 60);
  const upright = pendants.map(hang);
  // Le lobe lui-même est incliné de plus de 10° : la v4 gardait cette inclinaison.
  expect(Math.min(lobeTilt('leftLobe1'), lobeTilt('rightLobe1'))).toBeGreaterThan(10);
  expect(Math.max(...upright)).toBeLessThan(1);
  loaded.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(20)); loaded.root.updateMatrixWorld(true);
  jewelry.update(true); for (let i = 1; i <= 240; i++) jewelry.animate(4 + i / 60);
  // Tête penchée, la chaîne peut toucher la peau : elle ne s'écarte alors que de l'inclinaison qui la dégage.
  const fits = (jewelry as unknown as { pieces: Map<string, { fit?: { tiltDegrees: number } }> }).pieces;
  const tilted = pendants.map(hang), allowed = ['leftLobe1', 'rightLobe1'].map(slot => fits.get(slot)!.fit!.tiltDegrees);
  tilted.forEach((value, i) => expect(value).toBeLessThanOrEqual(allowed[i]! + 1));
  expect(Math.max(...allowed)).toBeLessThan(8);
  loaded.root.quaternion.identity(); loaded.root.updateMatrixWorld(true);
  jewelry.update(true); for (let i = 1; i <= 240; i++) jewelry.animate(8 + i / 60);
  expect(Math.max(...pendants.map(hang))).toBeLessThan(1);
  loaded.surface.dispose();
}, 120_000);
