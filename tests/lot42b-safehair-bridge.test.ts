import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const CONVERTER = join(REPO_ROOT, 'pipeline', 'safehair', 'convert_safehair.py');

interface ParsedHairFile {
  signature: string;
  hairCount: number;
  pointCount: number;
  flags: number;
  defaultSegments: number;
  defaultThickness: number;
  defaultColor: [number, number, number];
  expectedBytes: number;
  actualBytes: number;
}

interface GltfAccessor {
  bufferView: number;
  componentType: number;
  count: number;
  type: string;
  min?: number[];
  max?: number[];
}

interface GltfBufferView {
  buffer: number;
  byteOffset: number;
  byteLength: number;
  target?: number;
}

interface GltfDocument {
  asset: { version: string; generator?: string };
  nodes: { name?: string; mesh?: number; scale?: number[] }[];
  meshes: {
    name?: string;
    primitives: {
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
      mode?: number;
    }[];
  }[];
  accessors: GltfAccessor[];
  bufferViews: GltfBufferView[];
  buffers: { byteLength: number }[];
}

interface ParsedGlb {
  magic: string;
  version: number;
  totalLength: number;
  json: GltfDocument;
  bin: Buffer;
}

interface DecodedPng {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  rgba: Uint8Array;
}

interface BridgeManifest {
  schemaVersion: number;
  model: string;
  name: string;
  source: {
    format: string;
    unitsDetected: string;
    strands: number;
    points: number;
    hasGuideFamilies: boolean;
    hasHairColor: boolean;
  };
  recalibration: {
    target: string;
    unitScaleToCm: number;
    fitScale: number;
    pointsClamped: number;
    clearanceCm: number;
  };
  geometry: {
    cards: number;
    segmentsPerCard: number;
    vertices: number;
    triangles: number;
    nodeScale: [number, number, number];
  };
  boundsMetaHumanCm: {
    strands: { min: [number, number, number]; max: [number, number, number] };
    glbCards: { min: [number, number, number]; max: [number, number, number] };
  };
  dominantColor: {
    rgb: [number, number, number];
    hex: string;
    suggestedHairTint: string;
  };
}

function parseHairBinary(path: string): ParsedHairFile {
  const buf = readFileSync(path);
  expect(buf.byteLength).toBeGreaterThanOrEqual(128);
  const signature = buf.subarray(0, 4).toString('ascii');
  const hairCount = buf.readUInt32LE(4);
  const pointCount = buf.readUInt32LE(8);
  const flags = buf.readUInt32LE(12);
  const defaultSegments = buf.readUInt32LE(16);
  const defaultThickness = buf.readFloatLE(20);
  const defaultColor: [number, number, number] = [buf.readFloatLE(28), buf.readFloatLE(32), buf.readFloatLE(36)];

  let expectedBytes = 128;
  if ((flags & 0x01) !== 0) {
    let sumPoints = 0;
    for (let i = 0; i < hairCount; i++) sumPoints += buf.readUInt16LE(128 + i * 2) + 1;
    expect(sumPoints).toBe(pointCount);
    expectedBytes += hairCount * 2;
  } else {
    expect(hairCount * (defaultSegments + 1)).toBe(pointCount);
  }
  if ((flags & 0x02) !== 0) expectedBytes += pointCount * 3 * 4;
  if ((flags & 0x04) !== 0) expectedBytes += pointCount * 4;
  if ((flags & 0x08) !== 0) expectedBytes += pointCount * 4;
  if ((flags & 0x10) !== 0) expectedBytes += pointCount * 3 * 4;

  return {
    signature,
    hairCount,
    pointCount,
    flags,
    defaultSegments,
    defaultThickness,
    defaultColor,
    expectedBytes,
    actualBytes: buf.byteLength,
  };
}

function parseGlbBinary(path: string): ParsedGlb {
  const buf = readFileSync(path);
  expect(buf.byteLength).toBeGreaterThanOrEqual(28);
  const magic = buf.subarray(0, 4).toString('ascii');
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  expect(totalLength).toBe(buf.byteLength);

  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  expect(jsonType).toBe(0x4e4f534a); // "JSON"
  const jsonText = buf
    .subarray(20, 20 + jsonLen)
    .toString('utf8')
    .trim();
  const json = JSON.parse(jsonText) as GltfDocument;

  const binHeaderOffset = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binHeaderOffset);
  const binType = buf.readUInt32LE(binHeaderOffset + 4);
  expect(binType).toBe(0x004e4942); // "BIN\0"
  const bin = buf.subarray(binHeaderOffset + 8, binHeaderOffset + 8 + binLen);

  return { magic, version, totalLength, json, bin };
}

