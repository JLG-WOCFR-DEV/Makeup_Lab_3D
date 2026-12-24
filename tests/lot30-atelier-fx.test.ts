import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  CATALOG,
  FACE_GEMS,
  addFaceGems,
  applyShadeSwap,
  catalogEntry,
  createStudyLook,
  deferredLayersLook,
  faceGem,
  hasMakeupFx,
  lastActionIsFaceGem,
  lookFxProfile,
  makeupFxLook,
  paintMappingLook,
  popFaceGemGroup,
  shadeSwapEvent,
  skinApplicationProduct,
  stencilMask,
  withProductLayers,
  type BrushStroke,
  type CosmeticProduct,
  type MakeupLook,
} from '../packages/domain/src';
import { BRUSH_STENCIL, stencilDistance, type BrushStencil } from '../packages/domain/src/brush-stencil';
import { CREATIVE_CATALOG, creativeEntry } from '../packages/domain/src/creative-catalog';
import { parseLook } from '../packages/domain/src/parse-look';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { parseCanonicalOBJ, regionCode } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { contactArea, contactKernel } from '../packages/paint-engine/src/contact';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import {
  MAKEUP_FX_RENDER,
  duochromeShiftColor,
  fresnelWeight,
  fxProfile,
  glitterResponse,
  cellHash,
} from '../packages/paint-engine/src/makeup-fx';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { journalActions, replayGroup, rewindJournal } from '../apps/web-studio/src/history-rewind';
import { withoutLayerPaint } from '../apps/web-studio/src/layer-edits';
import { buildMirrorStroke } from '../apps/web-studio/src/brush-assist';
import { lookPrefix } from '../apps/web-studio/src/style-replay';
import { lightingPreset, LIGHTING_ORDER } from '../apps/web-studio/src/lighting';
import { FaceGems } from '../apps/web-studio/src/face-gems';
import { anchorPoint, surfacePaintAnchor } from '../apps/web-studio/src/surface-picking';
import { sameBits } from './same-bits';

/**
 * Lot 30 — Atelier FX : MakeupLook v0.25 (makeup-fx-v1, face-gems-v1, brush-contact-v3 / brush-stencil-v1).
 * Les ajouts sont facultatifs : les formats v0.1 à v0.24 et leurs bits restent ceux d'avant.
 */
const regions = new RegionMasks(
  parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
);
const shade = (id: string) => skinApplicationProduct((catalogEntry(id) ?? creativeEntry(id))!.product);
const yieldWork = async () => {};
const EXAMPLES = ['clean-girl', 'douyin', 'latte', 'old-hollywood', 'smoky', 'soft-glam'];

function inside(code: number, mask: Uint8Array) {
  const size = Math.round(Math.sqrt(mask.length));
  let sx = 0,
    sy = 0,
    n = 0;
  for (let i = 0; i < mask.length; i++)
    if (mask[i] === code) {
      sx += i % size;
      sy += Math.floor(i / size);
      n++;
    }
  let best = 0,
    distance = Infinity;
  for (let i = 0; i < mask.length; i++)
    if (mask[i] === code) {
      const d = ((i % size) - sx / n) ** 2 + (Math.floor(i / size) - sy / n) ** 2;
      if (d < distance) {
        distance = d;
        best = i;
      }
    }
  return { u: ((best % size) + 0.5) / size, v: 1 - (Math.floor(best / size) + 0.5) / size };
}

