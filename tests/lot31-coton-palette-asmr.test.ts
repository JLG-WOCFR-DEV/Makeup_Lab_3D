import { readFileSync } from 'node:fs';
import { describe, expect, it, afterEach } from 'vitest';
import {
  CATALOG,
  catalogEntry,
  createPickupLook,
  createStudyLook,
  regionsLook,
  skinApplicationProduct,
  type BrushStroke,
  type CosmeticProduct,
  type FaceRegion,
  type MakeupLayer,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ, regionCode } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { brushCapacity } from '../packages/paint-engine/src/brush-transfer';
import { validateCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { FILM_HZ } from '../packages/paint-engine/src/film';
import { toolAmount } from '../packages/paint-engine/src/pickup';
import {
  MICELLAR_COTTON,
  cottonPadTint,
  isMicellarCottonStroke,
  micellarCapacity,
  micellarProfile,
  micellarStrokeId,
} from '../packages/paint-engine/src/micellar-cotton';
import { mixKubelkaMunkProducts } from '../packages/paint-engine/src/km-mix';
import { kmCoefficients } from '../packages/paint-engine/src/optics';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { createPointerStroke } from '../apps/web-studio/src/pointer-stroke';
import { buildMirrorStroke } from '../apps/web-studio/src/brush-assist';
import { STORAGE_KEYS } from '../apps/web-studio/src/storage-keys';
import {
  STUDIO_AUDIO_KEY,
  StudioAudio,
  preferredStudioAudio,
  rememberStudioAudio,
  resolveAudioTexture,
} from '../apps/web-studio/src/studio-audio';
import { shortcutAction } from '../apps/web-studio/src/shortcuts';
import type { StudioOptions } from '../apps/web-studio/src/studio-types';
import { sameBits } from './same-bits';

const size = 128;
const archiveSize = 1024;
const canonical = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const mask = buildMask(canonical, size, 'p1-regions-v2');
const archiveMask = buildMask(canonical, archiveSize, 'p1-regions-v2');
const productOf = (id: string): CosmeticProduct => structuredClone(catalogEntry(id)!.product);

/** Trouve le centroïde UV d'une région dans le masque canonique. */
function regionCenter(region: FaceRegion): [number, number] {
  const code = regionCode(region);
  let sx = 0,
    sy = 0,
    count = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (mask[y * size + x] === code) {
        sx += (x + 0.5) / size;
        sy += 1 - (y + 0.5) / size;
        count++;
      }
  if (!count) throw new Error(`Région vide : ${region}`);
  return [sx / count, sy / count];
}

function depositStroke(
  id: string,
  layerId: string,
  product: CosmeticProduct,
  points: [number, number][],
  tick = 0,
  radiusUV = 0.035,
): BrushStroke {
  return {
    id,
    layerId,
    mode: 'deposit',
    applicator: product.family === 'powder' ? 'soft-brush' : 'precision-tip',
    radiusUV,
    load: 0.9,
    seed: product.parameters.seed,
    samples: points.map(([u, v], i) => ({
      uv: { u, v },
      tMs: i * 16,
      pressure: 0.85,
      angleRad: 0,
      simulationTick: tick,
    })),
    transfer: { model: 'finite-brush-v1', flow: 1 },
    material: { model: 'surface-film-v1' },
  };
}

function cottonStroke(
  layerId: string,
  product: CosmeticProduct,
  points: [number, number][],
  tick = 0,
  radiusUV = 0.04,
): BrushStroke {
  return {
    id: micellarStrokeId(),
    layerId,
    mode: 'erase',
    applicator: 'soft-brush',
    radiusUV,
    load: 0.65,
    seed: product.parameters.seed,
    samples: points.map(([u, v], i) => ({
      uv: { u, v },
      tMs: i * 16,
      pressure: 0.8,
      angleRad: 0,
      simulationTick: tick,
    })),
    material: { model: 'surface-film-v1' },
  };
}

function makeSimpleLook(product: CosmeticProduct, region: FaceRegion) {
  const base = regionsLook(createPickupLook([product]));
  const layer: MakeupLayer = {
    id: `${product.id}-${region}`,
    productId: product.id,
    label: product.label,
    region,
    visible: true,
    opacity: 1,
    order: 0,
  };
  return { look: { ...base, layers: [layer] }, layer };
}

describe('Lot 31 — Palette « Dos de la main » (mélange Kubelka-Munk)', () => {
  it('conserve exactement la teinte optique et les paramètres lors du mélange d’un produit avec lui-même', () => {
    const carmin = productOf('lipstick-carmin');
    const mixed = mixKubelkaMunkProducts([
      { product: carmin, weight: 70 },
      { product: carmin, weight: 30 },
    ]);
    const refKm = kmCoefficients(carmin);
    expect(mixed.proportions[0]).toBeCloseTo(0.7, 6);
    expect(mixed.proportions[1]).toBeCloseTo(0.3, 6);
    expect(mixed.product.family).toBe('cream');
    for (let c = 0; c < 3; c++) {
      expect(mixed.reflectanceLinear[c]!).toBeCloseTo(carmin.parameters.opticalTintLinear[c]!, 4);
      expect(mixed.absorption[c]!).toBeCloseTo(refKm.absorption[c]!, 4);
      expect(mixed.scattering[c]!).toBeCloseTo(refKm.scattering[c]!, 4);
    }
    expect(mixed.product.parameters.roughness).toBeCloseTo(carmin.parameters.roughness, 4);
    expect(mixed.product.parameters.specular).toBeCloseTo(carmin.parameters.specular, 4);
  });

  it('calcule un mélange Kubelka-Munk borné de 2 et 3 produits (rouge + brun + highlighter, et dilution au gloss)', () => {
    const carmin = productOf('lipstick-carmin');
    const cacao = productOf('rouge-brun-cacao');
    const champagne = productOf('highlighter-champagne');
    const gloss = productOf('gloss-clear');

    const trio = mixKubelkaMunkProducts(
      [
        { product: carmin, weight: 70 },
        { product: cacao, weight: 30 },
        { product: champagne, weight: 20 },
      ],
      { label: 'Velours carmin nacré' },
    );
    expect(trio.product.label).toBe('Velours carmin nacré');
    expect(trio.proportions.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    for (let c = 0; c < 3; c++) {
      expect(trio.absorption[c]!).toBeGreaterThanOrEqual(0);
      expect(trio.scattering[c]!).toBeGreaterThan(0);
      expect(trio.reflectanceLinear[c]!).toBeGreaterThanOrEqual(0.001);
      expect(trio.reflectanceLinear[c]!).toBeLessThanOrEqual(1);
    }
    const naiveAvgR =
      (carmin.parameters.opticalTintLinear[0]! * 70 +
        cacao.parameters.opticalTintLinear[0]! * 30 +
        champagne.parameters.opticalTintLinear[0]! * 20) /
      120;
    expect(Math.abs(trio.reflectanceLinear[0]! - naiveAvgR)).toBeGreaterThan(0.005);

    const glossy = mixKubelkaMunkProducts([
      { product: carmin, weight: 60 },
      { product: gloss, weight: 40 },
    ]);
    expect(glossy.product.family).toBe('cream');
    expect(glossy.product.parameters.roughness).toBeLessThan(carmin.parameters.roughness);
    expect(glossy.product.parameters.specular).toBeGreaterThan(carmin.parameters.specular);
    expect(glossy.product.parameters.wetness).toBeGreaterThan(carmin.parameters.wetness);
  });

  it('refuse un nombre d’ingrédients hors [2, 3] ou des poids tous nuls', () => {
    const p = productOf('blush-rose');
    expect(() => mixKubelkaMunkProducts([{ product: p, weight: 100 }])).toThrow();
    expect(() =>
      mixKubelkaMunkProducts([
        { product: p, weight: 1 },
        { product: p, weight: 1 },
        { product: p, weight: 1 },
        { product: p, weight: 1 },
      ]),
    ).toThrow();
    expect(() =>
      mixKubelkaMunkProducts([
        { product: p, weight: 0 },
        { product: p, weight: 0 },
      ]),
    ).toThrow();
  });

  it('exporte et réimporte une teinte mélangée en .makeup sans perte ni changement de schéma', async () => {
    const mixed = mixKubelkaMunkProducts([
      { product: productOf('blush-rose'), weight: 65 },
      { product: productOf('blush-peche'), weight: 35 },
    ]);
    const { look, layer } = makeSimpleLook(mixed.product, 'leftCheek');
    const [cu, cv] = regionCenter('leftCheek');
    const stroke = depositStroke('mix-deposit-1', layer.id, mixed.product, [
      [cu - 0.02, cv],
      [cu, cv],
      [cu + 0.02, cv],
    ]);
    look.strokes.push(stroke);
    const atlas = new PaintAtlas(archiveSize, archiveMask);
    atlas.replay(look);
    const checkpoint = atlas.checkpoint(look);
    const maskSha256 = await sha256(archiveMask);

    const archive = await encodeProject({ look, checkpoint, maskSha256 });
    const decoded = await decodeProject(archive);
    const reparsed = parseLook(JSON.stringify(decoded.look));

    expect(reparsed.schemaVersion).toBe(look.schemaVersion);
    expect(reparsed.products).toEqual(look.products);
    expect(sameBits(decoded.checkpoint.scalar, checkpoint.scalar)).toBe(true);
    expect(sameBits(decoded.checkpoint.material, checkpoint.material)).toBe(true);
    expect(decoded.checkpoint.brush && checkpoint.brush).toBeTruthy();
    expect(sameBits(decoded.checkpoint.brush!.values, checkpoint.brush!.values)).toBe(true);
  });

  it('exclut les régions sourcils lors du mélange de produits peau passés par skinApplicationProduct()', () => {
    const blush = skinApplicationProduct(productOf('blush-rose'));
    const bronzer = skinApplicationProduct(productOf('poudre-bronzante'));
    expect(blush.allowedRegions).toContain('rightEyebrow');
    const mixed = mixKubelkaMunkProducts([
      { product: blush, weight: 60 },
      { product: bronzer, weight: 40 },
    ]);
    expect(mixed.product.allowedRegions).not.toContain('rightEyebrow');
    expect(mixed.product.allowedRegions).not.toContain('leftEyebrow');
    const look = createStudyLook([mixed.product]);
    expect(parseLook(JSON.stringify(look)).products[0]!.id).toBe(mixed.product.id);
  });

  it('borne la saturation du coton à brushCapacity(product) pour rester valide en checkpoint et .makeup', () => {
    const powder = productOf('blush-rose');
    expect(micellarCapacity(powder)).toBe(brushCapacity(powder));
    const [cu, cv] = regionCenter('leftCheek');
    const { look, layer } = makeSimpleLook(powder, 'leftCheek');
    const atlas = new PaintAtlas(size, mask);
    atlas.configureSimulation(look);
    for (let k = 0; k < 6; k++) {
      const dep = depositStroke(
        `dep-heavy-${k}`,
        layer.id,
        powder,
        [
          [cu - 0.04, cv],
          [cu + 0.04, cv],
        ],
        k,
        0.07,
      );
      atlas.applyStroke(dep, powder, layer);
      look.strokes.push(dep);
    }
    const wipe = cottonStroke(
      layer.id,
      powder,
      [
        [cu - 0.04, cv],
        [cu + 0.04, cv],
      ],
      6,
      0.07,
    );
    atlas.applyStroke(wipe, powder, layer);
    look.strokes.push(wipe);
    const carried = toolAmount(atlas.brushFields.get(powder.id)!);
    expect(carried).toBeGreaterThan(0);
    expect(carried).toBeLessThanOrEqual(brushCapacity(powder) + 1e-8);
    expect(() => validateCheckpoint(atlas.checkpoint(look), look)).not.toThrow();
  });
});

describe('Lot 31 — Coton démaquillant micellaire (micellar-cotton-v1)', () => {
  it('dissout plus rapidement la poudre et les films humides que l’eyeliner sec (plusieurs passages réalistes)', () => {
    const powder = productOf('blush-rose');
    const liner = productOf('eyeliner-creme-noir');
    expect(micellarProfile(powder).pickupRate).toBeGreaterThan(micellarProfile(liner).pickupRate);

    // 1. Poudre sur joue gauche
    const [cu, cv] = regionCenter('leftCheek');
    const pStudy = makeSimpleLook(powder, 'leftCheek');
    const pDep = depositStroke('dep-p', pStudy.layer.id, powder, [
      [cu - 0.015, cv],
      [cu + 0.015, cv],
    ]);
    const pAtlas = new PaintAtlas(size, mask);
    pAtlas.configureSimulation(pStudy.look);
    pAtlas.applyStroke(pDep, powder, pStudy.layer);
    const pBefore = pAtlas.materialTotals().pigment;
    expect(pBefore).toBeGreaterThan(0);
    pAtlas.applyStroke(
      cottonStroke(pStudy.layer.id, powder, [
        [cu - 0.015, cv],
        [cu + 0.015, cv],
      ]),
      powder,
      pStudy.layer,
    );
    const pRemovedFrac = (pBefore - pAtlas.materialTotals().pigment) / pBefore;

    // 2. Eyeliner crème humide vs sec (même produit, même géométrie de geste)
    const [eu, ev] = regionCenter('leftEyelid');
    const linerWetStudy = makeSimpleLook(liner, 'leftEyelid');
    const linerDryStudy = makeSimpleLook(liner, 'leftEyelid');
    const lDep = depositStroke(
      'dep-l',
      linerWetStudy.layer.id,
      liner,
      [
        [eu - 0.012, ev],
        [eu + 0.012, ev],
      ],
      0,
      0.025,
    );
    const wetAtlas = new PaintAtlas(size, mask);
    wetAtlas.configureSimulation(linerWetStudy.look);
    wetAtlas.applyStroke(lDep, liner, linerWetStudy.layer);
    const wetBefore = wetAtlas.materialTotals().pigment;
    expect(wetBefore).toBeGreaterThan(0);

    const dryAtlas = new PaintAtlas(size, mask);
    dryAtlas.configureSimulation(linerDryStudy.look);
    dryAtlas.applyStroke(lDep, liner, linerDryStudy.layer);
    dryAtlas.advanceToTick(60 * FILM_HZ);
    const dryBefore = dryAtlas.materialTotals().pigment;

    const wipe = cottonStroke(
      linerWetStudy.layer.id,
      liner,
      [
        [eu - 0.012, ev],
        [eu + 0.012, ev],
      ],
      0,
      0.03,
    );
    wetAtlas.applyStroke(wipe, liner, linerWetStudy.layer);
    dryAtlas.applyStroke(
      { ...wipe, samples: wipe.samples.map(s => ({ ...s, simulationTick: 60 * FILM_HZ })) },
      liner,
      linerDryStudy.layer,
    );

    const wetRemovedFrac = (wetBefore - wetAtlas.materialTotals().pigment) / wetBefore;
    const dryRemoved1 = (dryBefore - dryAtlas.materialTotals().pigment) / dryBefore;

    expect(pRemovedFrac).toBeGreaterThan(dryRemoved1 * 2);
    expect(wetRemovedFrac).toBeGreaterThan(dryRemoved1 * 1.8);
    expect(dryRemoved1).toBeGreaterThan(0.01);
    expect(dryRemoved1).toBeLessThan(0.5);

    for (let pass = 0; pass < 4; pass++) {
      dryAtlas.applyStroke(
        cottonStroke(
          linerDryStudy.layer.id,
          liner,
          [
            [eu - 0.012, ev],
            [eu + 0.012, ev],
          ],
          60 * FILM_HZ,
          0.03,
        ),
        liner,
        linerDryStudy.layer,
      );
    }
    const dryRemoved5 = (dryBefore - dryAtlas.materialTotals().pigment) / dryBefore;
    expect(dryRemoved5).toBeGreaterThan(dryRemoved1 * 2.5);
  });

  it('conserve le bilan de masse global, laisse une légère traînée et se réinitialise avec « Nouveau coton »', () => {
    const blush = productOf('blush-rose');
    const { look, layer } = makeSimpleLook(blush, 'leftCheek');
    const [cu, cv] = regionCenter('leftCheek');
    const atlas = new PaintAtlas(size, mask);
    atlas.configureSimulation(look);

    // Dépôt localisé à gauche du centre de la joue, puis glisser vers une zone propre à droite
    const startU = cu - 0.035;
    const cleanU = cu + 0.035;
    atlas.applyStroke(
      depositStroke(
        'dep-trail',
        layer.id,
        blush,
        [
          [startU, cv],
          [startU + 0.005, cv],
        ],
        0,
        0.02,
      ),
      blush,
      layer,
    );
    const totalMass = () => {
      const m = atlas.materialTotals();
      const t = atlas.tool(blush.id);
      return m.pigment + m.binder + m.vehicle + m.released + toolAmount(t, 0) + toolAmount(t, 4);
    };
    const initialMass = totalMass();

    const cleanPigment = () => {
      const mat = atlas.materialFields.get(layer.id)!;
      const cx = Math.floor(cleanU * size);
      const cy = Math.floor((1 - cv) * size);
      return mat[(cy * size + cx) * 4]!;
    };
    expect(cleanPigment()).toBe(0);

    atlas.applyStroke(
      cottonStroke(
        layer.id,
        blush,
        [
          [startU, cv],
          [cu, cv],
          [cleanU, cv],
        ],
        0,
        0.025,
      ),
      blush,
      layer,
    );

    const carriedAfter = toolAmount(atlas.tool(blush.id), 0);
    expect(carriedAfter).toBeGreaterThan(0);
    expect(cleanPigment()).toBeGreaterThan(0);
    expect(totalMass()).toBeCloseTo(initialMass, 8);

    const sat = Math.min(1, carriedAfter / micellarCapacity(blush));
    expect(cottonPadTint(blush, 0)).toBe('rgb(251 249 245)');
    expect(cottonPadTint(blush, Math.max(0.2, sat))).not.toBe('rgb(251 249 245)');

    atlas.cleanTool(blush.id);
    expect(toolAmount(atlas.tool(blush.id), 0)).toBe(0);
    expect(toolAmount(atlas.tool(blush.id), 4)).toBeCloseTo(carriedAfter, 8);
    expect(totalMass()).toBeCloseTo(initialMass, 8);
  });

  it('ne modifie aucun bit de la gomme historique (erase) et reste compatible parseLook / .makeup / miroir', async () => {
    const blush = productOf('blush-rose');
    const { look, layer } = makeSimpleLook(blush, 'leftCheek');
    const [cu, cv] = regionCenter('leftCheek');
    const dep = depositStroke('dep-hist', layer.id, blush, [
      [cu - 0.015, cv],
      [cu + 0.015, cv],
    ]);
    const histErase: BrushStroke = {
      id: 'hist-erase-01',
      layerId: layer.id,
      mode: 'erase',
      applicator: 'soft-brush',
      radiusUV: 0.04,
      load: 0.65,
      seed: blush.parameters.seed,
      samples: [
        { uv: { u: cu - 0.015, v: cv }, tMs: 0, pressure: 0.7, angleRad: 0, simulationTick: 0 },
        { uv: { u: cu + 0.015, v: cv }, tMs: 16, pressure: 0.7, angleRad: 0, simulationTick: 0 },
      ],
      material: { model: 'surface-film-v1' },
    };
    expect(isMicellarCottonStroke(histErase)).toBe(false);

    const a = new PaintAtlas(size, mask);
    a.configureSimulation(look);
    a.applyStroke(dep, blush, layer);
    a.applyStroke(histErase, blush, layer);
    expect(toolAmount(a.tool(blush.id), 0)).toBe(0);
    expect(toolAmount(a.tool(blush.id), 4)).toBe(0);

    const options: StudioOptions = {
      tool: 'cotton',
      productId: blush.id,
      radius: 0.04,
      pressure: 0.75,
      before: false,
      view: 'material',
      lighting: 'ringlight',
    };
    const { look: upgraded, stroke: created } = createPointerStroke(look, options, {
      product: blush,
      layer,
      radius: 0.04,
      supply: 0.65,
      continuous: false,
      boundary: false,
      grooming: false,
    });
    expect(isMicellarCottonStroke(created)).toBe(true);
    expect(created.mode).toBe('erase');
    expect(created.id.startsWith(MICELLAR_COTTON.strokeIdPrefix)).toBe(true);
    created.samples.push(
      { uv: { u: cu - 0.015, v: cv }, tMs: 0, pressure: 0.75, angleRad: 0, simulationTick: 0 },
      { uv: { u: cu + 0.015, v: cv }, tMs: 16, pressure: 0.75, angleRad: 0, simulationTick: 0 },
    );

    const mirrorLayer: MakeupLayer = {
      id: `${blush.id}-rightCheek`,
      productId: blush.id,
      label: blush.label,
      region: 'rightCheek',
      visible: true,
      opacity: 1,
      order: 1,
    };
    const withBoth = { ...upgraded, layers: [layer, mirrorLayer], strokes: [dep, created] };
    const mirrorPlan = buildMirrorStroke(created, withBoth, blush, () => 'rightCheek', 'all', 0, 0.65);
    expect(mirrorPlan.kind).toBe('ready');
    if (mirrorPlan.kind === 'ready') {
      expect(isMicellarCottonStroke(mirrorPlan.stroke)).toBe(true);
      withBoth.strokes.push(mirrorPlan.stroke);
    }

    const parsed = parseLook(JSON.stringify(withBoth));
    const direct = new PaintAtlas(archiveSize, archiveMask);
    direct.replay(parsed);
    const replayed = new PaintAtlas(archiveSize, archiveMask);
    replayed.replay(parsed);
    expect(sameBits(direct.checkpoint(parsed).material, replayed.checkpoint(parsed).material)).toBe(true);

    const archive = await encodeProject({
      look: parsed,
      checkpoint: direct.checkpoint(parsed),
      maskSha256: await sha256(archiveMask),
    });
    const decoded = await decodeProject(archive);
    expect(sameBits(decoded.checkpoint.material, direct.checkpoint(parsed).material)).toBe(true);
  });

  it('expose le raccourci clavier C pour le coton micellaire', () => {
    expect(shortcutAction({ key: 'c', code: 'KeyC', metaKey: false, ctrlKey: false, altKey: false })).toEqual({
      type: 'tool',
      tool: 'cotton',
    });
  });
});

describe('Lot 31 — Audio ASMR synthétique (studio-audio.ts)', () => {
  const originalStorage = globalThis.localStorage;
  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: originalStorage, configurable: true, writable: true });
  });

  it('est désactivé par défaut et enregistre la préférence makeup-lab.studio-audio.v1 dans le registre', () => {
    expect(STUDIO_AUDIO_KEY).toBe('makeup-lab.studio-audio.v1');
    expect(STORAGE_KEYS['makeup-lab.studio-audio.v1'].kind).toBe('preference');

    const map = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => map.set(k, v),
        removeItem: (k: string) => map.delete(k),
      },
    });
    expect(preferredStudioAudio()).toBe(false);
    rememberStudioAudio(true);
    expect(map.get(STUDIO_AUDIO_KEY)).toBe('true');
    expect(preferredStudioAudio()).toBe(true);
    rememberStudioAudio(false);
    expect(preferredStudioAudio()).toBe(false);
  });

  it('reste totalement isolé et sans erreur dans Node sans AudioContext', () => {
    const audio = new StudioAudio(null);
    expect(audio.isAvailable()).toBe(false);
    expect(audio.isEnabled()).toBe(false);
    expect(audio.hasContext()).toBe(false);
    audio.setEnabled(true);
    expect(audio.unlock()).toBe(false);
    expect(audio.hasContext()).toBe(false);
    expect(() =>
      audio.handleEvent({ type: 'move', texture: 'cotton', speed: 0.7, pressure: 0.6, saturation: 0.3 }),
    ).not.toThrow();
    expect(() => audio.playClick('cotton')).not.toThrow();
    expect(() => audio.handleEvent({ type: 'end' })).not.toThrow();
    expect(() => audio.dispose()).not.toThrow();
  });

  it('crée l’AudioContext paresseusement au premier geste utilisateur et résout chaque texture', () => {
    expect(resolveAudioTexture('cotton', productOf('blush-rose'))).toBe('cotton');
    expect(resolveAudioTexture('deposit', productOf('blush-rose'))).toBe('powder');
    expect(resolveAudioTexture('deposit', productOf('gloss-clear'))).toBe('gloss');
    expect(resolveAudioTexture('deposit', productOf('eyeliner-creme-noir'))).toBe('pencil');
    expect(resolveAudioTexture('deposit', productOf('fond-teint-clair'))).toBe('cream');

    let created = 0;
    let closed = 0;
    let freqTarget = 0;
    let gainTarget = -1;
    let clicks = 0;
    class FakeAudioContext {
      sampleRate = 48000;
      currentTime = 1;
      state = 'running';
      destination = {};
      constructor() {
        created++;
      }
      createBuffer(_ch: number, len: number) {
        const data = new Float32Array(len);
        return { getChannelData: () => data };
      }
      createBufferSource() {
        return { buffer: null, loop: false, connect() {}, start() {}, stop() {}, disconnect() {} };
      }
      createBiquadFilter() {
        return {
          type: 'bandpass',
          frequency: { value: 0, setTargetAtTime: (v: number) => (freqTarget = v) },
          Q: { value: 0, setTargetAtTime() {} },
          connect() {},
          disconnect() {},
        };
      }
      createGain() {
        return {
          gain: {
            value: 0,
            setTargetAtTime: (v: number) => (gainTarget = v),
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
          disconnect() {},
        };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
          start: () => clicks++,
          stop() {},
        };
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        closed++;
        return Promise.resolve();
      }
    }

    const audio = new StudioAudio(FakeAudioContext as unknown as new () => AudioContext);
    expect(audio.isAvailable()).toBe(true);
    audio.setEnabled(true);
    expect(created).toBe(0);
    expect(audio.hasContext()).toBe(false);

    audio.handleEvent({ type: 'move', texture: 'powder', speed: 0.8, pressure: 0.7, saturation: 0 });
    expect(created).toBe(1);
    expect(audio.hasContext()).toBe(true);
    expect(freqTarget).toBeGreaterThan(1500);
    expect(gainTarget).toBeGreaterThan(0);

    audio.playClick('case');
    expect(clicks).toBe(1);
    expect(created).toBe(1);

    audio.handleEvent({ type: 'end' });
    expect(gainTarget).toBe(0);

    audio.dispose();
    expect(closed).toBe(1);
    expect(audio.hasContext()).toBe(false);
    expect(CATALOG.entries.length).toBeGreaterThan(20);
  });
});
