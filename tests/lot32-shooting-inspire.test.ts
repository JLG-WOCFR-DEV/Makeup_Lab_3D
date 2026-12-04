import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { LOOK_STYLES, styleProducts } from '../apps/web-studio/src/look-styles';
import {
  FACE_MOTION_CHANNELS,
  FaceMotionDirector,
  SHOOTING_EXPRESSIONS,
  catwalkPose,
  type FaceMotionChannel,
  type FaceMotionInput,
  type ShootingExpressionId,
} from '../apps/web-studio/src/face-motion';
import {
  extractPhotoPalette,
  generateSurpriseProposal,
  matchPaletteToCatalog,
  srgbToLab,
} from '../apps/web-studio/src/inspire-palette';
import {
  REEL_PRESETS,
  REEL_TIMELINE,
  drawReelFrame,
  planReelTimeline,
  reelHeadPose,
  reelShadeItems,
} from '../apps/web-studio/src/reel-plan';
import { SHOOTING_BACKDROPS } from '../apps/web-studio/src/shooting-backdrop';
import { CARNATION_FACES, faceCarnation, shadeFit } from '../apps/web-studio/src/carnation-advice';
import { CATALOG, MAX_SKIN_PRODUCTS, catalogEntry, createStudyLook, defaultKit } from '../packages/domain/src';
import { deltaE2000 } from '../packages/paint-engine/src/challenge-score';

const slotOf = (channel: FaceMotionChannel) => FACE_MOTION_CHANNELS.indexOf(channel);
const idleInput: FaceMotionInput = { live: false, intensity: 1, pose: null, holdEyes: false, holdMouth: false };
const liveInput: FaceMotionInput = { live: true, intensity: 1, pose: null, holdEyes: false, holdMouth: false };

function syntheticPhoto(width: number, height: number, bands: readonly [number, number, number][]) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const band = bands[Math.min(bands.length - 1, Math.floor((y * bands.length) / height))]!;
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = band[0];
      rgba[o + 1] = band[1];
      rgba[o + 2] = band[2];
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}

