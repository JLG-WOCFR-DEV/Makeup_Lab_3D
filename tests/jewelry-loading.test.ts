import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { jewelrySettings, type JewelryStyle } from '../apps/web-studio/src/jewelry';

// Modules neufs à chaque essai : aucune géométrie n'est encore lue.
let AvatarJewelry: typeof import('../apps/web-studio/src/avatar-jewelry').AvatarJewelry,
  imports: typeof import('../apps/web-studio/src/jewelry-import');
beforeEach(async () => {
  vi.resetModules();
  ({ AvatarJewelry } = await import('../apps/web-studio/src/avatar-jewelry'));
  imports = await import('../apps/web-studio/src/jewelry-import');
});
afterEach(() => {
  vi.doUnmock('../apps/web-studio/src/data/packed/atelier-fan.json');
});
function fixture() {
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.BoxGeometry());
  root.add(skin);
  return {
    jewelry: new AvatarJewelry(root, skin),
    wear: (left: JewelryStyle, right: JewelryStyle = 'none') =>
      jewelrySettings({ ...jewelrySettings(), slots: { leftLobe1: left, rightLobe1: right } }),
  };
}
const settled = (jewelry: InstanceType<typeof AvatarJewelry>) =>
  new Promise<void>(resolve => {
    jewelry.onLoad = resolve;
  });

it('monte le modèle après sa lecture et garde le bijou affiché en attendant', async () => {
  const { jewelry, wear } = fixture();
  jewelry.set(wear('stud', 'hoop'));
  const stud = jewelry.root.getObjectByName('jewelry_leftLobe1');
  expect(imports.jewelryReady('atelier-fan')).toBe(false);
  const done = settled(jewelry);
  jewelry.set(wear('atelier-fan', 'hoop'));
  expect(jewelry.root.getObjectByName('jewelry_leftLobe1')).toBe(stud);
  expect(jewelry.pendantCount).toBe(0);
  await done;
  expect(jewelry.pendantCount).toBe(1);
  expect(jewelry.count).toBe(2);
  expect(jewelry.error).not.toMatch(/chargé/);
  expect(imports.jewelryReady('atelier-crossover')).toBe(false);
  jewelry.set(wear('none'));
  jewelry.set(wear('atelier-fan'));
  expect(jewelry.pendantCount).toBe(1);
  jewelry.dispose();
});
it('n’applique que le dernier choix et ignore une lecture devenue inutile', async () => {
  const { jewelry, wear } = fixture();
  const called = vi.fn();
  jewelry.onLoad = called;
  jewelry.set(wear('atelier-links'));
  jewelry.set(wear('none'));
  await imports.loadJewelry('atelier-links');
  await new Promise(r => setTimeout(r, 20));
  expect(jewelry.count).toBe(0);
  expect(called).not.toHaveBeenCalled();
  jewelry.set(wear('atelier-twist'));
  jewelry.dispose();
  await imports.loadJewelry('atelier-twist');
  await new Promise(r => setTimeout(r, 20));
  expect(called).not.toHaveBeenCalled();
});
it('signale un échec, garde le reste et réessaie au choix suivant', async () => {
  let broken = true;
  vi.doMock('../apps/web-studio/src/data/packed/atelier-fan.json', async importOriginal => {
    if (broken) throw new Error('réseau');
    return importOriginal();
  });
  const { jewelry, wear } = fixture();
  const done = settled(jewelry);
  jewelry.set(wear('atelier-fan', 'hoop'));
  await done;
  expect(jewelry.error).toMatch(/pas pu être chargé/);
  expect(jewelry.count).toBe(1);
  await expect(imports.preloadJewelry(wear('atelier-fan'))).resolves.toBeUndefined();
  broken = false;
  vi.doUnmock('../apps/web-studio/src/data/packed/atelier-fan.json');
  jewelry.set(wear('hoop', 'hoop'));
  expect(jewelry.error).toBeNull();
  expect(jewelry.count).toBe(2);
  jewelry.dispose();
});
