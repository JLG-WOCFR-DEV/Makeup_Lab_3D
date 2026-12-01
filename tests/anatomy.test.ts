import { readFileSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FACE_CONTROLS, neutralFaceProfile } from '../packages/domain/src/face-profile';
import { landmarkUV, parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import type { FaceRegion } from '../packages/domain/src';
import { ATLAS_DENSITY_V1 } from '../packages/paint-engine/src/density';
import {
  FACE_IDS,
  PAINTED,
  densityJoints,
  lipBorder,
  loadFace,
  measureRegions,
  seamProfile,
  seams,
  uv1Signature,
  type LoadedFace,
} from './anatomy-metrics';

// Recette anatomique (benchmarks/2026-11-06-anatomie-rapport.md). ANATOMY_REPORT=<file.json> writes the measures.
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v2');
const resolution = (region: FaceRegion) => {
  if (!(region in ATLAS_DENSITY_V1.scale)) throw new Error(`Région ${region} absente de la recette v1.`);
  return 1024 * ATLAS_DENSITY_V1.scale[region as keyof typeof ATLAS_DENSITY_V1.scale];
};
const report: Record<string, unknown> = {
  date: new Date().toISOString(),
  mask: 'p1-regions-v2',
  density: ATLAS_DENSITY_V1.model,
  faces: {},
};
const faces = report.faces as Record<string, Record<string, unknown>>;
let reference: Map<string, Set<string>>;
afterAll(() => {
  if (process.env.ANATOMY_REPORT) writeFileSync(process.env.ANATOMY_REPORT, JSON.stringify(report, null, 2) + '\n');
});

describe.each(FACE_IDS)('Recette anatomique : %s', id => {
  let loaded: LoadedFace, neutral: ReturnType<typeof measureRegions>;
  beforeAll(async () => {
    loaded = await loadFace(id, face);
    neutral = measureRegions(loaded, classify, resolution);
    faces[id] = {
      ipdMm: neutral.ipdMm,
      eyeRadiusMm: neutral.eyeRadiusMm,
      forward: neutral.forward,
      regions: neutral.regions,
      symmetry: neutral.symmetry,
    };
  });
  afterAll(() => loaded?.surface.dispose());

  it('garde l’UV1 de MakeupNeutral pour chaque point UV0', () => {
    const signature = uv1Signature(loaded);
    if (id === 'makeup-neutral') reference = signature;
    let differing = 0;
    for (const [key, values] of signature)
      if (JSON.stringify([...values].sort()) !== JSON.stringify([...(reference.get(key) ?? [])].sort())) differing++;
    faces[id]!.uv1DifferingUV0Points = differing;
    expect(differing).toBe(0);
  });

  it('ne coupe pas le maquillage aux coutures UV0', () => {
    const result = seams(loaded, classify, neutral.depth!);
    faces[id]!.seams = result;
    expect(result.maxUV1Delta).toBe(0);
    expect(result.visibleHoleMm2).toBeLessThan(1);
  });

  it('place chaque région sur la bonne partie du visage', () => {
    const r = neutral.regions;
    expect(neutral.forward[2]!).toBeGreaterThan(0.95);
    // Folds of the frontal projection are edge-on slivers (nose sides, lid crease): visible ones stay under 1 % of a region.
    for (const region of PAINTED) expect(r[region].folds.visibleMm2 / r[region].areaMm2, region).toBeLessThan(0.01);
    // Face frame: x toward the anatomical left eye, y up, unit = interpupillary distance.
    expect(r.rightCheek.centroidIPD[0]!).toBeLessThan(-0.3);
    expect(r.leftCheek.centroidIPD[0]!).toBeGreaterThan(0.3);
    for (const cheek of [r.rightCheek, r.leftCheek]) {
      expect(cheek.centroidIPD[1]!).toBeLessThan(-0.25);
      expect(cheek.centroidIPD[1]!).toBeGreaterThan(r.upperLip.centroidIPD[1]!);
    }
    expect(r.upperLip.centroidIPD[1]!).toBeGreaterThan(r.lowerLip.centroidIPD[1]!);
    // Les visages ne sont pas symétriques : les lèvres se comparent à l'axe du bas du visage, pas au milieu des yeux.
    for (const lip of [r.upperLip, r.lowerLip]) {
      expect(Math.abs(lip.centroidIPD[0]! - neutral.noseTipIPD[0]!)).toBeLessThan(0.03);
      expect(lip.centroidIPD[1]!).toBeLessThan(-0.9);
    }
    for (const lid of [r.rightEyelid, r.leftEyelid]) {
      expect(lid.eyelid!.aboveEyeFraction).toBeGreaterThan(0.85);
      expect(Math.abs(lid.centroidIPD[0]!)).toBeGreaterThan(0.35);
      expect(Math.abs(lid.centroidIPD[0]!)).toBeLessThan(0.65);
    }
    for (const [pair, value] of Object.entries(neutral.symmetry)) {
      expect(Math.abs(value.areaRatio - 1), pair).toBeLessThan(0.08);
      // Real faces are not mirror-symmetric (Lani's cheeks differ by 3 mm); the atlas regions are.
      expect(value.mirroredCentroidMm, pair).toBeLessThan(4);
    }
  });

  it('suit le bord externe des lèvres de l’albédo propre au visage', async () => {
    const lips = await lipBorder(loaded, neutral.triangles, neutral.depth!);
    faces[id]!.lipBorder = lips;
    // Below ΔE 8 (Zuri's dark lips and skin) the two colours do not separate reliably: shown in the report only.
    if (lips.contrastDeltaE < 8) return;
    expect(lips.overPaint).toBeLessThan(0.15);
    expect(lips.underPaint).toBeLessThan(0.35);
  });

  const extreme = (sign: number, controls: readonly string[]) => {
    const profile = neutralFaceProfile();
    for (const control of controls) profile.parameters[control as keyof typeof profile.parameters] = sign;
    return profile;
  };
  it.each<[string, readonly string[]]>([
    ['tous les réglages', FACE_CONTROLS.map(c => c.id)],
    ...FACE_CONTROLS.map(c => [c.id, [c.id]] as [string, string[]]),
  ])('forme extrême %s à ±1 : hors du globe, sans retournement', (label, controls) => {
    const extremes = (faces[id]!.extremes ??= {}) as Record<string, unknown>;
    for (const sign of [1, -1]) {
      loaded.surface.setFaceProfile(extreme(sign, controls));
      loaded.root.updateMatrixWorld(true);
      const shaped = measureRegions(loaded, classify, resolution, false);
      const lids = [shaped.regions.rightEyelid.eyelid!, shaped.regions.leftEyelid.eyelid!];
      const flips = shaped.triangles.filter(
        (t, i) => t.region && t.normal.reduce((d, x, k) => d + x * neutral.triangles[i]!.normal[k]!, 0) < 0,
      ).length;
      const cellRatio = Math.max(
        ...PAINTED.map(region => shaped.regions[region].cellMm.p95 / neutral.regions[region].cellMm.p95),
      );
      const result = {
        eyelidClearanceP05Mm: Math.min(...lids.map(l => l.clearanceP05Mm)),
        lidAboveEye: Math.min(...lids.map(l => l.aboveEyeFraction)),
        flippedPaintedTriangles: flips,
        cellP95Ratio: +cellRatio.toFixed(3),
      };
      extremes[`${label} ${sign > 0 ? '+1' : '−1'}`] = result;
      expect(flips).toBe(0);
      // The lid may rest on the globe, never sink into it: 5 % of its vertices at most 0.5 mm below its sampled surface.
      expect(result.eyelidClearanceP05Mm).toBeGreaterThan(-0.5);
      expect(result.lidAboveEye).toBeGreaterThan(0.85);
      expect(cellRatio).toBeLessThan(1.3);
    }
    loaded.surface.setFaceProfile(neutralFaceProfile());
  });
});

describe('Frontières de régions (indépendantes du visage)', () => {
  it('borne les joints entre densités à une cellule de teint', () => {
    const joints = {
      foundation: densityJoints(face, ['faceSkin', 'rightCheek', 'leftCheek', 'rightEyelid', 'leftEyelid'], resolution),
    };
    report.densityJoints = joints;
    // A coarse face-skin cell (1/512) is read whole or not at all beside a finer region: never a wider joint.
    expect(joints.foundation.gapWidthUV).toBeLessThan(1 / 512);
    expect(joints.foundation.overlapWidthUV).toBeLessThan(1 / 512);
  });
  it('mesure le creux de dépôt d’un trait qui franchit une frontière', () => {
    const centroid = (ids: number[]) =>
      ids
        .map(i => landmarkUV(face, i))
        .reduce((a, p) => ({ u: a.u + p.u / ids.length, v: a.v + p.v / ids.length }), { u: 0, v: 0 });
    const cheek = centroid([117, 101, 205, 187, 147, 123]),
      lid = centroid([159, 158, 52, 65]);
    const seamsReport = {
      'teint → joue droite': seamProfile(
        face,
        'fond-teint-caramel',
        { u: cheek.u - 0.15, v: cheek.v },
        { u: cheek.u + 0.03, v: cheek.v },
        0.02,
      ),
      'teint → paupière droite': seamProfile(
        face,
        'fond-teint-caramel',
        { u: lid.u, v: lid.v + 0.1 },
        { u: lid.u, v: lid.v - 0.004 },
        0.01,
      ),
      'joue droite → teint (highlighter)': seamProfile(
        face,
        'highlighter-champagne',
        { u: cheek.u, v: cheek.v },
        { u: cheek.u, v: cheek.v + 0.16 },
        0.015,
      ),
    };
    report.seamProfiles = seamsReport;
    for (const value of Object.values(seamsReport)) expect(value.strokes).toBeGreaterThanOrEqual(2);
  });
});
