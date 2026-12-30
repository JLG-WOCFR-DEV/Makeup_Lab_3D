import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three/webgpu';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FACE_CHANNELS, FACE_MOTION_CHANNELS } from '../apps/web-studio/src/face-motion';
import { loadFaceMotion } from '../apps/web-studio/src/face-motion-rig';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { loadOpenSmile, unpackOpenSmile, type OpenSmileFile } from '../apps/web-studio/src/open-smile';
import { wrinkleWeights } from '../apps/web-studio/src/skin-wrinkles';

const folder = (id: string) => `apps/web-studio/public/assets/avatars/${id}/`,
  json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const files = (change: (path: string, bytes: Uint8Array) => Uint8Array | null = (_, bytes) => bytes) =>
  vi.stubGlobal('fetch', async (path: string) => {
    const name = path.split('?')[0]!;
    if (!name.startsWith('apps/')) return new Response(null, { status: 404 });
    const bytes = change(name, Uint8Array.from(readFileSync(name)));
    return bytes ? new Response(bytes as BodyInit) : new Response(null, { status: 404 });
  });
afterEach(() => vi.unstubAllGlobals());

describe('open-smile-v2', () => {
  it('se range après les seize canaux de face-motion-v1, inchangés', () => {
    expect(FACE_MOTION_CHANNELS).toHaveLength(16);
    expect(FACE_CHANNELS.slice(0, 16)).toEqual(FACE_MOTION_CHANNELS);
    expect(FACE_CHANNELS[16]).toBe('openSmile');
  });

  it.each(METAHUMAN_FACES.map(face => face.id))('%s : intégrité, course et surfaces', id => {
    const file = json(folder(id) + 'open-smile-v2.json') as OpenSmileFile,
      motion = json(folder(id) + 'face-motion.json'),
      raw = gunzipSync(Buffer.from(file.data, 'base64')),
      packed = Uint8Array.from(raw);
    expect(createHash('sha256').update(packed).digest('hex')).toBe(file.sha256);
    expect(file.geometrySha256).toBe(json(folder(id) + 'manifest.json').sha256);
    const smile = unpackOpenSmile(file, packed.buffer);
    // Les globes ne bougent pas : le regard reste libre pendant le sourire. Les dents non plus, mâchoire fermée (Aoi).
    expect(smile.surfaces.map(surface => surface.id).filter(name => name !== 'teeth')).toEqual([
      'skin',
      'eyeShell',
      'tearLine',
      'eyelashes',
    ]);
    for (const surface of smile.surfaces) {
      expect(surface.vertices).toBe(motion.surfaces.find((s: { id: string }) => s.id === surface.id).vertices);
      const [entry] = surface.channels,
        ids = new Uint32Array(entry!.buffer!, 0, entry!.count);
      expect(ids.every((v, i) => !i || v > ids[i - 1]!)).toBe(true);
      expect(entry!.positionScale).toBeLessThan(1.6);
    }
  });

  it('se lit avec les autres mouvements ; absent ou altéré, le visage garde les seize autres', async () => {
    const at = folder('zuri'),
      { sha256 } = json(at + 'manifest.json');
    files();
    const whole = await loadFaceMotion(at, sha256);
    expect(whole!.openSmile).toBe(true);
    files((path, bytes) => (path.endsWith('open-smile-v2.json') ? null : bytes));
    const plain = await loadFaceMotion(at, sha256);
    expect(plain!.openSmile).toBe(false);
    expect(whole!.sha256).toBe(plain!.sha256);
    expect(whole!.bytes).toBeGreaterThan(plain!.bytes);
    const damaged = json(at + 'open-smile-v2.json') as OpenSmileFile;
    for (const wrong of [
      { ...damaged, data: damaged.data.slice(0, 4000) },
      { ...damaged, sha256: '0'.repeat(64) },
      { ...damaged, geometrySha256: 'autre' },
      { ...damaged, model: 'open-smile-v1' },
    ]) {
      vi.stubGlobal('fetch', async () => new Response(JSON.stringify(wrong)));
      expect(await loadOpenSmile(at, sha256)).toBeNull();
    }
    vi.stubGlobal('fetch', async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    expect(await loadOpenSmile(at, sha256)).toBeNull();
  });

  it('au repos, ou face à une pose à seize canaux, ne change rien à la peau', async () => {
    const at = folder('zuri'),
      vertices = json(at + 'face-motion.json').surfaces.find((s: { id: string }) => s.id === 'skin').vertices;
    files();
    const rig = (await loadFaceMotion(at, json(at + 'manifest.json').sha256))!,
      geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices * 3), 3));
    const mesh = new THREE.Mesh(geometry);
    rig.bind(mesh, 'skin');
    const smiling = new Float32Array(FACE_CHANNELS.length);
    smiling[16] = 1;
    rig.apply(smiling);
    const { influences, moved } = {
      influences: mesh.morphTargetInfluences!,
      moved: Array.from({ length: vertices }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()).length()),
    };
    expect(influences.at(-1)).toBe(1);
    // Commissure de Zuri : 13,3 mm relevés dans le rig (17,8 mm en v1, coins plus tirés).
    expect(Math.max(...moved)).toBeGreaterThan(1.2);
    expect(Math.max(...moved)).toBeLessThan(1.5);
    const sixteen = new Float32Array(16);
    expect(rig.matchesPose(sixteen)).toBe(false);
    rig.apply(sixteen);
    expect(rig.matchesPose(sixteen)).toBe(true);
    expect(rig.active).toBe(false);
    expect(influences.every(value => value === 0)).toBe(true);
  });

  it('compte comme un sourire plein pour les plis d’expression', () => {
    const face = new Float32Array(17);
    expect([...wrinkleWeights(face)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    face[16] = 1;
    const open = [...wrinkleWeights(face)];
    face[16] = 0;
    face[12] = 1;
    expect(open).toEqual([...wrinkleWeights(face.slice(0, 16))]);
  });
});