/** Étude neuve v0.21 (masque v8) avec un fard sur la paupière droite, un geste ; promue en v0.25 si `fx`. */
function study(products: CosmeticProduct[], options: { fx?: boolean; stencil?: BrushStencil } = {}) {
  let look = wideBrowsLook(deferredLayersLook(createStudyLook(products))) as MakeupLook;
  if (options.fx) look = makeupFxLook(look);
  const [main] = products;
  look = withProductLayers(look, main!, ['rightEyelid']) as MakeupLook;
  const layer = look.layers.find(entry => entry.productId === main!.id)!;
  const centre = inside(regionCode('rightEyelid'), regions.mask(look));
  const stroke: BrushStroke = {
    id: 'fard',
    layerId: layer.id,
    mode: 'deposit',
    radiusUV: 0.012,
    load: 0.65,
    seed: main!.parameters.seed,
    applicator: 'soft-brush',
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v1', flow: 1 },
    samples: [0, 1, 2].map(i => ({
      uv: { u: centre.u + (i - 1) * 0.003, v: centre.v },
      pressure: 0.8,
      angleRad: 0,
      tMs: i * 40,
      simulationTick: i,
    })),
  };
  if (options.stencil)
    stroke.contact = { model: 'brush-contact-v3', brush: 'shader', target: 'all', stencil: options.stencil };
  look.strokes.push(stroke);
  (look as { simulation: { tick: number } }).simulation.tick = 3;
  return { look: parseLook(JSON.stringify(look)), centre };
}
async function compose(look: MakeupLook) {
  const atlas = new PaintAtlas(1024, regions.mask(look), regions.gridsFor(look));
  atlas.configureSimulation(look);
  await replayFilmTimelineAsync(look, atlas, yieldWork);
  return { atlas, composed: atlas.compose(look, undefined, undefined, true, 'pigment-km-v1') };
}

describe('format MakeupLook v0.25', () => {
  it('promeut une étude v0.21 ou v0.24 au premier usage, sans changer les gestes ni le mapping', () => {
    const base = wideBrowsLook(deferredLayersLook(createStudyLook([shade('fard-bronze')])));
    expect(base.schemaVersion).toBe('0.21.0');
    const promoted = makeupFxLook(base);
    expect(promoted).toMatchObject({ schemaVersion: '0.25.0', shadeSwaps: [], faceGems: [] });
    expect('paintMapping' in promoted).toBe(false);
    expect(parseLook(JSON.stringify(promoted)).schemaVersion).toBe('0.25.0');
    const mapped = paintMappingLook(base, 'p1-regions-v9');
    const mappedFx = makeupFxLook(mapped);
    expect(mappedFx).toMatchObject({ schemaVersion: '0.25.0', paintMapping: { model: 'skin-uv1-repair-v1' } });
    expect(parseLook(JSON.stringify(mappedFx)).atlas.regionMaskVersion).toBe('p1-regions-v9');
    expect(makeupFxLook(promoted)).toBe(promoted);
    // Une étude plus ancienne que v0.21 n'est jamais convertie.
    expect(() => makeupFxLook(createStudyLook([shade('fard-bronze')]))).toThrow(/étude récente/);
  });

  it('relit sans changement les exemples v0.21/v0.22 et refuse les ajouts FX dans les formats antérieurs', () => {
    for (const id of EXAMPLES) {
      const text = readFileSync(`apps/web-studio/src/assets/style-examples/${id}.look.json`, 'utf8');
      const look = parseLook(text);
      expect(JSON.stringify(look)).toBe(JSON.stringify(JSON.parse(text)));
      expect(hasMakeupFx(look)).toBe(false);
      expect(lookFxProfile(look)).toEqual({ duochrome: false, glitter: false, fluorescence: false });
    }
    const { look } = study([shade('fard-bronze')]);
    expect(look.schemaVersion).toBe('0.21.0');
    // Gemmes, produit FX ou pochoir dans une v0.21 à v0.24 : refusés.
    expect(() => parseLook(JSON.stringify({ ...look, faceGems: [] }))).toThrow();
    const fxProduct = { ...look, products: [...look.products, shade('fard-duochrome-emeraude')] };
    expect(() => parseLook(JSON.stringify(fxProduct))).toThrow();
    const stencilled = structuredClone(look);
    Object.assign(stencilled.strokes[0]!, {
      contact: {
        model: 'brush-contact-v3',
        brush: 'shader',
        target: 'all',
        stencil: { model: 'brush-stencil-v1', shape: 'star', flip: false },
      },
    });
    expect(() => parseLook(JSON.stringify(stencilled))).toThrow();
    expect(parseLook(JSON.stringify(makeupFxLook(stencilled))).schemaVersion).toBe('0.25.0');
  });

  it('combine strass, remplacement de teinte, mapping et archive .makeup sans perte', async () => {
    const products = [shade('fard-bronze'), shade('lipstick-carmin')];
    const { look, centre } = study(products, { fx: true });
    let next: MakeupLook = addFaceGems(look, [faceGem(look, 'crystal', 'M', centre, 0.3, 1, 'gemme-1')]);
    next = applyShadeSwap(next, shadeSwapEvent(next, products[0]!.id, shade('fard-duochrome-emeraude'), 'swap-1'));
    expect(next.schemaVersion).toBe('0.25.0');
    next = addFaceGems(next, [
      faceGem(next, 'pearl', 'S', { u: 0.3, v: 0.5 }, 0, 2, 'gemme-2'),
      faceGem(next, 'pearl', 'S', { u: 0.7, v: 0.5 }, 0, 2, 'gemme-3'),
    ]);
    const parsed = parseLook(JSON.stringify(next));
    expect(parsed).toEqual(next);
    expect(lookFxProfile(parsed).duochrome).toBe(true);
    const { atlas } = await compose(parsed);
    const checkpoint = atlas.checkpoint(parsed);
    const mask = regions.mask(parsed);
    const reopened = await decodeProject(
      await encodeProject({ look: parsed, checkpoint, maskSha256: await sha256(mask) }),
    );
    expect(reopened.look).toEqual(parsed);
    expect(sameBits(reopened.checkpoint.scalar, checkpoint.scalar)).toBe(true);
    // Chronologie invalide : une gemme ancrée sur un geste inconnu est refusée.
    const broken = structuredClone(parsed);
    if (!hasMakeupFx(broken)) throw new Error('v0.25 attendue');
    broken.faceGems[0]!.afterStrokeId = 'inconnu';
    expect(() => parseLook(JSON.stringify(broken))).toThrow(/Strass/);
  });
});

