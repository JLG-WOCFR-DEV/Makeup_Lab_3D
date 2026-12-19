import * as THREE from 'three/webgpu';
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

interface Content {
  bytes: number;
  sha256: string;
}
interface TextureTwin extends Content {
  file: string;
  source: Content;
}

const validContent = (entry: Content | undefined): entry is Content =>
  !!entry &&
  Number.isSafeInteger(entry.bytes) &&
  entry.bytes > 0 &&
  entry.bytes <= 32 * 2 ** 20 &&
  /^[\da-f]{64}$/.test(entry.sha256);

export type AvatarColorMode = 'off' | 'ktx2' | 'astc8x8';

const KTX1_MAGIC = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x31, 0x31, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
const GL_COMPRESSED_RGBA_ASTC_8x8_KHR = 0x93b7;
const GL_COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR = 0x93d7;

/** Parseur KTX1 minimal pour ASTC 8×8 (upload direct WebGPU sans transcodeur WASM). */
function parseAstc8x8Ktx1(bytes: ArrayBuffer): THREE.CompressedTexture | null {
  if (bytes.byteLength < 64) return null;
  const header = new Uint8Array(bytes, 0, 12);
  for (let i = 0; i < KTX1_MAGIC.length; i++) if (header[i] !== KTX1_MAGIC[i]) return null;
  const view = new DataView(bytes);
  if (view.getUint32(12, true) !== 0x04030201) return null;
  const internalFormat = view.getUint32(28, true);
  if (internalFormat !== GL_COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR && internalFormat !== GL_COMPRESSED_RGBA_ASTC_8x8_KHR)
    return null;
  const width = view.getUint32(36, true),
    height = view.getUint32(40, true),
    depth = view.getUint32(44, true),
    layers = view.getUint32(48, true),
    faces = view.getUint32(52, true),
    levels = Math.max(1, view.getUint32(56, true)),
    kvBytes = view.getUint32(60, true);
  // WebGPU exige des dimensions de base multiples de la taille de bloc (8×8).
  if (width === 0 || height === 0 || width % 8 !== 0 || height % 8 !== 0) return null;
  if (depth > 1 || layers > 1 || faces !== 1) return null;
  let offset = 64 + kvBytes;
  if (offset > bytes.byteLength) return null;
  const mipmaps: { data: Uint8Array; width: number; height: number }[] = [];
  let mipW = width,
    mipH = height;
  for (let level = 0; level < levels; level++) {
    if (offset + 4 > bytes.byteLength) return null;
    const size = view.getUint32(offset, true);
    offset += 4;
    const expected = Math.ceil(mipW / 8) * Math.ceil(mipH / 8) * 16;
    if (size < expected || offset + size > bytes.byteLength) return null;
    mipmaps.push({ data: new Uint8Array(bytes, offset, size), width: mipW, height: mipH });
    offset += size + ((3 - ((size + 3) % 4)) % 4);
    mipW = Math.max(1, mipW >> 1);
    mipH = Math.max(1, mipH >> 1);
  }
  const texture = new THREE.CompressedTexture(mipmaps, width, height, THREE.RGBA_ASTC_8x8_Format);
  texture.minFilter = levels > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/** Essais indépendants : couleurs sRGB du visage (KTX2 4×4 ou ASTC 8×8 natif) et atlas Attribute linéaire des cheveux. */
export class AvatarKtx2 {
  private loader: KTX2Loader | null = null;
  private decoder: Promise<KTX2Loader | null> | null = null;
  private indexes = new Map<string, Promise<Record<string, TextureTwin> | null>>();
  private lifetime = new AbortController();
  private colorMode: AvatarColorMode;
  private get disposed() {
    return this.lifetime.signal.aborted;
  }
  constructor(
    private renderer: THREE.WebGPURenderer,
    private ready: Promise<unknown>,
    colors: boolean | AvatarColorMode = true,
    private hair = false,
  ) {
    this.colorMode = typeof colors === 'boolean' ? (colors ? 'ktx2' : 'off') : colors;
  }

  async load(directory: string, source: Content & { file: string }) {
    if (this.colorMode === 'off') return null;
    if (this.colorMode === 'astc8x8') {
      const astc = await this.readAstc8x8(directory, source);
      if (astc) return astc;
      // Repli automatique sur KTX2 4×4 (BC7/ETC2/ASTC) si le GPU ne supporte pas ASTC ou si le fichier est absent/altéré.
      return this.read(directory, source, false);
    }
    return this.read(directory, source, false);
  }

  async loadHair(directory: string, source: Content & { file: string }) {
    return this.hair ? this.read(directory, source, true) : null;
  }

  private async readAstc8x8(directory: string, source: Content & { file: string }) {
    if (this.disposed || !globalThis.crypto?.subtle) return null;
    const indexKey = `${directory}#astc8x8`;
    let index = this.indexes.get(indexKey);
    if (!index) {
      index = fetch(directory + 'color-astc8x8.v1.json', {
        signal: this.lifetime.signal,
        headers: { Accept: 'application/json' },
      })
        .then(async response => {
          if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
          const entry = await response.json();
          return entry?.model === 'avatar-color-astc8x8-v1' ? (entry.files as Record<string, TextureTwin>) : null;
        })
        .catch(() => null);
      this.indexes.set(indexKey, index);
    }
    try {
      const entry = (await index)?.[source.file];
      if (
        this.disposed ||
        !validContent(entry) ||
        entry.source?.sha256 !== source.sha256 ||
        entry.source.bytes !== source.bytes ||
        !/^(skinColor|eyeColor)\.[\da-f]{12}\.astc8x8\.ktx$/.test(entry.file)
      )
        return null;
      await this.ready;
      if (this.disposed || !this.renderer.hasFeature('texture-compression-astc')) return null;
      const file = await fetch(directory + entry.file, { signal: this.lifetime.signal });
      if (!file.ok || this.disposed) return null;
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength !== entry.bytes) return null;
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      if ([...digest].map(value => value.toString(16).padStart(2, '0')).join('') !== entry.sha256 || this.disposed)
        return null;
      const texture = parseAstc8x8Ktx1(bytes);
      if (!texture) return null;
      texture.userData.avatarKtx2 = entry.file;
      return texture;
    } catch {
      return null;
    }
  }

  private async read(directory: string, source: Content & { file: string }, hair: boolean) {
    if (this.disposed || !globalThis.crypto?.subtle) return null;
    let index = this.indexes.get(directory);
    if (!index) {
      index = fetch(directory + (hair ? 'hair-ktx2.v1.json' : 'color-ktx2.v1.json'), {
        signal: this.lifetime.signal,
        headers: { Accept: 'application/json' },
      })
        .then(async response => {
          if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
          const entry = await response.json();
          return entry?.model === (hair ? 'hair-attribute-ktx2-v1' : 'avatar-color-ktx2-v1')
            ? (entry.files as Record<string, TextureTwin>)
            : null;
        })
        .catch(() => null);
      this.indexes.set(directory, index);
    }
    try {
      const entry = (await index)?.[source.file];
      if (
        this.disposed ||
        !validContent(entry) ||
        entry.source?.sha256 !== source.sha256 ||
        entry.source.bytes !== source.bytes ||
        !(hair ? /^attribute\.[\da-f]{12}\.ktx2$/ : /^(skinColor|eyeColor)\.[\da-f]{12}\.ktx2$/).test(entry.file)
      )
        return null;
      await this.ready;
      const formats = hair
        ? ['texture-compression-astc']
        : ['texture-compression-astc', 'texture-compression-etc2', 'texture-compression-bc'];
      if (this.disposed || !formats.some(name => this.renderer.hasFeature(name))) return null;
      this.decoder ??= this.openDecoder();
      const response = fetch(directory + entry.file, { signal: this.lifetime.signal });
      const [decoder, file] = await Promise.all([this.decoder, response]);
      if (!decoder || !file.ok || this.disposed) return null;
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength !== entry.bytes) return null;
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      if ([...digest].map(value => value.toString(16).padStart(2, '0')).join('') !== entry.sha256 || this.disposed)
        return null;
      const texture = await this.transcode(decoder, bytes);
      if (
        this.disposed ||
        Number(texture.format) === THREE.RGBAFormat ||
        (hair && texture.format !== THREE.RGBA_ASTC_4x4_Format)
      ) {
        texture.dispose();
        return null;
      }
      texture.userData.avatarKtx2 = entry.file;
      return texture;
    } catch {
      return null;
    }
  }

  private transcode(decoder: KTX2Loader, bytes: ArrayBuffer) {
    const signal = this.lifetime.signal;
    return new Promise<THREE.CompressedTexture>((resolve, reject) => {
      signal.throwIfAborted();
      let settled = false;
      const finish = () => {
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
      };
      const fail = (error: unknown) => {
        finish();
        reject(error);
      };
      const abort = () => fail(signal.reason);
      // WorkerPool peut rester en attente si le worker ne démarre pas (CSP ou WebAssembly).
      const timer = setTimeout(() => fail(new Error('Transcodage Basis expiré.')), 10_000);
      signal.addEventListener('abort', abort, { once: true });
      try {
        decoder.parse(
          bytes,
          texture => {
            if (settled) {
              texture.dispose();
              return;
            }
            finish();
            resolve(texture);
          },
          fail,
        );
      } catch (error) {
        fail(error);
      }
    });
  }

  private async openDecoder() {
    const [{ KTX2Loader }, { default: wrapper }, { default: wasm }] = await Promise.all([
      import('three/addons/loaders/KTX2Loader.js'),
      import('three/examples/jsm/libs/basis/basis_transcoder.js?url'),
      import('three/examples/jsm/libs/basis/basis_transcoder.wasm?url'),
    ]);
    if (this.disposed) return null;
    const manager = new THREE.LoadingManager(),
      path = '/__local_basis__/';
    manager.setURLModifier(url => {
      if (url === path + 'basis_transcoder.js') return wrapper;
      if (url === path + 'basis_transcoder.wasm') return wasm;
      throw new Error('Ressource Basis locale inattendue.');
    });
    const loader = new KTX2Loader(manager).setTranscoderPath(path).setWorkerLimit(2).detectSupport(this.renderer);
    try {
      await loader.init();
      if (!this.disposed) return (this.loader = loader);
      return null;
    } finally {
      if (this.loader !== loader) loader.dispose();
    }
  }

  dispose() {
    this.lifetime.abort();
    this.loader?.dispose();
    this.loader = null;
    this.indexes.clear();
  }
}
