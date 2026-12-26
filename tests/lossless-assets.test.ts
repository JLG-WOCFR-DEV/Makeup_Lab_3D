import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three/webgpu';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  imageType,
  dropAhead,
  fetchAhead,
  losslessBytes,
  losslessImage,
  parseLosslessIndex,
  previewTexture,
  resetLosslessIndex,
} from '../apps/web-studio/src/lossless-assets';

const meta = (bytes: Uint8Array) => ({ bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
const source = new Uint8Array(5000).map((_, i) => i % 7),
  packed = new Uint8Array(gzipSync(source)),
  image = new TextEncoder().encode('RIFF....WEBP');
const url = '/assets/avatars/x/a.bin',
  png = '/assets/avatars/x/b.png',
  original = meta(new Uint8Array([1, 2, 3]));
let files: Record<string, Uint8Array>, index: unknown, requests: string[];
beforeEach(() => {
  resetLosslessIndex();
  requests = [];
  index = {
    model: 'lossless-assets-v1',
    files: {
      'a.bin': { file: 'a.bin.gzbin', ...meta(packed), source: meta(source) },
      'b.png': { file: 'b.lossless.webp', ...meta(image), source: original },
    },
  };
  files = { '/assets/avatars/x/a.bin.gzbin': packed, '/assets/avatars/x/b.lossless.webp': image };
  vi.stubGlobal('fetch', async (path: string) => {
    requests.push(path);
    if (path.endsWith('.json'))
      return index
        ? new Response(JSON.stringify(index), { headers: { 'content-type': 'application/json' } })
        : new Response('<html>', { headers: { 'content-type': 'text/html' } });
    return files[path] ? new Response(Uint8Array.from(files[path])) : new Response(null, { status: 404 });
  });
});
afterEach(() => vi.unstubAllGlobals());

it('rend les octets d’origine exacts, et l’index n’est lu qu’une fois', async () => {
  expect(Buffer.from((await losslessBytes(url, meta(source)))!).equals(Buffer.from(source))).toBe(true);
  expect(imageType((await losslessImage(png, original))!)).toBe('image/webp');
  expect(requests.filter(path => path.endsWith('.json'))).toHaveLength(1);
});
it('revient à l’original : index absent, source changée, jumeau altéré ou manquant', async () => {
  expect(await losslessBytes(url, meta(new Uint8Array([9])))).toBeNull();
  expect(await losslessBytes('/autre/a.bin', meta(source))).toBeNull();
  expect(await losslessImage(png, undefined)).toBeNull();
  files['/assets/avatars/x/a.bin.gzbin'] = packed.map((v, i) => (i === 40 ? v ^ 1 : v));
  expect(await losslessBytes(url, meta(source))).toBeNull();
  delete files['/assets/avatars/x/b.lossless.webp'];
  expect(await losslessImage(png, original)).toBeNull();
  resetLosslessIndex();
  index = null;
  expect(await losslessBytes(url, meta(source))).toBeNull();
});
it('refuse un index invalide ou un chemin sortant', () => {
  const twin = { file: '../a.gzbin', ...meta(packed), source: meta(source) };
  expect(parseLosslessIndex({ model: 'lossless-assets-v1', files: { a: twin } }).size).toBe(0);
  expect(parseLosslessIndex({ model: 'autre', files: { a: { ...twin, file: 'a.gzbin' } } }).size).toBe(0);
  expect(parseLosslessIndex(null).size).toBe(0);
});
it('un téléchargement parti en avance sert une fois, avec les mêmes vérifications', async () => {
  const downloads = () => requests.filter(path => !path.endsWith('.json')).length;
  fetchAhead(url, meta(source), 'gzbin');
  fetchAhead(url, meta(source), 'gzbin');
  expect(Buffer.from((await losslessBytes(url, meta(source)))!).equals(Buffer.from(source))).toBe(true);
  expect(downloads()).toBe(1);
  await losslessBytes(url, meta(source));
  expect(downloads()).toBe(2);
  // Oublié avant d'avoir servi : la lecture repart de zéro.
  fetchAhead(png, original, 'webp');
  dropAhead();
  expect(imageType((await losslessImage(png, original))!)).toBe('image/webp');
  expect(downloads()).toBe(4);
  // Un jumeau altéré ne passe pas davantage par ce chemin.
  files['/assets/avatars/x/a.bin.gzbin'] = packed.map((v, i) => (i === 40 ? v ^ 1 : v));
  fetchAhead(url, meta(source), 'gzbin');
  expect(await losslessBytes(url, meta(source))).toBeNull();
});
it('rend la version réduite à part : jamais à la place de la définitive', () => {
  const twin = { file: 'b.preview.webp', ...meta(image), source: original };
  const read = parseLosslessIndex({
    ...(index as object),
    previews: { 'b.png': twin, '../c.png': { ...twin, file: '../c.preview.webp' } },
  });
  expect(read.get('b.png')?.file).toBe('b.lossless.webp');
  expect(read.get('preview:b.png')).toEqual(twin);
  expect(read.size).toBe(3);
});
it('saute la version réduite quand elle sort du cache', async () => {
  const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(new THREE.Texture() as never);
  vi.stubGlobal('location', { href: 'http://studio.test/' });
  let transferSize = image.length + 300;
  const seen = vi
    .spyOn(performance, 'getEntriesByName')
    .mockImplementation(() => [{ transferSize, encodedBodySize: image.length }] as never);
  (index as { previews?: object }).previews = { 'b.png': { file: 'b.preview.webp', ...meta(image), source: original } };
  files['/assets/avatars/x/b.preview.webp'] = image;
  expect(await previewTexture(png, original)).toBeInstanceOf(THREE.Texture);
  expect(seen).toHaveBeenCalledWith('http://studio.test/assets/avatars/x/b.preview.webp', 'resource');
  transferSize = 0;
  expect(await previewTexture(png, original)).toBeNull();
  expect(await previewTexture(url, meta(source))).toBeNull();
  load.mockRestore();
  seen.mockRestore();
});
