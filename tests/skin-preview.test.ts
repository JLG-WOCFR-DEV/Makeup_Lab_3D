import * as THREE from 'three/webgpu';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetLosslessIndex } from '../apps/web-studio/src/lossless-assets';
import { SkinPreview } from '../apps/web-studio/src/skin-preview';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
let gates: Map<string, () => void>, bitmaps: { url: string; close: ReturnType<typeof vi.fn> }[], failing: Set<string>;
beforeEach(() => {
  resetLosslessIndex();
  gates = new Map();
  bitmaps = [];
  failing = new Set();
  vi.stubGlobal('fetch', async (path: string) => {
    if (path.endsWith('.json')) return new Response(null, { status: 404 });
    await new Promise<void>(resolve => gates.set(path, resolve));
    return failing.has(path) ? new Response(null, { status: 503 }) : new Response(png);
  });
  vi.stubGlobal('createImageBitmap', async (_: Blob, options: ImageBitmapOptions) => {
    expect(options).toEqual({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const bitmap = { url: '', close: vi.fn() };
    bitmaps.push(bitmap);
    return bitmap;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const map = (name: string) => {
  const texture = new THREE.Texture({ name } as unknown as HTMLImageElement);
  const freed = vi.fn();
  texture.addEventListener('dispose', freed);
  return { texture, freed, url: `/assets/avatars/x/${name}.png`, entry: { file: name, bytes: 4, sha256: 'a' } };
};
const arrive = async (url: string) => {
  await vi.waitFor(() => expect(gates.has(url)).toBe(true));
  gates.get(url)!();
};

it('garde le même objet Texture, rend l’ancienne au GPU et libère l’image une fois envoyée', async () => {
  const a = map('a'),
    preview = new SkinPreview([a]),
    placed = vi.fn();
  expect(preview.loading).toBe(true);
  preview.fetch();
  const version = a.texture.version;
  const done = preview.settle(async () => {}, placed);
  expect(placed).not.toHaveBeenCalled();
  await arrive(a.url);
  await done;
  expect(placed).toHaveBeenCalledOnce();
  expect(a.freed).toHaveBeenCalledOnce();
  expect(a.texture.image).toBe(bitmaps[0]);
  expect(a.texture.version).toBeGreaterThan(version);
  expect(bitmaps[0]!.close).not.toHaveBeenCalled();
  a.texture.onUpdate!(a.texture);
  expect(bitmaps[0]!.close).toHaveBeenCalledOnce();
  expect(preview.loading).toBe(false);
});
it('avant le premier visage, ne pose que ce qui est déjà téléchargé', async () => {
  const a = map('a'),
    b = map('b'),
    preview = new SkinPreview([a, b]);
  preview.fetch();
  await arrive(a.url);
  await vi.waitFor(() => expect(bitmaps).toHaveLength(1));
  await preview.settleArrived();
  expect(a.freed).toHaveBeenCalledOnce();
  expect(b.freed).not.toHaveBeenCalled();
  expect(preview.loading).toBe(true);
  await arrive(b.url);
  await preview.settle(
    async () => {},
    () => {},
  );
  expect(b.freed).toHaveBeenCalledOnce();
  expect(preview.loading).toBe(false);
});
it('attend la fin de l’appui, une texture à la fois', async () => {
  const maps = [map('a'), map('b')],
    preview = new SkinPreview(maps),
    releases: (() => void)[] = [];
  preview.fetch();
  const done = preview.settle(
    () => new Promise(resolve => releases.push(resolve)),
    () => {},
  );
  for (const { url } of maps) await arrive(url);
  await vi.waitFor(() => expect(releases).toHaveLength(1));
  expect(maps.some(({ freed }) => freed.mock.calls.length)).toBe(false);
  releases[0]!();
  await vi.waitFor(() => expect(releases).toHaveLength(2));
  expect(maps.filter(({ freed }) => freed.mock.calls.length)).toHaveLength(1);
  releases[1]!();
  await done;
  expect(preview.loading).toBe(false);
});
it('réessaie, puis garde la version réduite et le dit', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  const a = map('a'),
    preview = new SkinPreview([a]);
  failing.add(a.url);
  preview.fetch();
  const done = preview.settle(
    async () => {},
    () => {},
  );
  for (let turn = 0; turn < 3; turn++) {
    while (!gates.has(a.url)) await vi.advanceTimersByTimeAsync(500);
    gates.get(a.url)!();
    gates.delete(a.url);
    await vi.advanceTimersByTimeAsync(0);
  }
  await done;
  expect(preview.error).toContain('503');
  expect(preview.loading).toBe(false);
  expect(a.freed).not.toHaveBeenCalled();
});
it('ne touche plus une surface remplacée', async () => {
  const a = map('a'),
    preview = new SkinPreview([a]);
  preview.fetch();
  const done = preview.settle(
    async () => {},
    () => {},
  );
  preview.dispose();
  await arrive(a.url);
  await done;
  expect(preview.loading).toBe(false);
  expect(a.freed).not.toHaveBeenCalled();
  expect(bitmaps[0]!.close).toHaveBeenCalled();
});