describe('finis optiques makeup-fx-v1', () => {
  it('pondère le duochrome par Fresnel et fait tourner la teinte dans OKLab', () => {
    expect(fresnelWeight(1, 2.2)).toBe(0);
    expect(fresnelWeight(0, 2.2)).toBe(1);
    let previous = -1;
    for (let c = 1; c >= 0; c -= 0.1) {
      const w = fresnelWeight(c, 2.5);
      expect(w).toBeGreaterThan(previous);
      previous = w;
    }
    const product = shade('fard-duochrome-emeraude');
    const profile = fxProfile(product);
    expect(profile.strength).toBe(0.85);
    const tint = product.parameters.opticalTintLinear;
    const shifted = duochromeShiftColor(tint, 150);
    expect(shifted.every(value => value >= 0 && value <= 1)).toBe(true);
    expect(Math.max(...shifted.map((value, i) => Math.abs(value - tint[i]!)))).toBeGreaterThan(0.03);
    // Émeraude → violet : le bleu passe devant le vert.
    expect(shifted[2]).toBeGreaterThan(shifted[1]!);
    expect(fxProfile(shade('fard-bronze')).strength).toBe(0);
  });

  it('glitter-brdf-v2 scintille paillette par paillette entre deux vues à 5°', () => {
    const product = shade('paillettes-galaxie');
    const { density, sizeMm } = product.fx!.glitter!;
    const l = new THREE.Vector3(0.35, 0.45, 1).normalize().toArray() as [number, number, number];
    const peak = (MAKEUP_FX_RENDER.glitter.gain / (Math.PI * MAKEUP_FX_RENDER.glitter.alpha ** 2)) * l[2];
    const lit = (degrees: number) => {
      const angle = (degrees * Math.PI) / 180;
      const v = [Math.sin(angle), 0, Math.cos(angle)] as const;
      const cells = MAKEUP_FX_RENDER.glitter.faceMm / sizeMm;
      const set = new Set<string>();
      // Une lecture au germe de chaque cellule de Voronoï : 160 000 cellules, environ 30 cm² de peau.
      for (let y = 1000; y < 1400; y++)
        for (let x = 1000; x < 1400; x++) {
          const u = (x + cellHash(x, y, 22)) / cells,
            w = (y + cellHash(x, y, 23)) / cells;
          // Paillette « allumée » : au moins 20 % du pic de son lobe GGX.
          if (glitterResponse(u, w, density, sizeMm, l, v) > peak * 0.2) set.add(`${x}:${y}`);
        }
      return set;
    };
    const a = lit(0),
      b = lit(5);
    const union = new Set([...a, ...b]);
    const changed = [...union].filter(key => a.has(key) !== b.has(key)).length;
    expect(a.size).toBeGreaterThan(20);
    expect(b.size).toBeGreaterThan(20);
    // Plus de la moitié des paillettes allumées changent d'état : scintillement, pas un reflet continu.
    const scintillation = changed / union.size;
    console.info('glitter-brdf-v2, paillettes allumées à 0° / 5° :', a.size, b.size, 'changées :', scintillation);
    expect(scintillation).toBeGreaterThan(0.5);
    expect(glitterResponse(0.31, 0.31, 0, sizeMm, l, [0, 0, 1])).toBe(0);
  });

  it('compose les finis FX sur CPU sans toucher aux sorties historiques', async () => {
    const bronze = shade('fard-bronze');
    const plain = await compose(study([bronze]).look);
    const promoted = await compose(study([bronze], { fx: true }).look);
    // Sans fini FX : aucune sortie supplémentaire et les mêmes bits, que l'étude soit v0.21 ou v0.25.
    expect('fx' in plain.composed).toBe(false);
    expect('fx' in promoted.composed).toBe(false);
    for (const key of ['color', 'surface', 'transmit', 'finish'] as const)
      expect(sameBits(plain.composed[key], promoted.composed[key]), key).toBe(true);
    const duo = shade('fard-duochrome-emeraude');
    const fx = await compose(study([duo], { fx: true }).look);
    const out = fx.composed.fx!;
    expect(out).toBeDefined();
    let strongest = 0;
    for (let i = 3; i < out.duo.length; i += 4) strongest = Math.max(strongest, out.duo[i]!);
    expect(strongest).toBeGreaterThan(0);
    expect(strongest).toBeLessThanOrEqual(Math.round(255 * 0.85));
    // Le fard duochrome garde la même couleur de base que le solveur historique : seuls les reflets changent.
    expect(fx.composed.color.some(value => value > 0)).toBe(true);
    const glitter = await compose(study([shade('paillettes-galaxie')], { fx: true }).look);
    let density = 0;
    for (let i = 3; i < glitter.composed.fx!.glow.length; i += 4)
      density = Math.max(density, glitter.composed.fx!.glow[i]!);
    expect(density).toBeGreaterThan(0);
    // OP-13 : la densité tient sur 16 bits ; sur 8 bits, un semis léger était arrondi de 5 %.
    const { glow, tint } = glitter.composed.fx!;
    let fine = 0;
    for (let i = 3; i < glow.length; i += 4) if (tint[i]! > 0) fine++;
    expect(fine).toBeGreaterThan(0);
    expect(tint.every((value, i) => i % 4 !== 3 || value < 255)).toBe(true);
    const neon = await compose(study([shade('fard-neon-rose-uv')], { fx: true }).look);
    expect(neon.composed.fx!.glow.some((value, i) => i % 4 === 0 && value > 0)).toBe(true);
  });

  it('ajoute l’ambiance Club UV en fin de liste, seule à porter un éclairement UV', () => {
    expect(LIGHTING_ORDER.at(-1)).toBe('clubuv');
    expect(lightingPreset('clubuv').ultraviolet).toBe(1);
    for (const id of LIGHTING_ORDER.slice(0, -1)) expect(lightingPreset(id).ultraviolet ?? 0).toBe(0);
    // makeup-catalog-fx-v1 : neuf produits créatifs (dont le glass irisé du 10 décembre et le gel pailleté du 18 décembre), tous à fini FX, dans un fichier séparé du catalogue principal.
    const creative = CREATIVE_CATALOG.entries;
    expect(creative.length).toBe(9);
    expect(creative.every(entry => !!entry.product.fx)).toBe(true);
    expect(CATALOG.entries.some(entry => entry.product.fx)).toBe(false);
    expect(creative.some(entry => catalogEntry(entry.product.id))).toBe(false);
    // Un fini FX n'entre que dans une étude v0.25 : la v0.14 le refuse, sa promotion l'accepte.
    for (const { product } of creative) {
      const free = skinApplicationProduct(product);
      expect(() => parseLook(JSON.stringify(createStudyLook([free]))), product.id).toThrow();
      const promoted = makeupFxLook(wideBrowsLook(deferredLayersLook(createStudyLook([free]))));
      expect(parseLook(JSON.stringify(promoted)).schemaVersion, product.id).toBe('0.25.0');
    }
  });
});

