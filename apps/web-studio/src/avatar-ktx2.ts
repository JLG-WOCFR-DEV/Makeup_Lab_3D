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

/** Deux essais indépendants : couleurs sRGB du visage et atlas Attribute linéaire des cheveux. */
export class AvatarKtx2 {
  private loader: KTX2Loader | null = null;
  private decoder: Promise<KTX2Loader | null> | null = null;
  private indexes = new Map<string, Promise<Record<string, TextureTwin> | null>>();
  private lifetime = new AbortController();
  private get disposed() {
    return this.lifetime.signal.aborted;
  }
  constructor(
    private renderer: THREE.WebGPURenderer,
    private ready: Promise<unknown>,
    private colors = true,
    private hair = false,
  ) {}

  async load(directory: string, source: Content & { file: string }) {
    return this.colors ? this.read(directory, source, false) : null;
  }

  async loadHair(directory: string, source: Content & { file: string }) {
    return this.hair ? this.read(directory, source, true) : null;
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