function decodePngRgba(path: string): DecodedPng {
  const buf = readFileSync(path);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) expect(buf[i]).toBe(sig[i]);

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= buf.byteLength) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  expect(width).toBeGreaterThan(0);
  expect(height).toBeGreaterThan(0);
  expect(bitDepth).toBe(8);
  expect(colorType).toBe(6);

  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = width * 4;
  expect(raw.byteLength).toBe((stride + 1) * height);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    expect(filter).toBe(0);
    rgba.set(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), y * stride);
  }
  return { width, height, bitDepth, colorType, rgba };
}

function assertBoundsInsideAdaHeadCm(min: readonly number[], max: readonly number[]) {
  expect(min.length).toBe(3);
  expect(max.length).toBe(3);
  const [minX, minY, minZ] = min as [number, number, number];
  const [maxX, maxY, maxZ] = max as [number, number, number];
  expect(minX).toBeGreaterThan(-22);
  expect(maxX).toBeLessThan(22);
  expect(minY).toBeGreaterThan(125);
  expect(maxY).toBeGreaterThan(168);
  expect(maxY).toBeLessThan(182);
  expect(minZ).toBeGreaterThan(-22);
  expect(maxZ).toBeLessThan(22);
  expect(maxX - minX).toBeGreaterThan(12);
  expect(maxY - minY).toBeGreaterThan(10);
}