describe('pochoirs brush-stencil-v1', () => {
  const stamp = { uv: { u: 0.5, v: 0.5 }, angleRad: 0, pressure: 1 } as Parameters<typeof contactArea>[0];
  it('six formes contenues dans l’empreinte, retournées par le miroir', () => {
    const v2 = contactArea(stamp, 0.02, { model: 'brush-contact-v2', brush: 'shader', target: 'all' });
    for (const shape of BRUSH_STENCIL.shapes) {
      const stencil: BrushStencil = { model: 'brush-stencil-v1', shape, flip: false };
      // Rien hors du disque 0,97 ; une vraie surface à l'intérieur.
      let outside = 0,
        covered = 0;
      for (let y = -1; y <= 1; y += 0.02)
        for (let x = -1; x <= 1; x += 0.02) {
          const mask = stencilMask(stencil, x, y);
          if (x * x + y * y > 0.97 * 0.97) outside = Math.max(outside, mask);
          else covered += mask;
        }
      expect(outside, shape).toBe(0);
      expect(covered / (Math.PI / 0.0004), shape).toBeGreaterThan(0.05);
      const area = contactArea(stamp, 0.02, { model: 'brush-contact-v3', brush: 'shader', target: 'all', stencil });
      expect(area, shape).toBeGreaterThan(0);
      // Le pochoir remplace la forme de l'applicateur, dans le disque historique de rayon `radiusUV`.
      expect(area, shape).toBeLessThan(Math.PI * 0.02 * 0.02);
      expect(v2).toBeGreaterThan(0);
      // Le miroir retourne la forme : même aire, poids échangés gauche ↔ droite.
      const flipped = { ...stencil, flip: true };
      expect(stencilMask(flipped, 0.4, 0.1)).toBe(stencilMask(stencil, -0.4, 0.1));
      expect(
        contactArea(stamp, 0.02, { model: 'brush-contact-v3', brush: 'shader', target: 'all', stencil: flipped }),
      ).toBeCloseTo(area, 12);
      expect(stencilDistance(shape, 0, 0)).toBeTypeOf('number');
    }
  });

  it('un pochoir ne change rien aux contacts v1/v2 et suit le dépôt réel', async () => {
    const grid = { resolution: 1024, x0: 0, y0: 0, width: 1024, height: 1024 } as Parameters<typeof contactKernel>[3];
    const v2 = contactKernel({ model: 'brush-contact-v2', brush: 'powder', target: 'all' }, stamp, 0.02, grid);
    const star = contactKernel(
      {
        model: 'brush-contact-v3',
        brush: 'powder',
        target: 'all',
        stencil: { model: 'brush-stencil-v1', shape: 'star', flip: false },
      },
      stamp,
      0.02,
      grid,
    );
    // Centre de l'empreinte : dans l'étoile. Entre deux branches (rayon 0,8, vers le bas) : hors de l'étoile.
    expect(star(512, 512)).toBeGreaterThan(0.5);
    expect(v2(512, 528)).toBeGreaterThan(0);
    expect(star(512, 528)).toBe(0);
    const stencil: BrushStencil = { model: 'brush-stencil-v1', shape: 'heart', flip: false };
    const { look } = study([shade('fard-bronze')], { fx: true, stencil });
    expect(look.schemaVersion).toBe('0.25.0');
    const { atlas } = await compose(look);
    const plainStudy = study([shade('fard-bronze')], { fx: true });
    const plain = await compose(plainStudy.look);
    const sum = (a: PaintAtlas, l: MakeupLook) => {
      const id = l.strokes[0]!.layerId;
      const field = a.materialFields.get(id) ?? a.fields.get(id)!;
      return field.reduce((total, value) => total + value, 0);
    };
    expect(sum(atlas, look)).toBeGreaterThan(0);
    expect(sum(atlas, look)).not.toBe(sum(plain.atlas, plainStudy.look));
  });

  it('le geste miroir retourne le pochoir', () => {
    const stencil: BrushStencil = { model: 'brush-stencil-v1', shape: 'wing', flip: false };
    const product = shade('fard-bronze');
    let look = wideBrowsLook(deferredLayersLook(createStudyLook([product]))) as MakeupLook;
    look = makeupFxLook(withProductLayers(look, product, ['rightEyelid', 'leftEyelid']));
    const right = look.layers.find(layer => layer.region === 'rightEyelid')!;
    const centre = inside(regionCode('rightEyelid'), regions.mask(look));
    const source: BrushStroke = {
      id: 'aile',
      layerId: right.id,
      mode: 'deposit',
      radiusUV: 0.01,
      load: 0.65,
      seed: 1,
      applicator: 'precision-tip',
      contact: { model: 'brush-contact-v3', brush: 'liner', target: 'all', stencil },
      samples: [{ uv: centre, pressure: 0.8, angleRad: 0, tMs: 0 }],
    };
    const mask = regions.mask(look);
    const plan = buildMirrorStroke(
      source,
      look,
      product,
      uv => {
        const size = Math.round(Math.sqrt(mask.length));
        const code = mask[Math.floor((1 - uv.v) * size) * size + Math.floor(uv.u * size)]!;
        return code === regionCode('leftEyelid')
          ? 'leftEyelid'
          : code === regionCode('rightEyelid')
            ? 'rightEyelid'
            : null;
      },
      undefined,
      0,
      0.65,
    );
    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.stroke.contact).toEqual({ ...source.contact, stencil: { ...stencil, flip: true } });
    expect(source.contact!.stencil!.flip).toBe(false);
  });
});

