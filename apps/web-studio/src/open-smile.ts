import type { SurfaceEntry } from './face-motion-rig';

/**
 * open-smile-v2 : sourire à dents visibles, cuit depuis le rig Epic local par `scripts/prepare-open-smile.mjs`, avec un
 * réglage par visage qui garde la gencive cachée. Rangé à la suite des seize canaux de `face-motion-v1`, qui ne changent
 * pas. Facultatif : sans lui, ou s'il est illisible, le visage garde ses autres mouvements. Il arrive avec eux, car un
 * canal ajouté plus tard recompilerait toute la peau.
 */
export interface OpenSmile {
  surfaces: SurfaceEntry[];
  bytes: number;
}
export interface OpenSmileFile {
  model: string;
  geometrySha256: string;
  sha256: string;
  bytes: number;
  step: number;
  surfaces: SurfaceEntry[];
  encoding: string;
  data: string;
}

/** Plans d'octets → indices et écarts, dans la disposition que lit `FaceMotionRig`. */
export function unpackOpenSmile(file: Pick<OpenSmileFile, 'step' | 'surfaces'>, packed: ArrayBuffer): OpenSmile {
  let bytes = 0;
  const surfaces = file.surfaces.map(surface => ({
    ...surface,
    channels: surface.channels.map(entry => {
      const { count } = entry,
        buffer = new ArrayBuffer(count * 16),
        ids = new Uint32Array(buffer, 0, count),
        values = new Int16Array(buffer, count * 4, count * 6),
        gaps = new Uint16Array(packed, entry.indices, count),
        planes = new Uint8Array(packed, entry.deltas, count * 12);
      for (let i = 0, id = 0; i < count; i++) {
        ids[i] = id += gaps[i]!;
        if (id >= surface.vertices) throw new Error('Sourire : sommet hors du maillage.');
        for (let c = 0; c < 6; c++) {
          const coded = (planes[c * 2 * count + i]! << 8) | planes[(c * 2 + 1) * count + i]!;
          values[i * 6 + c] = Math.max(-32767, Math.min(32767, (coded - 32768) * file.step));
        }
      }
      bytes += buffer.byteLength;
      return { ...entry, channel: 'openSmile' as const, indices: 0, deltas: count * 4, buffer };
    }),
  }));
  return { surfaces, bytes };
}

export async function loadOpenSmile(directory: string, geometrySha256: string): Promise<OpenSmile | null> {
  try {
    const response = await fetch(directory + 'open-smile-v2.json');
    // Le serveur de développement rend la page HTML (200) pour un fichier absent.
    if (!response.ok || response.headers.get('content-type')?.includes('html')) return null;
    const file = (await response.json()) as OpenSmileFile;
    if (
      file.model !== 'open-smile-v2' ||
      file.geometrySha256 !== geometrySha256 ||
      file.encoding !== 'planes-gzip-base64'
    )
      return null;
    const packed = Uint8Array.from(atob(file.data), c => c.charCodeAt(0)),
      bytes = await new Response(
        new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')),
      ).arrayBuffer(),
      hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
        .map(n => n.toString(16).padStart(2, '0'))
        .join('');
    return bytes.byteLength === file.bytes && hash === file.sha256 ? unpackOpenSmile(file, bytes) : null;
  } catch {
    return null;
  }
}
