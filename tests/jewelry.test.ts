import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { readFile } from 'node:fs/promises';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarJewelry } from '../apps/web-studio/src/avatar-jewelry';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import {
  JEWELRY_SLOTS,
  JEWELRY_METALS,
  jewelryAppearance,
  jewelrySettings,
  jewelryStyles,
  preferredJewelry,
  rememberJewelry,
} from '../apps/web-studio/src/jewelry';
import { editJewelryDial, jewelryPath } from '../apps/web-studio/src/jewelry-dials';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import {
  ALL_FACE_CONTROLS,
  FACE_CONTROLS,
  neutralFaceProfile,
  withFaceParameter,
} from '../packages/domain/src/face-profile';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';
import { JewelryCollision, type ContactProbe, type PendantFit } from '../apps/web-studio/src/jewelry-collision';
import type { PendantPendulum } from '../apps/web-studio/src/jewelry-physics';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

// Vérifier la pose retenue et l'absence de masquage, même si l'enveloppe d'un lobe
// haut reste contrainte. Les attaches sont vérifiées séparément.
function contacts(jewelry: AvatarJewelry, root: THREE.Object3D) {
  const state = jewelry as unknown as {
    collision: JewelryCollision;
    pieces: Map<
      string,
      {
        mesh: THREE.Mesh;
        pendant?: THREE.Mesh;
        probes?: ContactProbe[];
        fit?: PendantFit;
        wanted?: THREE.Quaternion;
        sway?: PendantPendulum;
      }
    >;
  };
  for (const piece of state.pieces.values())
    if (piece.pendant) {
      const fit = piece.fit!,
        matrix = root.matrixWorld.clone().invert().multiply(piece.mesh.matrixWorld);
      expect(piece.pendant.visible).toBe(true);
      if (fit.swing) {
        // v3 autorise un corridor directionnel : son gain n'est plus une sphère libre.
        // Vérifier les poses réellement accessibles, y compris les deux butées.
        const {
            axis: [x, z],
            min,
            max,
          } = fit.swing,
          axis = new THREE.Vector3(x, 0, z);
        let skin = 0,
          root = 0,
          hair = 0;
        for (let i = 0; i <= 16; i++) {
          const rotation = new THREE.Quaternion()
            .setFromAxisAngle(axis, min + ((max - min) * i) / 16)
            .premultiply(fit.rotation);
          const c = state.collision.measure(
            piece.probes!,
            matrix,
            piece.pendant.position,
            matrix.getMaxScaleOnAxis(),
            rotation,
          );
          skin = Math.max(skin, c.skin);
          root = Math.max(root, c.root);
          hair = Math.max(hair, c.hairSurface);
        }
        expect(skin).toBeLessThan(1e-7);
        expect(root).toBeLessThanOrEqual(fit.contact!.root + 0.0000051);
        expect(hair).toBeLessThanOrEqual(fit.contact!.hairSurface + 0.0000201);
      } else if (!fit.blocked)
        expect(
          state.collision.clear(
            piece.probes!,
            matrix,
            piece.pendant.position,
            matrix.getMaxScaleOnAxis(),
            fit.rotation,
            fit.gain,
          ),
        ).toBe(true);
    }
  expect(jewelry.error).toBe(
    jewelry.contactStats.blocked
      ? 'Un anneau manque d’espace au bord de la lèvre. Réduisez sa taille ou ajustez le visage.'
      : jewelry.contactStats.constrained
        ? 'Bijoux au contact : orientation ajustée et balancement amorti.'
        : null,
  );
  // Un changement de visage adapte la pose au corridor, sans faire avancer le pendule.
  return [...state.pieces.values()].flatMap(piece => {
    if (!piece.sway) return [];
    const phase = new THREE.Quaternion();
    piece.sway.pose(phase);
    return [phase.toArray()];
  });
}

const full = () =>
  jewelrySettings({
    ...jewelrySettings(),
    slots: Object.fromEntries(
      JEWELRY_SLOTS.map(({ id }) => [
        id,
        id === 'septum'
          ? 'horseshoe'
          : id.includes('Lobe')
            ? id.endsWith('1')
              ? 'hoop'
              : id.endsWith('2')
                ? 'large-hoop'
                : 'drop'
            : jewelryStyles(id).at(-1)!.value,
      ]),
    ),
  });