describe('strass face-gems-v1', () => {
  it('annule et rétablit une pose avec son miroir, dans l’ordre du journal', () => {
    const { look } = study([shade('fard-bronze')], { fx: true });
    const first = addFaceGems(look, [
      faceGem(look, 'star', 'L', { u: 0.35, v: 0.6 }, 0, 1, 'g1'),
      faceGem(look, 'star', 'L', { u: 0.65, v: 0.6 }, 0, 1, 'g2'),
    ]);
    expect(lastActionIsFaceGem(first)).toBe(true);
    const popped = popFaceGemGroup(first);
    expect(popped.gems.map(gem => gem.id)).toEqual(['g1', 'g2']);
    expect(popped.look.faceGems).toEqual([]);
    expect(addFaceGems(popped.look, popped.gems)).toEqual(first);
    // Un nettoyage après la pose : la dernière action n'est plus la gemme.
    const cleaned = structuredClone(first);
    cleaned.toolCleanEvents.push({ id: 'c1', productId: look.products[0]!.id, afterStrokeId: 'fard', tick: 3 });
    expect(lastActionIsFaceGem(parseLook(JSON.stringify(cleaned)))).toBe(false);
    // Historique visuel : les poses sont des actions du journal, retirées puis rendues en bloc.
    const later = addFaceGems(cleaned, [faceGem(cleaned, 'heart', 'S', { u: 0.5, v: 0.3 }, 0, 2, 'g3')]);
    const actions = journalActions(later).map(entry => entry.action.id);
    expect(actions).toEqual(['fard', 'g1', 'c1', 'g3']);
    const rewound = rewindJournal(later, 0);
    expect(hasMakeupFx(rewound.look) && rewound.look.faceGems).toEqual([]);
    expect(replayGroup(rewound.look, [...rewound.undone].reverse())).toEqual(later);
    expect(hasMakeupFx(lookPrefix(later, 0)) && (lookPrefix(later, 0) as { faceGems: unknown[] }).faceGems).toEqual([]);
  });

  it('ancre chaque gemme par barycentres : moins de 0,3 mm de la peau déformée, morphologie et mouvement', () => {
    const geometry = new THREE.PlaneGeometry(0.12, 0.12, 24, 24);
    const position = geometry.getAttribute('position');
    const bulge = new Float32Array(position.count * 3);
    const motion = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i);
      bulge[i * 3 + 2] = 0.012 * Math.exp(-(x * x + y * y) / 0.0012);
      motion[i * 3 + 1] = 0.004 * Math.sin(x * 40);
      motion[i * 3 + 2] = 0.003 * Math.cos(y * 50);
    }
    geometry.morphAttributes.position = [
      new THREE.Float32BufferAttribute(bulge, 3),
      new THREE.Float32BufferAttribute(motion, 3),
    ];
    geometry.morphTargetsRelative = true;
    const skin = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    skin.updateMorphTargets();
    skin.position.set(0.01, 0.02, 0.03);
    skin.updateMatrixWorld(true);
    const { look } = study([shade('fard-bronze')], { fx: true });
    const uvs = [
      { u: 0.5, v: 0.5 },
      { u: 0.37, v: 0.61 },
      { u: 0.62, v: 0.44 },
      { u: 0.81, v: 0.2 },
    ];
    const gems = addFaceGems(
      look,
      uvs.map((uv, i) => faceGem(look, FACE_GEMS.kinds[i % 4]!, FACE_GEMS.sizes[i % 3]!, uv, 0.2 * i, i + 1, `p${i}`)),
    );
    if (!hasMakeupFx(gems)) throw new Error('v0.25 attendue');
    const placed = new FaceGems();
    placed.set(gems.faceGems, skin, true);
    expect(placed.count).toBe(4);
    const measures: number[] = [];
    const initial = placed.worldPositions().map(point => point.clone());
    for (const influences of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0.4, -0.7],
    ]) {
      skin.morphTargetInfluences!.splice(0, 2, ...influences);
      placed.update();
      const gaps = placed.gaps();
      expect(gaps.every(Number.isFinite)).toBe(true);
      measures.push(...gaps);
      // La position suit le triangle déformé : point barycentrique recalculé à la main.
      const anchor = surfacePaintAnchor(skin, uvs[0]!, true)!;
      const expected = anchorPoint(skin, anchor).applyMatrix4(skin.matrixWorld);
      expect(placed.worldPositions()[0]!.distanceTo(expected)).toBeLessThan(1e-9);
    }
    // Les gemmes ont bougé avec la peau, et chaque dos reste à moins de 0,3 mm de la surface.
    expect(placed.worldPositions()[0]!.distanceTo(initial[0]!)).toBeGreaterThan(0.001);
    expect(Math.max(...measures)).toBeLessThan(0.0003);
    // Une édition directe des positions (morphologie) est suivie aussi.
    position.setZ(position.count >> 1, position.getZ(position.count >> 1) + 0.002);
    position.needsUpdate = true;
    placed.update();
    expect(Math.max(...placed.gaps())).toBeLessThan(0.0003);
    // Un changement de repère UV en place (paintUVVersion) invalide le cache et relocalise les gemmes.
    const uvAttr = geometry.getAttribute('uv');
    for (let i = 0; i < uvAttr.count; i++) uvAttr.setX(i, 1 - uvAttr.getX(i));
    uvAttr.needsUpdate = true;
    geometry.userData.paintUVVersion = 1;
    const beforeUvShift = placed.worldPositions()[1]!.clone();
    placed.set(gems.faceGems, skin, true);
    expect(placed.worldPositions()[1]!.distanceTo(beforeUvShift)).toBeGreaterThan(0.005);
    placed.dispose();
  });

  it('réancre les strass à l’effacement d’un calque et rejette les chronologies ou pochoirs invalides', () => {
    const products = [shade('fard-bronze'), shade('lipstick-carmin')];
    const { look, centre } = study(products, { fx: true });
    const withGem = addFaceGems(look, [faceGem(look, 'crystal', 'M', centre, 0, 1, 'gem-layer')]);
    // Effacer le calque portant le geste ancre le strass à null : le parseur et la frise restent valides.
    const cleared = withoutLayerPaint(withGem, new Set([look.layers[0]!.id]));
    expect(cleared).not.toBeNull();
    const parsed = parseLook(JSON.stringify(cleared));
    expect(hasMakeupFx(parsed) && parsed.faceGems[0]!.afterStrokeId).toBeNull();
    expect(journalActions(parsed).length).toBeGreaterThan(0);

    // Un strass ne peut pas compter un changement de teinte ancré sur un geste ultérieur.
    const withSwap = applyShadeSwap(
      withGem,
      shadeSwapEvent(withGem, products[0]!.id, shade('fard-duochrome-emeraude'), 'sw1'),
    );
    const badSwapOrder = structuredClone(withSwap);
    if (!hasMakeupFx(badSwapOrder)) throw new Error('v0.25 attendue');
    badSwapOrder.faceGems[0]!.afterStrokeId = null;
    badSwapOrder.faceGems[0]!.swapCount = 1;
    expect(() => parseLook(JSON.stringify(badSwapOrder))).toThrow(/Chronologie des strass/);

    // Deux strass d'un même groupe doivent partager le même ancrage (impossible d'encadrer un changement de teinte).
    const splitGroup = structuredClone(withSwap);
    if (!hasMakeupFx(splitGroup)) throw new Error('v0.25 attendue');
    splitGroup.faceGems.push({ ...splitGroup.faceGems[0]!, id: 'gem-layer-2', swapCount: 1 });
    expect(() => parseLook(JSON.stringify(splitGroup))).toThrow(/Chronologie des strass/);

    // Un pochoir graphique est refusé sur l'estompeur.
    const smudgeStencil = structuredClone(look);
    const smudgeStroke = smudgeStencil.strokes[0] as Record<string, unknown>;
    delete smudgeStroke.transfer;
    Object.assign(smudgeStroke, {
      mode: 'smudge',
      pickup: { model: 'brush-pickup-v1' },
      contact: {
        model: 'brush-contact-v3',
        brush: 'shader',
        target: 'all',
        stencil: { model: 'brush-stencil-v1', shape: 'star', flip: false },
      },
    });
    expect(() => parseLook(JSON.stringify(smudgeStencil))).toThrow(/Pochoir graphique/);
  });
});