describe('Lot 32 — Expressions Shooting & Catwalk (FaceMotionDirector)', () => {
  it('déclare exactement les 5 expressions attendues et reste bit à bit neutre sans déclenchement', () => {
    expect(SHOOTING_EXPRESSIONS.map(e => e.id)).toEqual(['smile', 'wink', 'gaze', 'pout', 'catwalk']);
    const a = new FaceMotionDirector(13),
      b = new FaceMotionDirector(13);
    for (let i = 0; i < 120; i++) {
      a.step(1 / 60, liveInput);
      b.step(1 / 60, liveInput);
    }
    expect(a.weights).toEqual(b.weights);
    expect(a.activeExpression).toBeNull();
  });

  it('respecte les bornes [0, 1], le déterminisme et le retour exact au repos pour chaque expression', () => {
    for (const spec of SHOOTING_EXPRESSIONS) {
      const d1 = new FaceMotionDirector(21),
        d2 = new FaceMotionDirector(21);
      d1.playExpression(spec.id);
      d2.playExpression(spec.id);
      const dt = 1 / 60;
      const steps = Math.ceil(spec.duration / dt) + 5;
      let peak = 0;
      for (let i = 0; i < steps; i++) {
        const w1 = d1.step(dt, idleInput),
          w2 = d2.step(dt, idleInput);
        expect(w1).toEqual(w2);
        for (let c = 0; c < w1.length; c++) {
          expect(Number.isFinite(w1[c]!)).toBe(true);
          expect(w1[c]!).toBeGreaterThanOrEqual(0);
          expect(w1[c]!).toBeLessThanOrEqual(1);
          if (w1[c]! > peak) peak = w1[c]!;
        }
      }
      expect(peak).toBeGreaterThan(0.2);
      expect(d1.activeExpression).toBeNull();
      expect(d1.weights.every(v => v === 0)).toBe(true);
    }
  });

  it('distingue les signatures faciales (sourire, clin d’œil asymétrique, regard caméra, moue, catwalk 4 s)', () => {
    const samplePeak = (id: ShootingExpressionId, channel: FaceMotionChannel, input = idleInput) => {
      const d = new FaceMotionDirector(7);
      d.playExpression(id);
      let max = 0;
      for (let t = 0; t < 4.2; t += 1 / 60) {
        const w = d.step(1 / 60, input);
        max = Math.max(max, w[slotOf(channel)]!);
      }
      return max;
    };

    expect(samplePeak('smile', 'softSmile')).toBeGreaterThan(0.85);
    expect(samplePeak('smile', 'softSquint')).toBeGreaterThan(0.4);

    // Clin d'œil asymétrique : œil droit fermé, œil gauche ouvert.
    expect(samplePeak('wink', 'blinkRightClosed')).toBeGreaterThan(0.9);
    expect(samplePeak('wink', 'blinkLeftOpen')).toBe(0);
    expect(samplePeak('wink', 'blinkLeftClosed')).toBe(0);

    // Regard caméra : recentre les saccades tout en gardant un léger maintien.
    const gazeDir = new FaceMotionDirector(3);
    gazeDir.glanceAfterStroke(1);
    for (let i = 0; i < 10; i++) gazeDir.step(1 / 60, liveInput);
    gazeDir.playExpression('gaze');
    for (let i = 0; i < 45; i++) gazeDir.step(1 / 60, liveInput);
    expect(gazeDir.weights[slotOf('lookLeft')]!).toBeLessThan(0.02);
    expect(gazeDir.weights[slotOf('lookRight')]!).toBeLessThan(0.02);
    expect(gazeDir.weights[slotOf('softSquint')]!).toBeGreaterThan(0.2);

    // Moue éditoriale.
    expect(samplePeak('pout', 'lipsPout')).toBeGreaterThan(0.9);

    // Catwalk 4 s : départ 0 → ¾ gauche → ¾ droit → retour exact à 0.
    expect(catwalkPose(0)).toEqual({ headYaw: 0, headPitch: 0, cameraYaw: 0, cameraDistanceScale: 1 });
    expect(catwalkPose(1.0).headYaw).toBeGreaterThan(0.25);
    expect(catwalkPose(2.6).headYaw).toBeLessThan(-0.25);
    expect(catwalkPose(4).headYaw).toBe(0);
    expect(catwalkPose(4).cameraYaw).toBe(0);
    expect(catwalkPose(4).cameraDistanceScale).toBe(1);
  });

  it('propose 4 décors bokeh en plus du neutre studio', () => {
    const procedural = SHOOTING_BACKDROPS.filter(b => b.id !== 'none');
    expect(procedural.map(b => b.id)).toEqual(['cream', 'night-bokeh', 'golden-hour', 'editorial-neon']);
    for (const backdrop of procedural) {
      expect(backdrop.blur).toBeGreaterThan(0);
      expect(backdrop.bokeh.length).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('Lot 32 — Inspire-moi (k-means CIELAB, carnation, Surprends-moi)', () => {
  const fiveBands: readonly [number, number, number][] = [
    [196, 38, 62], // carmin
    [224, 146, 124], // pêche
    [122, 62, 92], // prune
    [186, 134, 88], // bronze doré
    [76, 46, 38], // chocolat
  ];

  it('extrait 5 couleurs déterministes en < 150 ms même sur une photo 4K (3840 × 2160)', () => {
    const photo4k = syntheticPhoto(3840, 2160, fiveBands);
    const t0 = performance.now();
    const first = extractPhotoPalette(photo4k, 3840, 2160, 5);
    const elapsedMs = performance.now() - t0;
    const second = extractPhotoPalette(photo4k, 3840, 2160, 5);

    expect(first).toHaveLength(5);
    expect(first).toEqual(second);
    expect(elapsedMs).toBeLessThan(150);
    const totalShare = first.reduce((sum, c) => sum + c.share, 0);
    expect(totalShare).toBeCloseTo(1, 5);

    // Chaque bande synthétique est retrouvée à faible distance CIELAB (< 3 ΔE2000).
    for (const [r, g, b] of fiveBands) {
      const target = srgbToLab(r, g, b);
      const minDe = Math.min(...first.map(c => deltaE2000([c.lab[0], c.lab[1], c.lab[2]], target)));
      expect(minDe).toBeLessThan(3);
    }
  });

  it('apparie les couleurs au catalogue via CIELAB ΔE2000 en filtrant strictement la carnation ouverte', () => {
    const photo = syntheticPhoto(120, 120, fiveBands);
    const colors = extractPhotoPalette(photo, 120, 120, 5);

    for (const face of ['vivian', 'makeup-neutral', 'ada', 'zuri'] as const) {
      const carnation = faceCarnation(face);
      const proposal = matchPaletteToCatalog(colors, face);
      expect(proposal.carnation).toBe(carnation);
      expect(proposal.matches).toHaveLength(5);
      expect(new Set(proposal.kitIds).size).toBe(proposal.kitIds.length);
      let skinCount = 0;
      for (const match of proposal.matches) {
        const entry = catalogEntry(match.productId);
        expect(entry).toBeDefined();
        expect(shadeFit(match.productId, carnation)).not.toBe('autre');
        expect(match.deltaE).toBeGreaterThanOrEqual(0);
        if (entry!.product.allowedRegions.includes('faceSkin')) skinCount++;
      }
      expect(skinCount).toBeLessThanOrEqual(MAX_SKIN_PRODUCTS);
    }
  });

  it('génère des propositions « Surprends-moi » cohérentes, déterministes et compatibles avec toutes les carnations', () => {
    const faces = Object.keys(CARNATION_FACES);
    for (const face of faces) {
      const carnation = faceCarnation(face);
      for (let seed = 0; seed < 6; seed++) {
        const a = generateSurpriseProposal(face, seed);
        const b = generateSurpriseProposal(face, seed);
        expect(a).toEqual(b);
        expect(a.carnation).toBe(carnation);
        expect(a.products.length).toBeGreaterThanOrEqual(4);
        expect(a.products).toContain(a.accentProductId);
        // Règle métier Latte : jamais de blush rose.
        if (a.styleId === 'latte') {
          expect(a.products.some(id => id.includes('blush'))).toBe(false);
        }
        let skinCount = 0;
        for (const id of a.products) {
          const entry = CATALOG.entries.find(e => e.product.id === id);
          expect(entry).toBeDefined();
          expect(shadeFit(id, carnation)).not.toBe('autre');
          if (entry!.product.allowedRegions.includes('faceSkin')) skinCount++;
        }
        expect(skinCount).toBeLessThanOrEqual(MAX_SKIN_PRODUCTS);
      }
    }
    // Rotation sans répétition immédiate quand previousId est fourni.
    const first = generateSurpriseProposal('vivian', 0);
    const next = generateSurpriseProposal('vivian', 0, first.id);
    expect(next.id).not.toBe(first.id);
  });

  it('conserve look-styles.ts strictement synchronisé avec data/look-templates.json', () => {
    const raw = JSON.parse(readFileSync('apps/web-studio/src/data/look-templates.json', 'utf8')) as {
      templates: {
        id: string;
        label: string;
        eyelashes?: unknown;
        steps: { product: string; shades?: Record<string, string> }[];
      }[];
      carnations: { faces: Record<string, string>; substitutes: Record<string, Record<string, string>> };
    };
    expect(LOOK_STYLES.map(s => s.id)).toEqual(raw.templates.map(t => t.id));
    for (const template of raw.templates) {
      const style = LOOK_STYLES.find(s => s.id === template.id)!;
      expect(style.label).toBe(template.label);
      expect(style.eyelashes).toEqual(template.eyelashes);
      const expectedProducts = [...new Set(template.steps.map(s => s.product))];
      expect(style.products).toEqual(expectedProducts);
      for (const face of Object.keys(raw.carnations.faces)) {
        const carnation = raw.carnations.faces[face]!;
        const subs = raw.carnations.substitutes[carnation] ?? {};
        const expected = [...new Set(template.steps.map(s => s.shades?.[carnation] ?? subs[s.product] ?? s.product))];
        expect(styleProducts(style, face)).toEqual(expected);
      }
    }
  });
});

describe('Lot 32 — Export Reel / Story 9:16 (plan chronologique & bandeau teintes)', () => {
  it('planifie exactement 0,8 s nu → 3 s timelapse → 2 s flash + tour de tête en 720×1280 et 1080×1920', () => {
    expect(REEL_PRESETS['720p'].width / REEL_PRESETS['720p'].height).toBeCloseTo(9 / 16, 6);
    expect(REEL_PRESETS['1080p'].width / REEL_PRESETS['1080p'].height).toBeCloseTo(9 / 16, 6);
    expect(REEL_TIMELINE.bareSeconds + REEL_TIMELINE.timelapseSeconds + REEL_TIMELINE.revealSeconds).toBeCloseTo(
      REEL_TIMELINE.totalSeconds,
      6,
    );

    const plan = planReelTimeline(24, '1080p');
    expect(plan.preset.width).toBe(1080);
    expect(plan.preset.height).toBe(1920);
    expect(plan.totalFrames).toBe(Math.round(5.8 * 24));
    expect(plan.captureCounts[0]).toBe(0);
    expect(plan.captureCounts.at(-1)).toBe(24);

    const bare = plan.frames.filter(f => f.segment === 'bare');
    const timelapse = plan.frames.filter(f => f.segment === 'timelapse');
    const reveal = plan.frames.filter(f => f.segment === 'reveal');
    expect(bare.length).toBeGreaterThanOrEqual(18);
    expect(timelapse.length).toBeGreaterThanOrEqual(70);
    expect(reveal.length).toBeGreaterThanOrEqual(46);

    // Visage nu : step 0, tête à 0, pas de flash ni bandeau.
    expect(bare.every(f => f.stepIndex === 0 && f.headYaw === 0 && f.flashAlpha === 0 && f.bannerAlpha === 0)).toBe(
      true,
    );
    // Timelapse monotone de 0 à la dernière étape.
    for (let i = 1; i < timelapse.length; i++) {
      expect(timelapse[i]!.stepIndex).toBeGreaterThanOrEqual(timelapse[i - 1]!.stepIndex);
    }
    // Reveal : flash en entrée puis décroissance à 0, tour de tête non nul puis retour à 0, bandeau visible.
    expect(reveal[0]!.flashAlpha).toBeGreaterThan(0.7);
    expect(reveal.at(-1)!.flashAlpha).toBe(0);
    expect(Math.max(...reveal.map(f => Math.abs(f.headYaw)))).toBeGreaterThan(0.2);
    expect(Math.abs(reelHeadPose(0).yaw)).toBe(0);
    expect(Math.abs(reelHeadPose(REEL_TIMELINE.revealSeconds).yaw)).toBeLessThan(1e-6);
    expect(reveal.at(-1)!.bannerAlpha).toBe(1);
  });

  it('extrait uniquement les teintes peintes visibles pour le bandeau et compose un cadre sans erreur', () => {
    const look = createStudyLook(defaultKit());
    expect(reelShadeItems(look)).toEqual([]);
    const lipLayer = look.layers.find(l => l.productId === 'lipstick-carmin')!;
    const blushLayer = look.layers.find(l => l.productId === 'blush-rose')!;
    look.strokes.push(
      {
        id: 's1',
        layerId: lipLayer.id,
        mode: 'deposit',
        applicator: 'soft-brush',
        radiusUV: 0.02,
        load: 0.65,
        seed: 1,
        samples: [{ uv: { u: 0.5, v: 0.3 }, tMs: 0, pressure: 0.7, angleRad: 0 }],
      },
      {
        id: 's2',
        layerId: blushLayer.id,
        mode: 'deposit',
        applicator: 'soft-brush',
        radiusUV: 0.03,
        load: 0.65,
        seed: 2,
        samples: [{ uv: { u: 0.3, v: 0.5 }, tMs: 10, pressure: 0.6, angleRad: 0 }],
      },
    );
    blushLayer.visible = false;
    const shades = reelShadeItems(look);
    expect(shades).toHaveLength(1);
    expect(shades[0]!.id).toBe('lipstick-carmin');
    expect(shades[0]!.swatch).toMatch(/^rgb\(/);

    // Vérifie que drawReelFrame recadre en 9:16 et dessine flash + bandeau sur un contexte 2D mocké.
    const calls: string[] = [];
    const ctx = {
      drawImage: () => calls.push('drawImage'),
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      fillRect: () => calls.push('fillRect'),
      beginPath: () => calls.push('beginPath'),
      roundRect: () => calls.push('roundRect'),
      rect: () => calls.push('rect'),
      fill: () => calls.push('fill'),
      arc: () => calls.push('arc'),
      stroke: () => calls.push('stroke'),
      fillText: () => calls.push('fillText'),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      font: '',
      textBaseline: 'top',
    } as unknown as CanvasRenderingContext2D;
    const source = { width: 576, height: 720 } as HTMLCanvasElement;
    drawReelFrame(ctx, source, 720, 1280, { title: 'Test Look', shades, flashAlpha: 0.5, bannerAlpha: 1 });
    expect(calls).toContain('drawImage');
    expect(calls).toContain('fillRect');
    expect(calls).toContain('fillText');
  });
});