it('borne les préférences, sépare les côtés et refuse les modèles/styles inconnus', () => {
  expect(jewelrySettings({ ...full(), size: Infinity }).size).toBe(1);
  expect(jewelrySettings({ ...full(), size: 100 }).size).toBe(1.2);
  expect(Object.values(jewelrySettings({ ...full(), model: 'future' }).slots).every(v => v === 'none')).toBe(true);
  expect(jewelrySettings({ ...full(), slots: { septum: 'stud' } }).slots.septum).toBe('none');
  const changed = editJewelryDial(jewelrySettings(), 'Bijoux.Oreille gauche.Lobe 1.Modèle', 'hoop')!;
  expect(changed.slots.leftLobe1).toBe('hoop');
  expect(changed.slots.rightLobe1).toBe('none');
  expect(editJewelryDial(changed, 'Bijoux.Nez.Septum.Modèle', 'stud')).toBeNull();
  const migrated = jewelrySettings({
    model: 'face-jewelry-v1',
    slots: { leftLobe1: 'hoop', septum: 'horseshoe' },
    metal: 'gold',
    size: 0.9,
  });
  expect(migrated.slots.leftLobe1).toBe('hoop');
  expect(migrated.slots.septum).toBe('horseshoe');
  expect(migrated.slots.leftEyebrow).toBe('none');
  expect(migrated.metal).toBe('gold');
  expect(migrated.size).toBe(0.9);
  expect(editJewelryDial(changed, 'Bijoux.Arcades.Arcade gauche.Modèle', 'hoop')).toBeNull();
  expect(editJewelryDial(changed, 'Bijoux.Arcades.Arcade gauche.Modèle', 'curved-barbell')!.slots.rightEyebrow).toBe(
    'none',
  );
});

