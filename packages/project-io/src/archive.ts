import { zipSync } from 'fflate';
import { densityResolution } from '../../paint-engine/src/density';
import { MASK_VERSIONS, isMaskVersion, regionCode } from '../../face-canonical/src/model';
import { hasPickup, studyCapacity } from '../../domain/src';
import { type MakeupLook } from '../../domain/src';
import { parseLook } from '../../domain/src/parse-look';
import { validateCheckpoint, type PaintCheckpoint } from '../../paint-engine/src/checkpoint';
import type { PaintLayout } from '../../paint-engine/src/layout';
import { TOOL_CHANNELS } from '../../paint-engine/src/pickup';
import { MAX_PROJECT_BYTES, projectByteLimit, unzipProject } from './zip';
import { parseFaceProfile, type FaceProfile } from '../../domain/src/face-profile';

export interface MakeupProject {
  look: MakeupLook;
  checkpoint: PaintCheckpoint;
  maskSha256: string;
  faceProfile?: FaceProfile;
}
export type OpenedProject = {
  look: MakeupLook;
  checkpoint?: PaintCheckpoint;
  maskSha256?: string;
  faceProfile?: FaceProfile;
};
export { MAX_PROJECT_BYTES } from './zip';
const names = ['look.json', 'paint.json', 'paint.bin'] as const;
const encoder = new TextEncoder(),
  decoder = new TextDecoder('utf-8', { fatal: true });
const hashPattern = /^[a-f0-9]{64}$/;
export async function sha256(bytes: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice().buffer)), b =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Manifeste de projet invalide.');
  return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, expected: string[]) {
  if (Object.keys(value).sort().join('|') !== [...expected].sort().join('|'))
    throw new Error('Structure de projet inconnue.');
}
const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value));
function encodeFields(checkpoint: PaintCheckpoint) {
  const fields = [checkpoint.scalar, checkpoint.material, ...(checkpoint.brush ? [checkpoint.brush.values] : [])];
  const bytes = new Uint8Array(fields.reduce((sum, field) => sum + field.length, 0) * 4),
    view = new DataView(bytes.buffer);
  let at = 0;
  for (const field of fields)
    for (const value of field) {
      view.setFloat32(at, value, true);
      at += 4;
    }
  return bytes;
}

/** No mesh, image or camera frame is included. Float32 values retain every bit. */
export async function encodeProject(project: MakeupProject) {
  const look = parseLook(JSON.stringify(project.look)),
    checkpoint = project.checkpoint;
  validateCheckpoint(checkpoint, look);
  if (checkpoint.layout.size !== look.atlas.width || !hashPattern.test(project.maskSha256))
    throw new Error('Atlas de projet incompatible.');
  const data = {
    'look.json': jsonBytes(look),
    'paint.json': jsonBytes({
      format: checkpoint.format,
      layout: checkpoint.layout,
      tick: checkpoint.tick,
      strokeCount: checkpoint.strokeCount,
      maskSha256: project.maskSha256,
      channels: ['legacy', 'pigment', 'binder', 'vehicle', 'vehicle+released'],
      encoding: 'float32-le',
      ...(checkpoint.brush
        ? {
            brush: {
              model: checkpoint.brush.model,
              productIds: checkpoint.brush.productIds,
              cleanCount: checkpoint.brush.cleanCount,
              channels: TOOL_CHANNELS,
            },
          }
        : {}),
    }),
    'paint.bin': encodeFields(checkpoint),
  };
  const files = Object.fromEntries(
    await Promise.all(names.map(async path => [path, { bytes: data[path].length, sha256: await sha256(data[path]) }])),
  );
  const manifest = jsonBytes(
    project.faceProfile
      ? { format: 'makeup-project-v2', files, faceProfile: parseFaceProfile(project.faceProfile) }
      : { format: 'makeup-project-v1', files },
  );
  const limit = projectByteLimit(look),
    tooLarge = `Projet trop volumineux (${limit / 1024 / 1024} Mio maximum).`;
  if (Object.values(data).reduce((sum, bytes) => sum + bytes.length, manifest.length) > limit)
    throw new Error(tooLarge);
  // Store fields without recompression: predictable work and no additional rounding.
  const archive = zipSync(
    { 'manifest.json': manifest, ...data },
    { level: 0, mtime: new Date('1980-01-01T00:00:00Z') },
  );
  if (archive.length > limit) throw new Error(tooLarge);
  return archive;
}