describe('Lot 42b — Pipeline hors ligne SAFE-Hair -> Makeup Lab 3D', () => {
  const tempDirs: string[] = [];

  function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('génère en mode --demo des sorties .hair, .glb glTF 2.0, PNG linéaires et manifeste valides', () => {
    const outDir = makeTempDir('lot42b-demo-');
    const stdout = execFileSync(
      'python3',
      [
        CONVERTER,
        '--demo',
        '--out-dir',
        outDir,
        '--name',
        'demo-curls',
        '--max-cards',
        '128',
        '--segments',
        '10',
        '--tex-size',
        '256',
      ],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );

    const summary = JSON.parse(stdout.trim()) as { ok: boolean; cards: number; triangles: number };
    expect(summary.ok).toBe(true);
    expect(summary.cards).toBeGreaterThan(0);
    expect(summary.cards).toBeLessThanOrEqual(128);
    expect(summary.triangles).toBe(summary.cards * 10 * 2);

    // 1. Validité binaire du .hair (en-tête HAIR, compteurs et taille)
    const hair = parseHairBinary(join(outDir, 'demo-curls.hair'));
    expect(hair.signature).toBe('HAIR');
    expect(hair.hairCount).toBe(480);
    expect(hair.pointCount).toBe(480 * 20);
    expect((hair.flags & 0x02) !== 0).toBe(true);
    expect(hair.actualBytes).toBe(hair.expectedBytes);

    // 2. Validité binaire glTF 2.0 du .glb + bornes MetaHuman `ada`
    const glb = parseGlbBinary(join(outDir, 'demo-curls.glb'));
    expect(glb.magic).toBe('glTF');
    expect(glb.version).toBe(2);
    expect(glb.json.asset.version).toBe('2.0');
    expect(glb.json.nodes[0]?.scale).toEqual([0.01, 0.01, 0.01]);

    const prim = glb.json.meshes[0]?.primitives[0];
    expect(prim).toBeDefined();
    expect(prim?.attributes.POSITION).toBeDefined();
    expect(prim?.attributes.NORMAL).toBeDefined();
    expect(prim?.attributes.TEXCOORD_0).toBeDefined();
    expect(prim?.attributes.TANGENT).toBeDefined();
    expect(prim?.indices).toBeDefined();

    const posAcc = glb.json.accessors[prim!.attributes.POSITION!]!;
    const normAcc = glb.json.accessors[prim!.attributes.NORMAL!]!;
    const uvAcc = glb.json.accessors[prim!.attributes.TEXCOORD_0!]!;
    const tangAcc = glb.json.accessors[prim!.attributes.TANGENT!]!;
    const idxAcc = glb.json.accessors[prim!.indices!]!;

    expect(posAcc.type).toBe('VEC3');
    expect(normAcc.type).toBe('VEC3');
    expect(uvAcc.type).toBe('VEC2');
    expect(tangAcc.type).toBe('VEC4');
    expect(posAcc.count).toBe(normAcc.count);
    expect(posAcc.count).toBe(uvAcc.count);
    expect(posAcc.count).toBe(tangAcc.count);
    expect(idxAcc.count % 3).toBe(0);
    expect(idxAcc.count / 3).toBe(summary.triangles);

    // Vérifie que tous les indices sont dans [0, vertexCount - 1]
    const idxView = glb.json.bufferViews[idxAcc.bufferView]!;
    const idxSlice = glb.bin.subarray(idxView.byteOffset, idxView.byteOffset + idxView.byteLength);
    for (let i = 0; i < idxAcc.count; i++) {
      const value = idxAcc.componentType === 5123 ? idxSlice.readUInt16LE(i * 2) : idxSlice.readUInt32LE(i * 4);
      expect(value).toBeLessThan(posAcc.count);
    }

    // Vérifie que la tangente VEC4 est unitaire avec w = +1
    const tangView = glb.json.bufferViews[tangAcc.bufferView]!;
    const tangSlice = glb.bin.subarray(tangView.byteOffset, tangView.byteOffset + tangView.byteLength);
    for (let i = 0; i < Math.min(tangAcc.count, 100); i++) {
      const tx = tangSlice.readFloatLE(i * 16);
      const ty = tangSlice.readFloatLE(i * 16 + 4);
      const tz = tangSlice.readFloatLE(i * 16 + 8);
      const tw = tangSlice.readFloatLE(i * 16 + 12);
      expect(Math.hypot(tx, ty, tz)).toBeCloseTo(1, 3);
      expect(tw).toBe(1);
    }

    // Boîte englobante dans le volume de la tête MetaHuman `ada` (cm)
    expect(posAcc.min).toBeDefined();
    expect(posAcc.max).toBeDefined();
    assertBoundsInsideAdaHeadCm(posAcc.min!, posAcc.max!);

    // 3. Validité des PNG `*-attribute.png` et `*-tangent.png`
    const attrPng = decodePngRgba(join(outDir, 'demo-curls-attribute.png'));
    expect(attrPng.width).toBe(256);
    expect(attrPng.height).toBe(256);
    let maxCov = 0;
    let coveredPixels = 0;
    let minG = 255;
    let maxG = 0;
    const seeds = new Set<number>();
    for (let i = 0; i < attrPng.rgba.length; i += 4) {
      const r = attrPng.rgba[i]!;
      const g = attrPng.rgba[i + 1]!;
      const b = attrPng.rgba[i + 2]!;
      const a = attrPng.rgba[i + 3]!;
      expect(a).toBe(255);
      if (r > maxCov) maxCov = r;
      if (r > 20) coveredPixels++;
      if (g < minG) minG = g;
      if (g > maxG) maxG = g;
      if (r > 128) seeds.add(b);
    }
    expect(maxCov).toBeGreaterThan(200);
    expect(coveredPixels).toBeGreaterThan(256 * 256 * 0.15);
    expect(maxG - minG).toBeGreaterThan(40);
    expect(seeds.size).toBeGreaterThan(10);

    const tangPng = decodePngRgba(join(outDir, 'demo-curls-tangent.png'));
    expect(tangPng.width).toBe(256);
    expect(tangPng.height).toBe(256);
    let minTR = 255;
    let maxTR = 0;
    let sumTG = 0;
    for (let i = 0; i < tangPng.rgba.length; i += 4) {
      const r = tangPng.rgba[i]!;
      const g = tangPng.rgba[i + 1]!;
      if (r < minTR) minTR = r;
      if (r > maxTR) maxTR = r;
      sumTG += g;
    }
    expect(maxTR - minTR).toBeGreaterThan(15);
    // G inversé pour glTF V : fibres le long de +V -> G proche de 0
    expect(sumTG / (256 * 256)).toBeLessThan(40);
    // A = racine (0) en haut (y = 0) -> pointe (255) en bas (y = height - 1)
    expect(tangPng.rgba[3]).toBe(0);
    expect(tangPng.rgba[(256 * 255 + 128) * 4 + 3]).toBe(255);

    // 4. Manifeste JSON complet
    const manifest = JSON.parse(readFileSync(join(outDir, 'demo-curls-manifest.json'), 'utf8')) as BridgeManifest;
    expect(manifest.model).toBe('safehair-bridge-v1');
    expect(manifest.recalibration.target).toBe('ada');
    expect(manifest.source.hasGuideFamilies).toBe(true);
    expect(manifest.dominantColor.hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('effectue un roundtrip propre en entrée .hair déjà recalé MetaHuman', () => {
    const dirA = makeTempDir('lot42b-rt-src-');
    const dirB = makeTempDir('lot42b-rt-dst-');

    execFileSync(
      'python3',
      [
        CONVERTER,
        '--demo',
        '--out-dir',
        dirA,
        '--name',
        'source-groom',
        '--demo-strands',
        '180',
        '--max-cards',
        '64',
        '--segments',
        '8',
        '--tex-size',
        '128',
      ],
      { cwd: REPO_ROOT },
    );

    execFileSync(
      'python3',
      [
        CONVERTER,
        '--input',
        join(dirA, 'source-groom.hair'),
        '--out-dir',
        dirB,
        '--name',
        'roundtrip-groom',
        '--max-cards',
        '64',
        '--segments',
        '8',
        '--tex-size',
        '128',
      ],
      { cwd: REPO_ROOT },
    );

    const hairOut = parseHairBinary(join(dirB, 'roundtrip-groom.hair'));
    expect(hairOut.signature).toBe('HAIR');
    expect(hairOut.hairCount).toBe(180);
    expect(hairOut.actualBytes).toBe(hairOut.expectedBytes);

    const glbOut = parseGlbBinary(join(dirB, 'roundtrip-groom.glb'));
    const posAcc = glbOut.json.accessors[glbOut.json.meshes[0]!.primitives[0]!.attributes.POSITION!]!;
    assertBoundsInsideAdaHeadCm(posAcc.min!, posAcc.max!);

    const manifest = JSON.parse(readFileSync(join(dirB, 'roundtrip-groom-manifest.json'), 'utf8')) as BridgeManifest;
    expect(manifest.source.format).toBe('hair');
    expect(manifest.source.unitsDetected).toBe('cm');
    expect(manifest.recalibration.fitScale).toBe(1);
    expect(manifest.geometry.cards).toBeGreaterThan(0);
    expect(manifest.geometry.cards).toBeLessThanOrEqual(64);
  });

  it('convertit un archive .npz SAFE-Hair (mm USC + guide_families + scalp_uv + hair_color)', () => {
    const workDir = makeTempDir('lot42b-npz-');
    const npzPath = join(workDir, 'synthetic_safehair.npz');
    const outDir = join(workDir, 'out');

    // Génère un .npz standard (format NPY v1.0 dans ZIP, compatible avec ou sans NumPy)
    execFileSync(
      'python3',
      [
        '-c',
        `
import math, struct, sys, zipfile
out_path = sys.argv[1]

def make_npy(shape, descr, fmt, values):
    hdr = f"{{'descr': '{descr}', 'fortran_order': False, 'shape': {shape!r}, }}".encode('latin1')
    pad = 16 - ((10 + len(hdr) + 1) % 16)
    hdr_padded = hdr + b' ' * pad + b'\\n'
    return b'\\x93NUMPY\\x01\\x00' + struct.pack('<H', len(hdr_padded)) + hdr_padded + struct.pack(fmt, *values)

n_strands, n_pts = 96, 12
pts, families, follicles, scalp_uv = [], [], [], []
for s in range(n_strands):
    fam = s // 4
    az = (s / n_strands) * math.tau - math.pi
    pol = 0.25 + 0.95 * ((s % 8) / 7.0)
    if abs(az) < 0.7 and pol > 0.65:
        pol = 0.55
    nx, ny, nz = math.sin(pol) * math.sin(az), math.cos(pol), math.sin(pol) * math.cos(az)
    rx, ry, rz = nx * 82.0, 1700.0 + ny * 88.0, nz * 94.0
    for k in range(n_pts):
        t = k / (n_pts - 1)
        pts.extend((rx + nx * 16.0 * t, ry - 150.0 * t, rz + nz * 16.0 * t))
    families.append(fam)
    follicles.append(s)
    scalp_uv.extend(((az + math.pi) / math.tau, pol / math.pi))

with zipfile.ZipFile(out_path, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
    zf.writestr('points.npy', make_npy((n_strands, n_pts, 3), '<f4', f'<{len(pts)}f', pts))
    zf.writestr('guide_families.npy', make_npy((n_strands,), '<i4', f'<{n_strands}i', families))
    zf.writestr('follicle_ids.npy', make_npy((n_strands,), '<i4', f'<{n_strands}i', follicles))
    zf.writestr('scalp_uv.npy', make_npy((n_strands, 2), '<f4', f'<{len(scalp_uv)}f', scalp_uv))
    zf.writestr('hair_color.npy', make_npy((3,), '<f4', '<3f', (0.54, 0.21, 0.11)))
`,
        npzPath,
      ],
      { cwd: REPO_ROOT },
    );

    execFileSync(
      'python3',
      [
        CONVERTER,
        '--input',
        npzPath,
        '--out-dir',
        outDir,
        '--name',
        'auburn-npz',
        '--max-cards',
        '48',
        '--segments',
        '8',
        '--tex-size',
        '128',
      ],
      { cwd: REPO_ROOT },
    );

    const hair = parseHairBinary(join(outDir, 'auburn-npz.hair'));
    expect(hair.signature).toBe('HAIR');
    expect(hair.hairCount).toBe(96);
    expect(hair.pointCount).toBe(96 * 12);
    expect(hair.actualBytes).toBe(hair.expectedBytes);

    const glb = parseGlbBinary(join(outDir, 'auburn-npz.glb'));
    expect(glb.magic).toBe('glTF');
    expect(glb.version).toBe(2);
    const posAcc = glb.json.accessors[glb.json.meshes[0]!.primitives[0]!.attributes.POSITION!]!;
    assertBoundsInsideAdaHeadCm(posAcc.min!, posAcc.max!);

    const manifest = JSON.parse(readFileSync(join(outDir, 'auburn-npz-manifest.json'), 'utf8')) as BridgeManifest;
    expect(manifest.source.format).toBe('npz');
    expect(manifest.source.unitsDetected).toBe('mm');
    expect(manifest.source.hasGuideFamilies).toBe(true);
    expect(manifest.source.hasHairColor).toBe(true);
    expect(manifest.recalibration.unitScaleToCm).toBe(0.1);
    expect(manifest.dominantColor.suggestedHairTint).toBe('auburn');
  });

  it('strand-cards-v1 : une carte par mèche réelle, sommet du crâne couvert', () => {
    const outDir = makeTempDir('lot42b-strands-');
    const run = (layout: string, name: string) =>
      JSON.parse(
        execFileSync(
          'python3',
          [
            CONVERTER,
            '--demo',
            '--out-dir',
            outDir,
            '--name',
            name,
            '--max-cards',
            '200',
            '--segments',
            '8',
            '--tex-size',
            '64',
            '--card-layout',
            layout,
          ],
          { cwd: REPO_ROOT, encoding: 'utf8' },
        ).trim(),
      ) as { ok: boolean; cards: number; triangles: number };
    const strands = run('strands', 'demo-strands');
    expect(strands.ok).toBe(true);
    expect(strands.cards).toBe(200);
    expect(strands.triangles).toBe(200 * 8 * 2);
    const manifest = JSON.parse(readFileSync(join(outDir, 'demo-strands-manifest.json'), 'utf8')) as {
      geometry: { cardLayout: string };
    };
    expect(manifest.geometry.cardLayout).toBe('strand-cards-v1');
    run('families', 'demo-families');
    const historical = JSON.parse(readFileSync(join(outDir, 'demo-families-manifest.json'), 'utf8')) as {
      geometry: { cardLayout: string };
    };
    expect(historical.geometry.cardLayout).toBe('family-cards-v1');
  });

  it('--max-drop-cm coupe les mèches sous le seuil et garde les racines', () => {
    const outDir = makeTempDir('lot42b-drop-');
    const run = (name: string, extra: string[]) => {
      execFileSync(
        'python3',
        [CONVERTER, '--demo', '--out-dir', outDir, '--name', name, '--max-cards', '120', '--tex-size', '64', ...extra],
        { cwd: REPO_ROOT, encoding: 'utf8' },
      );
      return JSON.parse(readFileSync(join(outDir, `${name}-manifest.json`), 'utf8')) as {
        source: { strands: number };
        recalibration: { headCenterCm: number[]; maxDropCm: number | null };
        boundsMetaHumanCm: { strands: { min: number[] } };
      };
    };
    const full = run('demo-full', []);
    const cut = run('demo-cut', ['--max-drop-cm', '8']);
    expect(full.recalibration.maxDropCm).toBeNull();
    expect(cut.recalibration.maxDropCm).toBe(8);
    const floor = cut.recalibration.headCenterCm[1]! - 8 - 1;
    expect(full.boundsMetaHumanCm.strands.min[1]!).toBeLessThan(floor);
    expect(cut.boundsMetaHumanCm.strands.min[1]!).toBeGreaterThanOrEqual(floor - 1e-3);
  });
});