it('migre v1 sans réécrire sa clé et mémorise les apparences indépendantes en v2', () => {
  const legacy = JSON.stringify({
    model: 'face-jewelry-v1',
    slots: { leftLobe1: 'hoop', rightLobe1: 'stud' },
    metal: 'gold',
    size: 0.9,
  });
  const saved = new Map([['makeup-lab.jewelry.v1', legacy]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  try {
    const migrated = preferredJewelry();
    expect(migrated.model).toBe('face-jewelry-v2');
    expect(
      JEWELRY_SLOTS.every(
        ({ id }) => jewelryAppearance(migrated, id).size === 0.9 && jewelryAppearance(migrated, id).metal === 'gold',
      ),
    ).toBe(true);
    let changed = editJewelryDial(migrated, jewelryPath('leftLobe1', 'metal'), 'rose')!;
    changed = editJewelryDial(changed, jewelryPath('leftLobe1', 'size'), 145)!;
    rememberJewelry(changed);
    expect(preferredJewelry()).toEqual(changed);
    expect(saved.get('makeup-lab.jewelry.v1')).toBe(legacy);
    expect(jewelryAppearance(changed, 'rightLobe1')).toEqual({ metal: 'gold', size: 0.9 });
    expect(jewelryAppearance(changed, 'leftLobe1')).toEqual({ metal: 'rose', size: 1.45 });
    changed = editJewelryDial(changed, jewelryPath('leftLobe1', 'style'), 'none')!;
    changed = editJewelryDial(changed, jewelryPath('leftLobe1', 'style'), 'drop')!;
    expect(jewelryAppearance(changed, 'leftLobe1')).toEqual({ metal: 'rose', size: 1.45 });
    expect(editJewelryDial(changed, jewelryPath('septum', 'style'), 'large-hoop')).toBeNull();
    expect(editJewelryDial(changed, jewelryPath('leftLobe1', 'metal'), 'unknown')).toBeNull();
    expect(editJewelryDial(changed, jewelryPath('leftLobe1', 'size'), NaN)).toBeNull();
    const bounded = jewelrySettings({
      ...changed,
      individual: {
        leftLobe1: { size: 1e9, metal: 'unknown' },
        rightLobe1: { size: -1, metal: 'black' },
        labret: { size: Infinity },
      },
    });
    expect(jewelryAppearance(bounded, 'leftLobe1')).toEqual({ size: 1.5, metal: 'gold' });
    expect(jewelryAppearance(bounded, 'rightLobe1')).toEqual({ size: 0.6, metal: 'black' });
    expect(jewelryAppearance(bounded, 'labret')).toEqual({ size: 0.9, metal: 'gold' });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('partage au plus quatre matériaux immuables et les libère une seule fois', () => {
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.BoxGeometry());
  root.add(skin);
  const jewelry = new AvatarJewelry(root, skin);
  const slots = ['leftLobe1', 'leftLobe2', 'rightLobe1', 'rightLobe2'] as const;
  jewelry.set(
    jewelrySettings({
      ...jewelrySettings(),
      slots: Object.fromEntries(slots.map(id => [id, 'drop'])),
      individual: Object.fromEntries(slots.map((id, i) => [id, { metal: JEWELRY_METALS[i]!.id, size: 1 }])),
    }),
  );
  const materials = new Set(jewelry.root.children.map(mesh => (mesh as THREE.Mesh).material as THREE.Material));
  const disposals: number[] = [];
  [...materials].forEach((material, i) => {
    disposals[i] = 0;
    material.addEventListener('dispose', () => disposals[i]!++);
  });
  expect(materials.size).toBe(4);
  jewelry.dispose();
  jewelry.dispose();
  expect(disposals).toEqual([1, 1, 1, 1]);
  expect(jewelry.root.parent).toBeNull();
  skin.geometry.dispose();
  (skin.material as THREE.Material).dispose();
});

describe.each(METAHUMAN_FACES)('Bijoux sur $label', ({ id }) => {
  let surface: AvatarSurface;
  let rest: { positions: Float32Array; uv: Float32Array; uv1: Float32Array; indices: Uint16Array | Uint32Array };
  const pieces = () => surface.jewelry!.root.children as THREE.Mesh[];
  const matrices = () =>
    pieces().flatMap(mesh => {
      mesh.updateMatrix();
      return mesh.matrix.toArray();
    });
  let neutralMatrices: number[], metalPositions: Float32Array[];
  beforeAll(async () => {
    const face = parseCanonicalOBJ(
      await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    const dir = `apps/web-studio/public/assets/avatars/${id}/`,
      manifest = JSON.parse(await readFile(dir + 'manifest.json', 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(
      new Uint8Array(await readFile(dir + manifest.geometry)).buffer,
      '',
    );
    let skin!: THREE.Mesh;
    scene.traverse(object => {
      if (
        (object as THREE.Mesh).isMesh &&
        ((object as THREE.Mesh).material as THREE.Material).userData.makeupSurface === 'skin'
      )
        skin = object as THREE.Mesh;
    });
    scene.updateMatrixWorld(true);
    surface = new AvatarSurface('metahuman', scene, skin, face);
    const g = skin.geometry;
    rest = {
      positions: new Float32Array(g.getAttribute('position').array),
      uv: new Float32Array(g.getAttribute('uv').array),
      uv1: new Float32Array(g.getAttribute('uv1').array),
      indices: g.index!.array.slice() as Uint16Array | Uint32Array,
    };
    // Prépare la morphologie hors du premier cas ; les bijoux sont ajoutés APRÈS une déformation.
    const warm = neutralFaceProfile();
    warm.parameters.noseWidth = 0.5;
    surface.setFaceProfile(warm);
    surface.setJewelry(full());
    surface.setFaceProfile(neutralFaceProfile());
    neutralMatrices = matrices();
    metalPositions = pieces().map(mesh => new Float32Array(mesh.geometry.getAttribute('position').array));
  });
  afterAll(() => surface?.dispose());
  it('résout toutes les attaches sur ce GLB et conserve les indices/UV', () => {
    expect(surface.jewelry!.count).toBe(JEWELRY_SLOTS.length);
    contacts(surface.jewelry!, surface.root);
    const g = surface.paintMesh.geometry;
    expect(sameBits(g.getAttribute('uv').array, rest.uv)).toBe(true);
    expect(sameBits(g.getAttribute('uv1').array, rest.uv1)).toBe(true);
    expect(sameBits(g.index!.array, rest.indices)).toBe(true);
  });
  it.each(ALL_FACE_CONTROLS)(
    'suit $label aux deux extrêmes, sans étirer les bijoux ni dériver au retour',
    ({ id: control }) => {
      let maxError = 0,
        maxScaleError = 0,
        changed = false;
      for (const sign of [-1, 1]) {
        const profile = withFaceParameter(neutralFaceProfile(), control, sign);
        surface.setFaceProfile(profile);
        contacts(surface.jewelry!, surface.root);
        const geometry = surface.paintMesh.geometry,
          toRoot = surface.root.matrixWorld.clone().invert().multiply(surface.paintMesh.matrixWorld);
        for (const [slot, anchor] of surface.jewelry!.anchors) {
          const mesh = surface.jewelry!.root.getObjectByName(`jewelry_${slot}`)!;
          const actual = mesh.position.clone();
          if (slot === 'septum') actual.sub(new THREE.Vector3(0, 0.001, -0.0015).applyQuaternion(mesh.quaternion));
          const expected = new THREE.Vector3();
          anchor.indices.forEach((index, i) =>
            expected.addScaledVector(
              new THREE.Vector3().fromBufferAttribute(geometry.getAttribute('position'), index).applyMatrix4(toRoot),
              anchor.weights.getComponent(i),
            ),
          );
          maxError = Math.max(maxError, expected.distanceTo(actual));
          maxScaleError = Math.max(
            maxScaleError,
            mesh.scale.distanceTo(new THREE.Vector3(1, 1, 1)),
            Math.abs(mesh.quaternion.length() - 1),
          );
        }
        changed ||= matrices().some((value, i) => Math.abs(value - neutralMatrices[i]!) > 1e-9);
        const first = matrices();
        surface.setFaceProfile(neutralFaceProfile());
        surface.setFaceProfile(profile);
        expect(matrices()).toEqual(first);
        surface.setFaceProfile(neutralFaceProfile());
        expect(matrices()).toEqual(neutralMatrices);
      }
      expect(maxError).toBeLessThan(1e-12);
      expect(maxScaleError).toBeLessThan(1e-12);
      if (
        control === 'noseWidth' ||
        control === 'noseLength' ||
        control === 'faceLength' ||
        control === 'lipVolume' ||
        control === 'mouthWidth'
      )
        expect(changed).toBe(true);
      expect(
        pieces().every((mesh, i) => sameBits(mesh.geometry.getAttribute('position').array, metalPositions[i]!)),
      ).toBe(true);
      expect(sameBits(surface.paintMesh.geometry.getAttribute('position').array, rest.positions)).toBe(true);
    },
  );
  it('retrouve les mêmes attaches après retrait/réajout sur un visage déjà déformé', () => {
    const profile = neutralFaceProfile();
    for (const { id } of FACE_CONTROLS) profile.parameters[id] = 0.8;
    surface.setFaceProfile(profile);
    const before = matrices();
    surface.setJewelry();
    expect(surface.jewelry!.count).toBe(0);
    surface.setJewelry(full());
    expect(matrices()).toEqual(before);
    surface.setFaceProfile(neutralFaceProfile());
    expect(matrices()).toEqual(neutralMatrices);
  });
  it('qualifie chaque type de chaque emplacement et libère les pièces remplacées', () => {
    let disposed = 0,
      created = 0,
      finite = true;
    const profile = neutralFaceProfile();
    profile.parameters.lipVolume = 1;
    profile.parameters.mouthWidth = -1;
    profile.parameters.faceLength = 0.8;
    surface.setFaceProfile(profile);
    surface.setJewelry();
    for (const { id: slot } of JEWELRY_SLOTS)
      for (const { value } of jewelryStyles(slot).slice(1)) {
        surface.setJewelry(jewelrySettings({ ...jewelrySettings(), slots: { [slot]: value } }));
        expect(surface.jewelry!.count).toBe(1);
        contacts(surface.jewelry!, surface.root);
        if (slot.endsWith('Lobe1')) expect(surface.jewelry!.contactStats.blocked, `${id}: ${slot} ${value}`).toBe(0);
        const mesh = pieces()[0]!;
        created++;
        if (value === 'grab3d-drop' || value.startsWith('atelier-')) {
          expect(() => surface.setLashPicking(false)).not.toThrow();
          expect(surface.paintUV({ object: mesh, distance: 0, point: new THREE.Vector3() })).toBeNull();
        }
        mesh.geometry.addEventListener('dispose', () => {
          disposed++;
        });
        finite &&= Array.from(mesh.geometry.getAttribute('position').array).every(Number.isFinite);
        expect(mesh.geometry.boundingSphere!.radius).toBeLessThan(0.025);
        const expectedNormal = surface.jewelry!.anchors.get(slot)!.sample().normal;
        if (slot !== 'septum' && !(value === 'hoop' && ['labret', 'leftLip', 'rightLip'].includes(slot)))
          expect(new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion).distanceTo(expectedNormal)).toBeLessThan(
            1e-12,
          );
      }
    surface.setJewelry();
    expect(disposed).toBe(created);
    expect(finite).toBe(true);
    surface.setFaceProfile(neutralFaceProfile());
    surface.setJewelry(full());
  });
  it('règle taille et métal par bijou, sans toucher aux voisins ni déformer leurs maillages', () => {
    const profile = neutralFaceProfile();
    profile.parameters.faceWidth = 1;
    profile.parameters.faceLength = -1;
    surface.setFaceProfile(profile);
    let settings = full();
    const before = matrices();
    const target = pieces().find(mesh => mesh.name === 'jewelry_leftLobe1')!;
    const geometry = target.geometry;
    const restVertices = new Float32Array(geometry.getAttribute('position').array);
    const other = pieces()
      .filter(mesh => mesh !== target)
      .map(mesh => ({ mesh, material: mesh.material, matrix: mesh.matrix.clone() }));
    for (const metal of JEWELRY_METALS)
      for (const size of [0.6, 1.5]) {
        settings = jewelrySettings({ ...settings, individual: { leftLobe1: { metal: metal.id, size } } });
        surface.setJewelry(settings);
        expect(target.scale.x).toBe(size);
        expect((target.material as THREE.MeshPhysicalNodeMaterial).color.equals(new THREE.Color(metal.color))).toBe(
          true,
        );
        expect(
          other.every(({ mesh, material, matrix }) => {
            mesh.updateMatrix();
            return mesh.material === material && mesh.matrix.equals(matrix);
          }),
        ).toBe(true);
        expect(target.geometry).toBe(geometry);
        expect(sameBits(geometry.getAttribute('position').array, restVertices)).toBe(true);
      }
    surface.setJewelry(full());
    expect(matrices()).toEqual(before);
    surface.setFaceProfile(neutralFaceProfile());
    expect(matrices()).toEqual(neutralMatrices);
  });
  describe('pendantes sous une attache fixe', () => {
    let jewelry: AvatarJewelry, fixed: number[], moving: THREE.Mesh[];
    let rest: Float32Array[], pivots: THREE.Vector3[], pose: THREE.Quaternion[], phase: ReturnType<typeof contacts>;
    beforeAll(() => {
      surface.setJewelry(
        jewelrySettings({
          ...jewelrySettings(),
          slots: { leftLobe1: 'drop', rightLobe1: 'bar-drop', leftLobe2: 'large-hoop', septum: 'horseshoe' },
          individual: { leftLobe1: { size: 0.6, metal: 'gold' }, rightLobe1: { size: 1.5, metal: 'silver' } },
        }),
      );
      jewelry = surface.jewelry!;
      fixed = matrices();
      moving = ['leftLobe1', 'rightLobe1'].map(slot => jewelry.root.getObjectByName(`pendant_${slot}`) as THREE.Mesh);
      rest = moving.map(mesh => new Float32Array(mesh.geometry.getAttribute('position').array));
      pivots = moving.map(mesh => mesh.getWorldPosition(new THREE.Vector3()));
      jewelry.animate(1);
      jewelry.animate(2);
      pose = moving.map(mesh => mesh.quaternion.clone());
      phase = contacts(jewelry, surface.root);
    });
    afterAll(() => {
      surface.setFaceProfile(neutralFaceProfile());
      surface.setJewelry(full());
    });

    it('anime les pendantes autour de leurs pivots', () => {
      expect(matrices()).toEqual(fixed);
      expect(moving.every((mesh, i) => mesh.getWorldPosition(new THREE.Vector3()).distanceTo(pivots[i]!) < 1e-12)).toBe(
        true,
      );
      expect(moving.every(mesh => mesh.quaternion.angleTo(new THREE.Quaternion()) > 0.005)).toBe(true);
    });

    it.each(ALL_FACE_CONTROLS)('suit $label et conserve le métal rigide', ({ id: control }) => {
      let maxError = 0;
      for (const value of [-1, 1]) {
        surface.setFaceProfile(withFaceParameter(neutralFaceProfile(), control, value));
        expect(contacts(jewelry, surface.root)).toEqual(phase);
        for (const mesh of moving) {
          const carrier = mesh.parent!;
          const slot = carrier.name.replace('jewelry_', '') as 'leftLobe1' | 'rightLobe1';
          maxError = Math.max(maxError, carrier.position.distanceTo(jewelry.anchors.get(slot)!.sample().position));
          const expectedPivot = mesh.position.clone().applyMatrix4(carrier.matrixWorld);
          maxError = Math.max(maxError, expectedPivot.distanceTo(mesh.getWorldPosition(new THREE.Vector3())));
        }
      }
      expect(maxError).toBeLessThan(1e-12);
      expect(moving.every((mesh, i) => sameBits(mesh.geometry.getAttribute('position').array, rest[i]!))).toBe(true);
    });

    it('retrouve la pose neutre et détecte le triangle mobile sans UV de maquillage', () => {
      surface.setFaceProfile(neutralFaceProfile());
      expect(moving.every((mesh, i) => mesh.quaternion.equals(pose[i]!))).toBe(true);
      expect(matrices()).toEqual(fixed);
      // Raycast natif sur un triangle mobile, sans UV de maquillage.
      for (const mesh of moving) {
        const g = mesh.geometry,
          index = g.index!,
          p = g.getAttribute('position');
        let hit: THREE.Intersection | undefined;
        for (let i = 0; i < index.count && !hit; i += 3) {
          const a = new THREE.Vector3().fromBufferAttribute(p, index.getX(i)),
            b = new THREE.Vector3().fromBufferAttribute(p, index.getX(i + 1)),
            c = new THREE.Vector3().fromBufferAttribute(p, index.getX(i + 2));
          const normal = b.clone().sub(a).cross(c.clone().sub(a));
          if (normal.length() < 1e-12) continue;
          const centre = a
            .add(b)
            .add(c)
            .multiplyScalar(1 / 3)
            .applyMatrix4(mesh.matrixWorld);
          normal.transformDirection(mesh.matrixWorld);
          hit = new THREE.Raycaster(centre.clone().addScaledVector(normal, 0.0001), normal.negate()).intersectObject(
            mesh,
          )[0];
        }
        expect(hit).toBeDefined();
        expect(surface.paintUV(hit!)).toBeNull();
      }
    });
  });
  it('le rayon traverse le trou de la créole mais rencontre son métal sans UV de maquillage', () => {
    const mesh = surface.jewelry!.root.getObjectByName('jewelry_leftLobe1') as THREE.Mesh;
    surface.root.updateMatrixWorld(true);
    const direction = new THREE.Vector3(-1, 0, 0).transformDirection(mesh.matrixWorld);
    const through = new THREE.Raycaster(
      mesh.localToWorld(new THREE.Vector3(0.02, -0.0045, 0)),
      direction,
    ).intersectObject(mesh);
    const metal = new THREE.Raycaster(mesh.localToWorld(new THREE.Vector3(0.02, -0.009, 0)), direction).intersectObject(
      mesh,
    );
    expect(through).toHaveLength(0);
    expect(metal.length).toBeGreaterThan(0);
    expect(surface.paintUV(metal[0]!)).toBeNull();
  });
});