export async function decodeProject(bytes: Uint8Array): Promise<MakeupProject> {
  if (bytes.length > MAX_PROJECT_BYTES || bytes.length < 22)
    throw new Error('Taille de projet invalide (96 Mio maximum).');
  let files: Record<string, Uint8Array>;
  try {
    files = await unzipProject(bytes);
  } catch (error) {
    throw new Error(`Archive .makeup illisible : ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!files['manifest.json']) throw new Error('Archive .makeup incomplète.');
  const manifest = object(JSON.parse(decoder.decode(files['manifest.json'])));
  const withFace = manifest.format === 'makeup-project-v2';
  keys(manifest, ['format', 'files', ...(withFace ? ['faceProfile'] : [])]);
  if (manifest.format !== 'makeup-project-v1' && !withFace) throw new Error('Version d’archive inconnue.');
  const faceProfile = withFace ? parseFaceProfile(manifest.faceProfile) : undefined;
  const references = object(manifest.files);
  keys(references, [...names]);
  for (const path of names) {
    const reference = object(references[path]);
    keys(reference, ['bytes', 'sha256']);
    const file = files[path];
    if (
      !file ||
      reference.bytes !== file.length ||
      typeof reference.sha256 !== 'string' ||
      !hashPattern.test(reference.sha256) ||
      reference.sha256 !== (await sha256(file))
    )
      throw new Error(`Intégrité du fichier ${path} incorrecte.`);
  }
  const look = parseLook(decoder.decode(files['look.json']!));
  const limit = projectByteLimit(look);
  if (bytes.length > limit || Object.values(files).reduce((sum, file) => sum + file.length, 0) > limit)
    throw new Error(`Projet trop volumineux (${limit / 1024 / 1024} Mio maximum).`);
  const descriptor = object(JSON.parse(decoder.decode(files['paint.json']!)));
  const withBrush = descriptor.format === 'paint-f32-v2';
  keys(descriptor, [
    'format',
    'layout',
    'tick',
    'strokeCount',
    'maskSha256',
    'channels',
    'encoding',
    ...(withBrush ? ['brush'] : []),
  ]);
  if (
    descriptor.encoding !== 'float32-le' ||
    (descriptor.format !== 'paint-f32-v1' && !withBrush) ||
    typeof descriptor.tick !== 'number' ||
    !Number.isSafeInteger(descriptor.tick) ||
    typeof descriptor.strokeCount !== 'number' ||
    !Number.isSafeInteger(descriptor.strokeCount) ||
    JSON.stringify(descriptor.channels) !==
      JSON.stringify(['legacy', 'pigment', 'binder', 'vehicle', 'vehicle+released']) ||
    typeof descriptor.maskSha256 !== 'string' ||
    !hashPattern.test(descriptor.maskSha256)
  )
    throw new Error('Encodage de checkpoint inconnu.');
  let brush: PaintCheckpoint['brush'];
  if (withBrush) {
    const source = object(descriptor.brush);
    keys(source, ['model', 'productIds', 'cleanCount', 'channels']);
    if (
      !hasPickup(look) ||
      source.model !== 'brush-pickup-v1' ||
      JSON.stringify(source.productIds) !== JSON.stringify(look.products.map(product => product.id)) ||
      source.cleanCount !== look.toolCleanEvents.length ||
      JSON.stringify(source.channels) !== JSON.stringify(TOOL_CHANNELS)
    )
      throw new Error('Encodage de réserve inconnu.');
    brush = {
      model: 'brush-pickup-v1',
      productIds: look.products.map(product => product.id),
      cleanCount: look.toolCleanEvents.length,
      values: new Float32Array(look.products.length * 8),
    };
  }
  const layout = object(descriptor.layout);
  keys(layout, ['tiles', 'count', 'size']);
  if (
    !Number.isSafeInteger(layout.count) ||
    Number(layout.count) < 1 ||
    Number(layout.count) > studyCapacity(look).cells ||
    layout.size !== look.atlas.width ||
    !Array.isArray(layout.tiles) ||
    layout.tiles.length !== look.layers.length
  )
    throw new Error('Disposition de checkpoint invalide.');
  // Region codes are global; a mask version only uses its first codes (4 in p0-polygons-v1, 7 in p1-regions-v2).
  const maskVersion = isMaskVersion(look.atlas.regionMaskVersion) ? look.atlas.regionMaskVersion : 'p0-polygons-v1';
  const maxRegionCode = MASK_VERSIONS[maskVersion].regions.length;
  let offset = 0;
  for (let i = 0; i < layout.tiles.length; i++) {
    // atlas-density-v1 stores a layer at its region's resolution; the tile then names it and is bounded by it.
    const resolution = densityResolution(look, Number(layout.size), look.layers[i]!.region);
    const dense = resolution !== layout.size;
    const tile = object(layout.tiles[i]);
    keys(tile, ['id', 'regionCode', 'x', 'y', 'width', 'height', 'offset', ...(dense ? ['resolution'] : [])]);
    if (
      tile.id !== look.layers[i]!.id ||
      tile.offset !== offset ||
      (dense && tile.resolution !== resolution) ||
      !['regionCode', 'x', 'y', 'width', 'height'].every(key => Number.isSafeInteger(tile[key])) ||
      tile.regionCode !== regionCode(look.layers[i]!.region) ||
      Number(tile.regionCode) > maxRegionCode ||
      Number(tile.x) < 0 ||
      Number(tile.y) < 0 ||
      Number(tile.width) < 1 ||
      Number(tile.height) < 1 ||
      Number(tile.x) + Number(tile.width) > resolution ||
      Number(tile.y) + Number(tile.height) > resolution
    )
      throw new Error('Tuile de checkpoint invalide.');
    offset += Number(tile.width) * Number(tile.height);
  }
  if (
    Math.max(1, offset) !== layout.count ||
    files['paint.bin']!.length !== Number(layout.count) * 20 + (brush?.values.byteLength ?? 0)
  )
    throw new Error('Taille du checkpoint incohérente.');
  const data = files['paint.bin']!,
    view = new DataView(data.buffer, data.byteOffset, data.byteLength),
    count = Number(layout.count);
  const scalar = new Float32Array(count),
    material = new Float32Array(count * 4);
  let at = 0;
  for (const field of [scalar, material, ...(brush ? [brush.values] : [])])
    for (let i = 0; i < field.length; i++) {
      field[i] = view.getFloat32(at, true);
      at += 4;
    }
  const checkpoint: PaintCheckpoint = {
    format: withBrush ? 'paint-f32-v2' : 'paint-f32-v1',
    layout: layout as unknown as PaintLayout,
    tick: Number(descriptor.tick),
    strokeCount: Number(descriptor.strokeCount),
    scalar,
    material,
    ...(brush ? { brush } : {}),
  };
  validateCheckpoint(checkpoint, look);
  return { look, checkpoint, maskSha256: descriptor.maskSha256, ...(faceProfile ? { faceProfile } : {}) };
}

export async function openProject(bytes: Uint8Array): Promise<OpenedProject> {
  if (bytes.length > MAX_PROJECT_BYTES) throw new Error('Le fichier dépasse 96 Mio.');
  return bytes[0] === 0x50 && bytes[1] === 0x4b ? decodeProject(bytes) : { look: parseLook(decoder.decode(bytes)) };
}
