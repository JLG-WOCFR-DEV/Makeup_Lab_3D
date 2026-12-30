import { validateRanges } from '../../../packages/paint-engine/src/sparse-checkpoint';
import { allowsPaintRegion } from '../../../packages/domain/src/outer-skin';
import { isFuzzCoating } from '../../../packages/domain/src/surface-cosmetics';
import { GPUContact, tileGeometryKey } from './gpu-contact';
import { KernelQueue } from './kernel-queue';
import * as THREE from 'three/webgpu';
import { footprintReach } from '../../../packages/domain/src/skin-width';
import { hasPickup, hasCosmeticSurface } from '../../../packages/domain/src';
import {
  Fn,
  If,
  Loop,
  instanceIndex,
  storage,
  float,
  int,
  uint,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  mat3,
  mat4,
  texture,
  select,
  max,
  clamp,
  mix,
  step,
} from 'three/tsl';
import {
  buildPaintLayout,
  cellMask,
  tileResolution,
  type LayerTile,
  type PaintLayout,
} from '../../../packages/paint-engine/src/layout';
import { atlasMasks, type AtlasMasks, type RegionGridSource } from '../../../packages/paint-engine/src/density';
import { REGION_IDS } from '../../../packages/face-canonical/src/model';
import type { LayerGrid } from '../../../packages/paint-engine/src/grid';
import { strokeStamps, type Stamp } from '../../../packages/paint-engine/src/atlas';
import { FiniteBrushPlan, type BrushTransferReport } from '../../../packages/paint-engine/src/brush-transfer';
import { SEAM_NEIGHBOURS } from '../../../packages/paint-engine/src/grid';
import {
  emptyMaterialTotals,
  TileSums,
  filmProfile,
  FILM_HZ,
  replayFilmTimeline,
} from '../../../packages/paint-engine/src/film';
import type { BrushStroke, CosmeticProduct, MakeupLook, MakeupLayer, FlowEvent } from '../../../packages/domain/src';
import { lookTick, validateCheckpoint, type PaintCheckpoint } from '../../../packages/paint-engine/src/checkpoint';
import { FLOW_NEIGHBORS, flowEvents, flowIntervals, flowProfile } from '../../../packages/paint-engine/src/flow';
import { GPUPickup } from './gpu-pickup';
import { GPUMaterialTotals } from './gpu-material-totals';
import { pickupDuration } from '../../../packages/paint-engine/src/pickup';
import { isMicellarCottonStroke } from '../../../packages/paint-engine/src/micellar-cotton';
import { KM_MAX_DEPTH, kmCoefficients, type PigmentModel } from '../../../packages/paint-engine/src/optics';
import { sparkleProfile } from '../../../packages/paint-engine/src/sparkle';
import { fxProfile } from '../../../packages/paint-engine/src/makeup-fx';
import { BROW_COSMETICS, isBrowGelLayer } from '../../../packages/paint-engine/src/brow-cosmetics';

function buildCellCodesIncremental(
  layout: PaintLayout,
  masks: AtlasMasks,
  previousLayout: PaintLayout,
  previousCodes: Uint8Array,
): Uint8Array {
  const cells = new Uint8Array(layout.count);
  const byKey = new Map<string, { source: Uint8Array; tile: LayerTile }>();
  for (const tile of previousLayout.tiles) {
    const key = tileGeometryKey(tile);
    if (!byKey.has(key)) byKey.set(key, { source: previousCodes, tile });
  }
  for (const tile of layout.tiles) {
    const key = tileGeometryKey(tile);
    const reused = byKey.get(key);
    const length = tile.width * tile.height;
    if (reused) {
      cells.set(reused.source.subarray(reused.tile.offset, reused.tile.offset + length), tile.offset);
      continue;
    }
    if (tile.resolution === undefined) {
      for (let y = 0; y < tile.height; y++)
        for (let x = 0; x < tile.width; x++)
          cells[tile.offset + y * tile.width + x] = masks.mask[(tile.y + y) * layout.size + tile.x + x]!;
    } else {
      const region = REGION_IDS[tile.regionCode - 1]!,
        grid = masks.density!.grid(region, tile.resolution);
      if (grid.x0 !== tile.x || grid.y0 !== tile.y || grid.width !== tile.width || grid.height !== tile.height)
        throw new Error('Grille de région incompatible avec la disposition.');
      cells.set(grid.mask, tile.offset);
    }
    byKey.set(key, { source: cells, tile });
  }
  return cells;
}

const scalarUniform = () => uniform(0);
const colorUniform = () => uniform(new THREE.Color());
const productOptics = (product: CosmeticProduct) => ({
  profile: filmProfile(product),
  optics: kmCoefficients(product),
});
/**
 * Table des calques lue par la composition de la peau : le shader boucle sur ses lignes au lieu d'écrire chaque calque
 * en dur. Ajouter une zone ou un produit ne change donc plus le shader de la peau, que la carte graphique mettait
 * plusieurs secondes à recompiler. Sept vec4 par calque, dans l'ordre de composition :
 * 0 décalage, x, y, largeur · 1 hauteur, résolution (0 = atlas entier), code de région, opacité
 * 2 gloss, poudre, duvet, gel sourcils · 3 absorption, véhicule, rugosité sèche, spéculaire
 * 4 teinte, rugosité · 5 absorption KM · 6 diffusion KM
 */
const LAYER_ROWS = 7,
  LAYER_SLOTS = 64;
/**
 * makeup-fx-v1 : table séparée, lue seulement par `fx()` (surimpression de l'Atelier FX). Le shader de la peau ne la
 * référence jamais : sans fini FX, il reste identique. Lignes : 0 teinte décalée, intensité · 1 puissance de Fresnel,
 * densité et taille des paillettes · 2 émission UV · 3 couleur des reflets de paillettes.
 */
const FX_ROWS = 4;
/** Lignes de la table FX d'un produit ; zéros sans fini FX. */
const fxRows = (product: CosmeticProduct) => {
  const fx = fxProfile(product);
  return [...fx.shift, fx.strength, fx.power, fx.glitter, fx.sizeMm, 0, ...fx.fluorescence, 0, ...fx.tint, 0];
};
const readFloats = (attribute: THREE.StorageBufferAttribute, count: number) =>
  storage(attribute, 'float', count).toReadOnly();
const readVectors = (attribute: THREE.StorageBufferAttribute, count: number) =>
  storage(attribute, 'vec4', count).toReadOnly();
const countUniform = (value: number) => uniform(value, 'int');
const maskSample = (mask: THREE.Texture, coordinates: THREE.Node<'vec2'>) => texture(mask, coordinates);
interface SurfaceView {
  state: ReturnType<typeof readFloats>;
  material: ReturnType<typeof readVectors>;
  cells: ReturnType<typeof readFloats>;
  rows: ReturnType<typeof readVectors>;
  fx: ReturnType<typeof readVectors>;
  masks: ReturnType<typeof maskSample>[];
  layers: ReturnType<typeof countUniform>;
  before: ReturnType<typeof scalarUniform>;
  pigmentModel: ReturnType<typeof scalarUniform>;
  cosmeticSurface: ReturnType<typeof scalarUniform>;
  opacity: Map<string, ReturnType<typeof scalarUniform>>;
  tint: Map<string, ReturnType<typeof colorUniform>>;
  signature: string;
}

/** GPU state is authoritative. CPU readback is used for inspection, never for painting or face rendering. */
export class GPUPaintAtlas {
  readonly layout;
  readonly attribute: THREE.StorageBufferAttribute;
  /** vec4(pigment, binder, vehicle, vehicle+released), separate from historical scalar state. */
  readonly materialAttribute: THREE.StorageBufferAttribute;
  private state;
  private materialState;
  private materialMode = uniform(0);
  private materialProfile = uniform(new THREE.Vector3());
  private smudgeMobility = uniform(1);
  private dryDuration = uniform(0);
  private dryKernel;
  private flowScratch: THREE.StorageBufferAttribute | null = null;
  private flowKernel: THREE.ComputeNode | null = null;
  private flowCopyKernel: THREE.ComputeNode | null = null;
  private flowConfig: FlowEvent[] = [];
  private pickup: GPUPickup | null = null;
  private materialTotals: GPUMaterialTotals | null = null;
  tick = 0;
  hasMaterial = false;
  private maskTexture: THREE.DataTexture;
  /** Region code of every storage cell, at its tile's own resolution (atlas-density-v1) or the atlas. */
  private cellCodes: Uint8Array;
  private cellAttribute: THREE.StorageBufferAttribute;
  private cells;
  private contact: GPUContact;
  private tileExtent = uniform(0);
  private crop = uniform(new THREE.Vector4(0, 0, 1, 1));
  private tile = uniform(new THREE.Vector4(0, 0, 1, 0));
  private brush = uniform(new THREE.Vector4(0, 0, 1, 0.6));
  private amount = uniform(0.65);
  private region = uniform(1, 'uint');
  private seed = uniform(41, 'uint');
  private powder = uniform(1);
  private grainAmplitude = uniform(0.7);
  private grainOffset = uniform(0.65);
  private erase = uniform(0);
  private zeroKernel;
  private depositKernel;
  /** kernel-queue-v1 : les empreintes d'un geste partent ensemble. */
  readonly queue: KernelQueue;
  private smudgeKernel;
  private layerTable = new Float32Array(LAYER_SLOTS * LAYER_ROWS * 4);
  private layerAttribute = new THREE.StorageBufferAttribute(this.layerTable, 4);
  private fxTable = new Float32Array(LAYER_SLOTS * FX_ROWS * 4);
  private fxAttribute = new THREE.StorageBufferAttribute(this.fxTable, 4);
  /** Nœuds lus par les matériaux ; hérités du moteur précédent quand leur shader est le même. */
  private view: SurfaceView;
  private layerSlot = new Map<string, number>();
  readonly nodes;
  private previewScene = new THREE.Scene();
  private previewCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private previewTarget: THREE.RenderTarget;
  private previewMaterial = new THREE.MeshBasicNodeMaterial();
  private previewGeometry = new THREE.PlaneGeometry(2, 2);
  readonly previewSize: number;
  private disposed = false;
  private previewMode: 'color' | 'surface' | 'skin' | 'brows' | 'sparkle' = 'color';
  private products: Map<string, CosmeticProduct>;
  private layers: Map<string, MakeupLayer>;
  private tiles: Map<string, LayerTile>;
  private budgetGrids = new Map<string, LayerGrid>();
  private brushPlan: FiniteBrushPlan | null = null;
  lastTransfer: BrushTransferReport | null = null;

  constructor(
    private renderer: THREE.WebGPURenderer,
    readonly size: number,
    readonly mask: Uint8Array,
    public look: MakeupLook,
    checkpoint?: PaintCheckpoint,
    regionGrids?: RegionGridSource,
    previous?: GPUPaintAtlas,
  ) {
    const masks = atlasMasks(look, size, mask, (region, resolution) => {
      if (!regionGrids) throw new Error('Grilles de régions absentes pour un atlas adaptatif.');
      return regionGrids(region, resolution);
    });
    this.layout = buildPaintLayout(size, mask, look.layers, masks.density);
    const canReusePrevious = !!previous && !previous.disposed && previous.mask === mask;
    const twin =
      canReusePrevious && JSON.stringify(previous.layout) === JSON.stringify(this.layout) ? previous : undefined;
    this.cellCodes = twin
      ? twin.cellCodes
      : canReusePrevious && previous.layout.tiles.length > 0
        ? buildCellCodesIncremental(this.layout, masks, previous.layout, previous.cellCodes)
        : cellMask(this.layout, masks);
    this.contact = new GPUContact(
      this.layout,
      this.cellCodes,
      twin ? twin.contact : canReusePrevious ? previous.contact : undefined,
      twin || !canReusePrevious ? undefined : previous.layout,
    );
    this.cellAttribute = new THREE.StorageBufferAttribute(Float32Array.from(this.cellCodes), 1);
    this.cells = storage(this.cellAttribute, 'float', this.layout.count).toReadOnly();
    if (checkpoint) validateCheckpoint(checkpoint, look, this.layout);
    this.products = new Map(look.products.map(p => [p.id, p]));
    this.layers = new Map(look.layers.map(l => [l.id, l]));
    this.tiles = new Map(this.layout.tiles.map(t => [t.id, t]));
    this.attribute = new THREE.StorageBufferAttribute(
      checkpoint ? checkpoint.scalar.slice() : new Float32Array(this.layout.count),
      1,
    );
    this.state = storage(this.attribute, 'float', this.layout.count);
    this.materialAttribute = new THREE.StorageBufferAttribute(
      checkpoint ? checkpoint.material.slice() : new Float32Array(this.layout.count * 4),
      4,
    );
    this.materialState = storage(this.materialAttribute, 'vec4', this.layout.count);
    let pixels: Uint8Array;
    if (canReusePrevious && (previous.maskTexture.image as { data?: Uint8Array } | undefined)?.data) {
      pixels = new Uint8Array((previous.maskTexture.image as { data: Uint8Array }).data);
    } else {
      pixels = new Uint8Array(size * size * 4);
      for (let i = 0; i < mask.length; i++) {
        pixels[i * 4] = mask[i]!;
        pixels[i * 4 + 3] = 255;
      }
    }
    this.maskTexture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
    this.maskTexture.minFilter = this.maskTexture.magFilter = THREE.NearestFilter;
    this.maskTexture.flipY = false;
    this.maskTexture.needsUpdate = true;

    this.queue = new KernelQueue(renderer);
    this.zeroKernel = Fn(() => {
      this.state.element(instanceIndex).assign(0);
      this.materialState.element(instanceIndex).assign(vec4(0));
    })().compute(this.layout.count);
    this.dryKernel = Fn(() => {
      for (const tile of this.layout.tiles) {
        const profile = filmProfile(this.products.get(this.layers.get(tile.id)!.productId)!);
        if (!profile.dryingRate) continue;
        If(
          instanceIndex
            .greaterThanEqual(tile.offset)
            .and(instanceIndex.lessThan(tile.offset + tile.width * tile.height)),
          () => {
            const old = this.materialState.element(instanceIndex).toVar();
            const vehicle = old.z.mul(this.dryDuration.mul(-profile.dryingRate).exp());
            this.materialState.element(instanceIndex).assign(vec4(old.xy, vehicle, old.w));
          },
        );
      }
    })().compute(this.layout.count);
    this.depositKernel = Fn(() => {
      const cropWidth = uint(this.crop.z),
        cropHeight = uint(this.crop.w);
      If(instanceIndex.lessThan(cropWidth.mul(cropHeight)), () => {
        const x = int(instanceIndex.mod(cropWidth)).add(int(this.crop.x));
        const y = int(instanceIndex.div(cropWidth)).add(int(this.crop.y));
        // The crop lies inside the tile: every cell has an index and its own region code.
        const index = uint(this.tile.w)
          .add(uint(y.sub(int(this.tile.y))).mul(uint(this.tile.z)))
          .add(uint(x.sub(int(this.tile.x))));
        const code = uint(this.cells.element(index));
        const dx = float(x).add(0.5).sub(this.brush.x),
          dy = float(y).add(0.5).sub(this.brush.y);
        const d = dx.mul(dx).add(dy.mul(dy)).sqrt().div(this.brush.z);
        const covered = this.contact.covers(dx.div(this.brush.z), dy.negate().div(this.brush.z), d.lessThan(1));
        If(code.equal(this.region).and(covered), () => {
          const n0 = uint(x)
            .bitXor(this.seed)
            .mul(uint(374761393))
            .bitXor(uint(y).mul(uint(668265263)));
          const n1 = n0.bitXor(n0.shiftRight(uint(13))).mul(uint(1274126177));
          const noise = float(n1.bitXor(n1.shiftRight(uint(16)))).div(4294967295);
          const grain = mix(float(1), noise.mul(this.grainAmplitude).add(this.grainOffset), this.powder);
          const falloff = this.contact.weight(
            index,
            dx.div(this.brush.z),
            dy.negate().div(this.brush.z),
            max(float(1).sub(d.mul(d)), 0).pow(mix(float(0.7), float(2.8), this.powder)),
          );
          const old = this.state.element(index);
          const deposited = falloff.mul(this.brush.w).mul(this.amount).mul(0.18).mul(grain);
          const erased = old.mul(max(float(1).sub(falloff.mul(this.brush.w).mul(0.55)), 0));
          If(this.materialMode.greaterThan(0.5), () => {
            const material = this.materialState.element(index).toVar();
            If(this.erase.greaterThan(0.5), () => {
              old.assign(erased);
              const kept = material.xyz.mul(max(float(1).sub(falloff.mul(this.brush.w).mul(0.55)), 0));
              this.materialState
                .element(index)
                .assign(vec4(kept, material.w.add(material.xy.sub(kept.xy).dot(vec2(1)))));
            }).Else(() => {
              this.materialState
                .element(index)
                .assign(
                  vec4(
                    material.xyz.add(this.materialProfile.mul(deposited)),
                    material.w.add(deposited.mul(this.materialProfile.z)),
                  ),
                );
            });
          }).Else(() => {
            old.assign(mix(old.add(deposited), erased, this.erase));
          });
        });
      });
    })().compute(this.layout.count);

    // One invocation preserves the exact ordered exchange used by the original CPU reference.
    // This compatibility path is serial; qualify its cost before replacing it with a parallel stencil.
    this.smudgeKernel = Fn(() => {
      Loop(
        { start: int(this.crop.y), end: int(this.crop.y.add(this.crop.w)), type: 'int' },
        { start: int(this.crop.x), end: int(this.crop.x.add(this.crop.z)), type: 'int' },
        ({ i: y, j: x }) => {
          const index = uint(this.tile.w)
            .add(uint(y.sub(int(this.tile.y))).mul(uint(this.tile.z)))
            .add(uint(x.sub(int(this.tile.x))));
          const code = uint(this.cells.element(index));
          const distance = vec2(float(x).add(0.5), float(y).add(0.5)).sub(this.brush.xy).length();
          If(code.equal(this.region).and(distance.lessThanEqual(this.brush.z)), () => {
            for (const [dx, dy] of [
              [1, 0],
              [0, 1],
            ]) {
              const nx = x.add(dx!),
                ny = y.add(dy!);
              // Region cells never leave their tile: a neighbor outside it is not in the region.
              If(
                nx
                  .lessThan(int(this.tile.x).add(int(this.tile.z)))
                  .and(ny.lessThan(int(this.tile.y).add(int(this.tileExtent)))),
                () => {
                  const j = uint(this.tile.w)
                    .add(uint(ny.sub(int(this.tile.y))).mul(uint(this.tile.z)))
                    .add(uint(nx.sub(int(this.tile.x))));
                  const neighborCode = uint(this.cells.element(j));
                  If(neighborCode.equal(this.region), () => {
                    const transfer = this.state
                      .element(index)
                      .sub(this.state.element(j))
                      .mul(0.24)
                      .mul(this.brush.w)
                      .toVar();
                    this.state.element(index).subAssign(transfer);
                    this.state.element(j).addAssign(transfer);
                    If(this.materialMode.greaterThan(0.5), () => {
                      const a = this.materialState.element(index).toVar(),
                        b = this.materialState.element(j).toVar();
                      const wet = a.z
                        .add(b.z)
                        .div(max(a.xyz.add(b.xyz).dot(vec3(1)).mul(this.materialProfile.z), 1e-12))
                        .clamp(0, 1);
                      const mobility = this.smudgeMobility.mul(mix(wet.mul(0.9).add(0.1), float(1), this.powder));
                      const moved = a.xyz.sub(b.xyz).mul(0.24).mul(this.brush.w).mul(mobility);
                      this.materialState.element(index).assign(vec4(a.xyz.sub(moved), a.w.sub(moved.z)));
                      this.materialState.element(j).assign(vec4(b.xyz.add(moved), b.w.add(moved.z)));
                    });
                  });
                },
              );
            }
          });
        },
      );
    })().compute(1);

    if (look.layers.length > LAYER_SLOTS) throw new Error('Trop de calques pour la composition GPU.');
    // Seuls le duvet et le gel des sourcils écrivent encore leurs calques en dur : tant qu'ils ne changent pas,
    // le shader des matériaux est le même et le moteur suivant reprend ces nœuds au lieu d'en créer.
    const direct = [...look.layers]
      .sort((a, b) => a.order - b.order)
      .filter(
        layer =>
          isFuzzCoating(this.products.get(layer.productId)!) ||
          isBrowGelLayer(this.products.get(layer.productId)!, layer.region),
      );
    const signature = JSON.stringify([
      size,
      direct.map(layer => {
        const tile = this.tiles.get(layer.id)!,
          product = this.products.get(layer.productId)!;
        return [
          layer.id,
          isFuzzCoating(product),
          isBrowGelLayer(product, layer.region),
          tile.offset,
          tile.x,
          tile.y,
          tile.width,
          tile.height,
          tile.resolution ?? null,
          tile.regionCode,
          filmProfile(product).absorption,
        ];
      }),
    ]);
    this.view =
      previous && !previous.disposed && previous.view.signature === signature
        ? previous.view
        : {
            state: readFloats(this.attribute, this.layout.count),
            material: readVectors(this.materialAttribute, this.layout.count),
            cells: readFloats(this.cellAttribute, this.layout.count),
            rows: readVectors(this.layerAttribute, LAYER_SLOTS * LAYER_ROWS),
            fx: readVectors(this.fxAttribute, LAYER_SLOTS * FX_ROWS),
            masks: [],
            layers: countUniform(look.layers.length),
            before: scalarUniform(),
            pigmentModel: scalarUniform(),
            cosmeticSurface: scalarUniform(),
            opacity: new Map(direct.map(layer => [layer.id, uniform(layer.visible ? layer.opacity : 0)])),
            tint: new Map(
              direct.map(layer => [
                layer.id,
                uniform(new THREE.Color(...this.products.get(layer.productId)!.parameters.opticalTintLinear)),
              ]),
            ),
            signature,
          };
    [...look.layers]
      .sort((a, b) => a.order - b.order)
      .forEach((layer, slot) => {
        const product = this.products.get(layer.productId)!,
          tile = this.tiles.get(layer.id)!,
          profile = filmProfile(product),
          optics = kmCoefficients(product);
        this.layerSlot.set(layer.id, slot);
        this.layerTable.set(
          [
            tile.offset,
            tile.x,
            tile.y,
            tile.width,
            tile.height,
            tile.resolution ?? 0,
            tile.regionCode,
            layer.visible ? layer.opacity : 0,
            product.family === 'gloss' ? 1 : 0,
            product.family === 'powder' ? 1 : 0,
            isFuzzCoating(product) ? 1 : 0,
            isBrowGelLayer(product, layer.region) ? 1 : 0,
            profile.absorption,
            profile.vehicle,
            profile.dryRoughness,
            product.parameters.specular,
            ...product.parameters.opticalTintLinear,
            product.parameters.roughness,
            // makeup-sparkle-v1 : w des lignes 5 et 6 (paillettes, micro-nacre), lus seulement par `sparkleNode()`.
            ...optics.absorption,
            sparkleProfile(product).glitter,
            ...optics.scattering,
            sparkleProfile(product).pearl,
          ],
          slot * LAYER_ROWS * 4,
        );
        this.fxTable.set(fxRows(product), slot * FX_ROWS * 4);
      });
    // L'aperçu de l'atlas appartient à ce moteur : son masque ne suit pas les matériaux.
    const shared = this.view.masks.length;
    this.nodes = this.surfaceNodes();
    this.view.masks.length = shared;
    this.previewSize = Math.min(size, 256);
    this.previewTarget = new THREE.RenderTarget(this.previewSize, this.previewSize, {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
    });
    this.previewMaterial.fragmentNode = vec4(this.nodes.color, this.nodes.alpha);
    this.previewScene.add(new THREE.Mesh(this.previewGeometry, this.previewMaterial));
    this.previewCamera.position.z = 1;
    if (hasPickup(look))
      this.pickup = new GPUPickup(
        this.renderer,
        this.size,
        this.cells,
        this.state,
        this.materialState,
        look.products,
        checkpoint?.brush,
        this.contact,
        this.layout.count,
      );
    if (checkpoint) {
      this.tick = checkpoint.tick;
      this.hasMaterial = checkpoint.material.some(value => value !== 0);
    } else this.reset();
    this.configureSimulation(look);
  }

  surfaceNodes(
    coordinates: THREE.Node<'vec2'> = uv(),
    nativeBase?: THREE.Node<'vec3'>,
    nativeRoughness?: THREE.Node<'float'>,
  ) {
    const pixel = vec2(coordinates.x.mul(this.size).floor(), float(1).sub(coordinates.y).mul(this.size).floor()).clamp(
      0,
      this.size - 1,
    );
    const valid = coordinates.x
      .greaterThanEqual(0)
      .and(coordinates.x.lessThanEqual(1))
      .and(coordinates.y.greaterThanEqual(0))
      .and(coordinates.y.lessThanEqual(1));
    // Region codes are small exact floats here; storage indices remain uint below.
    // Keeping this select float avoids mixed u32/f32 comparison inference in WGSL.
    const maskNode = maskSample(this.maskTexture, vec2(coordinates.x, float(1).sub(coordinates.y)));
    this.view.masks.push(maskNode);
    const regionCode = select(valid, maskNode.r.mul(255).round(), float(0));
    const isLip = regionCode.equal(3).or(regionCode.equal(4));
    const row = (slot: THREE.Node<'int'>, line: number) => this.view.rows.element(slot.mul(LAYER_ROWS).add(line));
    // Les calques de la région du fragment, dans l'ordre de composition. Un calque d'une autre région ne contribue pas :
    // il est écarté avant toute lecture de ses champs.
    // Valeurs partagées matérialisées au début de chaque fonction : une expression évaluée paresseusement dans une
    // branche serait réutilisée à tort hors de cette branche.
    const reader = () => {
      const region = regionCode.toVar(),
        at = pixel.toVar(),
        point = vec2(coordinates).toVar();
      const eachLayer = (
        visit: (slot: THREE.Node<'int'>, tile: THREE.Node<'vec4'>, shape: THREE.Node<'vec4'>) => void,
      ) =>
        Loop({ start: int(0), end: this.view.layers, type: 'int' }, ({ i }) => {
          const shape = row(i, 1).toVar();
          If(shape.z.equal(region), () => visit(i, row(i, 0).toVar(), shape));
        });
      // Cellule d'un calque sous ce fragment, et appartenance du fragment à sa région. Une tuile historique lit le pixel
      // de l'atlas ; une tuile dense lit sa propre grille, décalée de 1e-3 cellule comme la référence CPU.
      const cellOf = (tile: THREE.Node<'vec4'>, shape: THREE.Node<'vec4'>) => {
        const offset = tile.x,
          tileX = tile.y,
          tileY = tile.z,
          width = tile.w,
          height = shape.x,
          resolution = shape.y,
          code = shape.z;
        const index = uint(0).toVar(),
          member = float(1).toVar();
        If(resolution.lessThan(0.5), () => {
          const x = clamp(at.x.sub(tileX), 0, width.sub(1)),
            y = clamp(at.y.sub(tileY), 0, height.sub(1));
          index.assign(uint(y.mul(width).add(x).add(offset)));
        }).Else(() => {
          const localX = point.x.mul(resolution).sub(1e-3).floor().sub(tileX),
            localY = float(1).sub(point.y).mul(resolution).sub(1e-3).floor().sub(tileY);
          const inside = localX
            .greaterThanEqual(0)
            .and(localX.lessThan(width))
            .and(localY.greaterThanEqual(0))
            .and(localY.lessThan(height));
          // Frontières entre régions de résolutions différentes : le fragment suit la région du masque de l'atlas et lit
          // la plus proche cellule de cette région, dans l'ordre de SEAM_NEIGHBOURS comme la référence CPU.
          const cx = clamp(localX, 0, width.sub(1)).toVar(),
            cy = clamp(localY, 0, height.sub(1)).toVar();
          index.assign(uint(cy.mul(width).add(cx).add(offset)));
          member.assign(select(inside, float(this.view.cells.element(index).equal(code)), float(0)));
          If(member.lessThan(0.5), () => {
            for (const [dx, dy] of SEAM_NEIGHBOURS) {
              const x = cx.add(dx),
                y = cy.add(dy);
              const candidate = uint(
                clamp(y, 0, height.sub(1))
                  .mul(width)
                  .add(clamp(x, 0, width.sub(1)))
                  .add(offset),
              );
              const usable = x
                .greaterThanEqual(0)
                .and(x.lessThan(width))
                .and(y.greaterThanEqual(0))
                .and(y.lessThan(height))
                .and(this.view.cells.element(candidate).equal(code));
              If(member.lessThan(0.5).and(usable), () => {
                index.assign(candidate);
                member.assign(1);
              });
            }
          });
        });
        return { index, member };
      };
      // layer-filter-v1 : une tuile dense plus grossière que l'atlas se lit en bilinéaire sur ses quatre cellules de la
      // même région, poids renormalisés ; sans voisine utilisable, la cellule de `cellOf` reste. Même règle que
      // `PaintAtlas.filterReader` côté CPU. Les champs ne changent pas.
      const read = (tile: THREE.Node<'vec4'>, shape: THREE.Node<'vec4'>) => {
        const { index, member } = cellOf(tile, shape);
        const amount = this.view.state.element(index).toVar(),
          material = this.view.material.element(index).toVar();
        const resolution = shape.y;
        If(resolution.greaterThan(0.5).and(resolution.lessThan(this.size)).and(member.greaterThan(0.5)), () => {
          const offset = tile.x,
            tileX = tile.y,
            tileY = tile.z,
            width = tile.w,
            height = shape.x,
            code = shape.z;
          const fx = point.x.mul(resolution).sub(0.5).sub(tileX).toVar(),
            fy = float(1).sub(point.y).mul(resolution).sub(0.5).sub(tileY).toVar();
          const x0 = fx.floor().toVar(),
            y0 = fy.floor().toVar(),
            wx = fx.sub(x0).toVar(),
            wy = fy.sub(y0).toVar();
          const total = float(0).toVar(),
            sumAmount = float(0).toVar(),
            sumMaterial = vec4(0).toVar();
          for (const [dx, dy] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ] as const) {
            const x = x0.add(dx),
              y = y0.add(dy);
            const candidate = uint(
              clamp(y, 0, height.sub(1))
                .mul(width)
                .add(clamp(x, 0, width.sub(1)))
                .add(offset),
            );
            const usable = x
              .greaterThanEqual(0)
              .and(x.lessThan(width))
              .and(y.greaterThanEqual(0))
              .and(y.lessThan(height))
              .and(this.view.cells.element(candidate).equal(code));
            const weight = select(
              usable,
              (dx ? wx : float(1).sub(wx)).mul(dy ? wy : float(1).sub(wy)),
              float(0),
            ).toVar();
            total.addAssign(weight);
            sumAmount.addAssign(weight.mul(this.view.state.element(candidate)));
            sumMaterial.addAssign(this.view.material.element(candidate).mul(weight));
          }
          If(total.greaterThan(1e-6), () => {
            amount.assign(sumAmount.div(total));
            material.assign(sumMaterial.div(total));
          });
        });
        return { amount, material, member };
      };
      return { eachLayer, cellOf, read };
    };
    // Une seule boucle pour les trois sorties (couleur, surface, influence sur la peau) : chaque champ d'un calque est lu
    // et filtré une fois par fragment au lieu de trois. Formules et ordre de composition inchangés.
    const composite = Fn(() => {
      const background = (nativeBase ?? select(isLip, vec3(0.43, 0.25, 0.23), vec3(0.52, 0.4, 0.32))).toVar();
      const color = background.toVar(),
        absorption = vec3(0).toVar(),
        scattering = vec3(0).toVar();
      const roughness = (nativeRoughness ?? select(isLip, float(0.5), float(0.58))).toVar(),
        gloss = float(0).toVar(),
        specular = float(1).toVar();
      // Makeup seen by the skin (skin-shading-v1): pores filled by creams and gloss, powder coverage, pigment coverage.
      const poreFill = float(0).toVar(),
        powder = float(0).toVar(),
        uncovered = float(1).toVar();
      const { eachLayer, read } = reader();
      eachLayer((slot, tile, shape) => {
        const kind = row(slot, 2).toVar();
        // Le duvet ne compose pas la peau ; un gel de sourcils n'y contribue que par sa couleur.
        const coloured = kind.x.add(kind.z).lessThan(0.5).toVar(),
          surfaced = kind.z.add(kind.w).lessThan(0.5).toVar();
        If(coloured.or(surfaced), () => {
          const { amount, material, member } = read(tile, shape);
          const profile = row(slot, 3).toVar(),
            tint = row(slot, 4).toVar();
          const visible = shape.w.mul(float(1).sub(this.view.before)).mul(member).toVar();
          const depth = amount.mul(2.3).add(material.x.mul(profile.x)).toVar();
          If(coloured, () => {
            const alpha = float(1).sub(depth.negate().exp()).mul(visible);
            color.assign(mix(color, tint.rgb, alpha));
            // pigment-km-v1: the products of a texel form one mixed film; K and S add up.
            absorption.addAssign(row(slot, 5).rgb.mul(depth.mul(visible)));
            scattering.addAssign(row(slot, 6).rgb.mul(depth.mul(visible)));
          });
          If(surfaced, () => {
            const thickness = material.xyz.dot(vec3(1)).toVar(),
              total = amount.add(thickness).toVar();
            const wet = material.z
              .div(max(thickness.mul(profile.y), 1e-12))
              .clamp(0, 1)
              .toVar();
            const fraction = thickness.div(max(total, 1e-12)).toVar();
            const alpha = float(1).sub(total.mul(-2.3).exp()).mul(visible).toVar();
            const baseRoughness = tint.w;
            const target = select(
              thickness.greaterThan(0),
              baseRoughness.add(float(1).sub(wet).mul(profile.z).mul(fraction)).min(0.98),
              baseRoughness,
            );
            roughness.assign(mix(roughness, target, alpha));
            specular.assign(mix(specular, profile.w, alpha.mul(this.view.cosmeticSurface)));
            If(kind.x.greaterThan(0.5), () => {
              gloss.assign(
                max(gloss, alpha.mul(float(1).sub(fraction.mul(float(1).sub(wet.mul(0.65).add(0.35).mul(profile.w)))))),
              );
            }).Else(() => {
              gloss.mulAssign(float(1).sub(alpha.mul(this.view.cosmeticSurface)));
            });
            If(kind.y.greaterThan(0.5), () => {
              powder.assign(max(powder, alpha));
            }).Else(() => {
              poreFill.assign(max(poreFill, alpha));
            });
            If(kind.x.lessThan(0.5), () => {
              uncovered.mulAssign(float(1).sub(float(1).sub(depth.negate().exp()).mul(visible)));
            });
          });
        });
      });
      // Kubelka layer over the skin, written with sinh(q)/q so that q → 0 stays finite.
      const q = absorption.mul(absorption).add(absorption.mul(scattering).mul(2)).sqrt().min(KM_MAX_DEPTH).toVar();
      const expQ = q.exp(),
        expMinusQ = q.negate().exp();
      // Per-channel blend, not a vector select: the series below 1e-2, the exponential form above.
      const shq = mix(
        q
          .mul(q)
          .div(6)
          .add(q.mul(q).mul(q.mul(q)).div(120))
          .add(1),
        expQ.sub(expMinusQ).div(q.mul(2).max(1e-30)),
        step(float(1e-2), q),
      );
      const denominator = scattering.add(absorption).mul(shq).add(expQ.add(expMinusQ).mul(0.5)).toVar();
      const reflectance = scattering.mul(shq).div(denominator).toVar(),
        transmittance = float(1).div(denominator);
      const km = reflectance.add(
        transmittance
          .mul(transmittance)
          .mul(background)
          .div(float(1).sub(reflectance.mul(background))),
      );
      return mat3(
        mix(color, km, this.view.pigmentModel),
        vec3(roughness, gloss, specular),
        vec3(poreFill, powder, float(1).sub(uncovered)),
      );
    })();
    // makeup-sparkle-v1 : boucle distincte, construite seulement si le matériau la demande ; sans elle le shader reste
    // celui d'avant. Même couverture que le facteur spéculaire, même lecture des champs que la composition et que le CPU.
    const sparkle = () =>
      Fn(() => {
        const glitter = float(0).toVar(),
          pearl = float(0).toVar();
        const { eachLayer, read } = reader();
        eachLayer((slot, tile, shape) => {
          const kind = row(slot, 2).toVar();
          If(kind.z.add(kind.w).lessThan(0.5), () => {
            const { amount, material, member } = read(tile, shape);
            const visible = shape.w.mul(float(1).sub(this.view.before)).mul(member).toVar();
            const total = amount.add(material.xyz.dot(vec3(1))).toVar();
            const alpha = float(1).sub(total.mul(-2.3).exp()).mul(visible).toVar();
            glitter.assign(mix(glitter, row(slot, 5).w, alpha));
            pearl.assign(mix(pearl, row(slot, 6).w, alpha));
          });
        });
        return vec2(glitter, pearl);
      })();
    // makeup-fx-v1 : boucle distincte, construite seulement par la surimpression de l'Atelier FX. Mêmes recouvrements
    // que les paillettes et que `PaintAtlas.compose` côté CPU. Colonnes : (teinte × intensité, intensité),
    // (puissance × intensité, densité, taille × densité, 0), (émission UV, 0), (reflet × densité, 0).
    const fx = () =>
      Fn(() => {
        const shift = vec4(0).toVar(),
          shape = vec4(0).toVar(),
          glow = vec4(0).toVar(),
          tint = vec4(0).toVar();
        const { eachLayer, read } = reader();
        const fxRow = (slot: THREE.Node<'int'>, line: number) => this.view.fx.element(slot.mul(FX_ROWS).add(line));
        eachLayer((slot, tile, layerShape) => {
          const kind = row(slot, 2).toVar();
          If(kind.z.add(kind.w).lessThan(0.5), () => {
            const { amount, material, member } = read(tile, layerShape);
            const visible = layerShape.w.mul(float(1).sub(this.view.before)).mul(member).toVar();
            const total = amount.add(material.xyz.dot(vec3(1))).toVar();
            const alpha = float(1).sub(total.mul(-2.3).exp()).mul(visible).toVar();
            const a = fxRow(slot, 0).toVar(),
              b = fxRow(slot, 1).toVar(),
              c = fxRow(slot, 2).toVar(),
              d = fxRow(slot, 3).toVar();
            shift.assign(mix(shift, vec4(a.rgb.mul(a.w), a.w), alpha));
            shape.assign(mix(shape, vec4(b.x.mul(a.w), b.y, b.z.mul(b.y), 0), alpha));
            glow.assign(mix(glow, vec4(c.rgb, 0), alpha));
            tint.assign(mix(tint, vec4(d.rgb.mul(b.y), 0), alpha));
          });
        });
        return mat4(shift, shape, glow, tint);
      })();
    const column = (i: number) =>
      (composite as unknown as { element(i: THREE.Node): THREE.Node<'vec3'> }).element(int(i));
    const colors = column(0),
      surface = column(1),
      skin = column(2);
    return {
      color: colors,
      roughness: surface.x,
      clearcoat: surface.y,
      specular: surface.z,
      alpha: select(regionCode.greaterThan(0), float(1), float(0.14)),
      skin,
      brows: this.browGelNode(coordinates),
      sparkle,
      fx,
    };
  }

  /** fiber-coating-v1 : couleur prémultipliée du duvet, indépendante de la peau. */
  fuzzNode(coordinates: THREE.Node<'vec2'> = uv()): THREE.Node<'vec4'> {
    const layers = this.look.layers.filter(layer => isFuzzCoating(this.products.get(layer.productId)!));
    if (!layers.length) return vec4(0);
    return Fn(() => {
      const result = vec4(0).toVar();
      for (const layer of [...layers].sort((a, b) => a.order - b.order)) {
        const tile = this.tiles.get(layer.id)!,
          resolution = tileResolution(tile, this.size);
        const x = coordinates.x
          .mul(resolution)
          .sub(tile.resolution === undefined ? 0 : 1e-3)
          .floor()
          .sub(tile.x);
        const y = float(1)
          .sub(coordinates.y)
          .mul(resolution)
          .sub(tile.resolution === undefined ? 0 : 1e-3)
          .floor()
          .sub(tile.y);
        const inside = x
          .greaterThanEqual(0)
          .and(x.lessThan(tile.width))
          .and(y.greaterThanEqual(0))
          .and(y.lessThan(tile.height));
        const index = uint(
          y
            .clamp(0, tile.height - 1)
            .mul(tile.width)
            .add(x.clamp(0, tile.width - 1))
            .add(tile.offset),
        );
        const member = select(inside, float(this.view.cells.element(index).equal(tile.regionCode)), float(0));
        const product = this.products.get(layer.productId)!,
          pigment = this.view.material.element(index).x;
        const depth = this.view.state
          .element(index)
          .mul(2.3)
          .add(pigment.mul(filmProfile(product).absorption));
        const alpha = float(1)
          .sub(depth.negate().exp())
          .mul(this.view.opacity.get(layer.id)!)
          .mul(float(1).sub(this.view.before))
          .mul(member)
          .toVar();
        result.assign(
          vec4(
            result.rgb.mul(float(1).sub(alpha)).add(this.view.tint.get(layer.id)!.mul(alpha)),
            result.a.add(float(1).sub(result.a).mul(alpha)),
          ),
        );
      }
      return result;
    })();
  }

  /** brow-cosmetics-v1 : lecture directe du liant GPU, sans relecture CPU et sans toucher la peau. */
  browGelNode(coordinates: THREE.Node<'vec2'> = uv()): THREE.Node<'float'> {
    const layers = this.look.layers.filter(layer => isBrowGelLayer(this.products.get(layer.productId)!, layer.region));
    if (!layers.length) return float(0);
    return Fn(() => {
      const uncovered = float(1).toVar();
      const valid = coordinates.x
        .greaterThanEqual(0)
        .and(coordinates.x.lessThanEqual(1))
        .and(coordinates.y.greaterThanEqual(0))
        .and(coordinates.y.lessThanEqual(1));
      for (const layer of layers) {
        const tile = this.tiles.get(layer.id)!,
          resolution = tile.resolution ?? this.size;
        const bias = tile.resolution === undefined ? 0 : 1e-3;
        const x = coordinates.x.mul(resolution).sub(bias).floor().sub(tile.x),
          y = float(1).sub(coordinates.y).mul(resolution).sub(bias).floor().sub(tile.y);
        const inside = valid
          .and(x.greaterThanEqual(0))
          .and(x.lessThan(tile.width))
          .and(y.greaterThanEqual(0))
          .and(y.lessThan(tile.height));
        const index = uint(
          clamp(y, 0, tile.height - 1)
            .mul(tile.width)
            .add(clamp(x, 0, tile.width - 1))
            .add(tile.offset),
        );
        const member = select(inside, float(this.view.cells.element(index).equal(tile.regionCode)), float(0));
        const binder = this.view.state.element(index).add(this.view.material.element(index).y);
        const alpha = float(1)
          .sub(binder.mul(-BROW_COSMETICS.gel.binderExtinction).exp())
          .mul(this.view.opacity.get(layer.id)!)
          .mul(float(1).sub(this.view.before))
          .mul(member);
        uncovered.mulAssign(float(1).sub(alpha));
      }
      return float(1).sub(uncovered);
    })() as THREE.Node<'float'>;
  }

  /** Le produit ajouté en fin de trousse n’a encore aucun calque ni aucun texel. */
  appendProduct(look: MakeupLook) {
    const product = look.products.at(-1)!;
    this.pickup?.appendProduct(product.id);
    this.products.set(product.id, product);
    this.look = look;
  }
  configureSimulation(look: MakeupLook) {
    this.flowConfig = structuredClone(flowEvents(look));
    if (this.flowConfig.length && !this.flowScratch) this.createFlowKernels();
    if (hasPickup(look) && !this.pickup) {
      this.pickup = new GPUPickup(
        this.renderer,
        this.size,
        this.cells,
        this.state,
        this.materialState,
        look.products,
        undefined,
        this.contact,
        this.layout.count,
      );
      // A first contact/deposit also enables pickup. Allocate its empty reserve before diagnostics
      // read it, even when no smudge kernel has run. This path never restores a checkpoint.
      this.pickup.reset();
    }
  }
  private createFlowKernels() {
    this.flowScratch = new THREE.StorageBufferAttribute(new Float32Array(this.layout.count * 4), 4);
    const output = storage(this.flowScratch, 'vec4', this.layout.count);
    this.flowKernel = Fn(() => {
      const own = this.materialState.element(instanceIndex).toVar(),
        result = own.xyz.toVar(),
        ledger = own.w.toVar(),
        decay = float(1).toVar();
      // Materialize before all neighbor branches. A lazy shared dot expression can
      // otherwise be cached inside an optional face and reused when that face is absent.
      const ownH = own.xyz.dot(vec3(1)).toVar();
      for (const tile of this.layout.tiles) {
        const product = this.products.get(this.layers.get(tile.id)!.productId)!,
          profile = filmProfile(product);
        const resolution = tileResolution(tile, this.size),
          k = (flowProfile(product).diffusivity * resolution * resolution) / FILM_HZ;
        If(
          instanceIndex
            .greaterThanEqual(tile.offset)
            .and(instanceIndex.lessThan(tile.offset + tile.width * tile.height)),
          () => {
            decay.assign(Math.exp(-profile.dryingRate / FILM_HZ));
            if (!k) return;
            const local = instanceIndex.sub(tile.offset),
              x = int(local.mod(uint(tile.width))).add(tile.x),
              y = int(local.div(uint(tile.width))).add(tile.y);
            const code = uint(this.cells.element(instanceIndex));
            If(code.equal(uint(tile.regionCode)), () => {
              for (const [dx, dy] of FLOW_NEIGHBORS) {
                const nx = x.add(dx),
                  ny = y.add(dy);
                If(
                  nx
                    .greaterThanEqual(tile.x)
                    .and(nx.lessThan(tile.x + tile.width))
                    .and(ny.greaterThanEqual(tile.y))
                    .and(ny.lessThan(tile.y + tile.height)),
                  () => {
                    const index = uint(ny.sub(tile.y).mul(tile.width).add(nx.sub(tile.x)).add(tile.offset));
                    const neighborCode = uint(this.cells.element(index));
                    If(neighborCode.equal(uint(tile.regionCode)), () => {
                      const neighbor = this.materialState.element(index),
                        neighborH = neighbor.xyz.dot(vec3(1));
                      const outgoing = ownH.greaterThanEqual(neighborH),
                        donor = select(outgoing, own.xyz, neighbor.xyz),
                        donorH = select(outgoing, ownH, neighborH);
                      const wet = donor.z.div(max(donorH.mul(profile.vehicle), 1e-20)).clamp(0, 1);
                      const fraction = wet
                        .mul(wet)
                        .mul(k)
                        .min(0.24)
                        .mul(ownH.sub(neighborH).abs())
                        .div(max(donorH, 1e-20))
                        .mul(select(outgoing, float(-1), float(1)));
                      const moved = donor.mul(fraction);
                      result.addAssign(moved);
                      ledger.addAssign(moved.z);
                    });
                  },
                );
              }
            });
          },
        );
      }
      output.element(instanceIndex).assign(vec4(result.xy, result.z.mul(decay), ledger));
    })().compute(this.layout.count);
    this.flowCopyKernel = Fn(() => {
      this.materialState.element(instanceIndex).assign(output.element(instanceIndex));
    })().compute(this.layout.count);
  }
  /**
   * Les matériaux liés au moteur précédent lisent désormais celui-ci : mêmes nœuds, autres tampons, donc ni
   * reconstruction ni compilation. Faux quand le shader diffère : l'appelant relie alors les matériaux.
   */
  takeOver(previous: GPUPaintAtlas | null) {
    if (!previous || previous === this || this.view !== previous.view) return false;
    const view = this.view;
    view.state.value = this.attribute;
    view.material.value = this.materialAttribute;
    view.cells.value = this.cellAttribute;
    view.rows.value = this.layerAttribute;
    view.fx.value = this.fxAttribute;
    for (const node of view.masks) node.value = this.maskTexture;
    view.layers.value = this.look.layers.length;
    return true;
  }
  async warmup() {
    // Pour une trousse vide, préparer les tampons du checkpoint. Le premier calque
    // construit un moteur de remplacement et prépare ses noyaux de peinture.
    if (!this.layout.tiles.length) {
      await this.renderer.compileComputeAsync([this.zeroKernel, ...(this.pickup?.reserveKernels ?? [])]);
      return;
    }
    const yieldTurn = () => new Promise<void>(resolve => setTimeout(resolve, 0));
    await this.renderer.compileComputeAsync([this.zeroKernel, this.depositKernel, this.smudgeKernel, this.dryKernel]);
    await yieldTurn();
    if (this.disposed) return;
    const secondary = [
      ...(this.flowKernel && this.flowCopyKernel ? [this.flowKernel, this.flowCopyKernel] : []),
      ...(this.pickup?.kernels.slice(0, 4) ?? []),
    ];
    if (secondary.length) {
      await this.renderer.compileComputeAsync(secondary);
    }
    if (this.pickup && this.pickup.kernels.length > 4) {
      await yieldTurn();
      if (this.disposed) return;
      await this.renderer.compileComputeAsync(this.pickup.kernels.slice(4));
    }
  }
  /** Un effacement ciblé conserve les champs et les réserves autoritaires des autres produits. */
  keepUneditedProducts(previous: GPUPaintAtlas, edited: ReadonlySet<string>) {
    // Le rejeu d'un effacement garde la disposition. Les attributs de stockage WebGPU
    // de Three sont alloués au préchauffage avec COPY_SRC et COPY_DST.
    // shade-swap-v1 : seuls les calques du produit rejoué peuvent changer d'identifiant, à la même place.
    const same =
      previous.layout.count === this.layout.count &&
      previous.layout.tiles.length === this.layout.tiles.length &&
      this.layout.tiles.every((tile, index) => {
        const before = previous.layout.tiles[index]!;
        return (
          JSON.stringify({ ...before, id: '' }) === JSON.stringify({ ...tile, id: '' }) &&
          (before.id === tile.id || edited.has(this.layers.get(tile.id)!.productId))
        );
      });
    if (!same) throw new Error('Disposition des calques modifiée pendant le rejeu.');
    const backend = this.renderer.backend as unknown as {
      device: GPUDevice;
      get(attribute: THREE.StorageBufferAttribute): { buffer: GPUBuffer };
    };
    const encoder = backend.device.createCommandEncoder();
    const copy = (
      from: THREE.StorageBufferAttribute,
      to: THREE.StorageBufferAttribute,
      offset: number,
      bytes: number,
    ) => {
      encoder.copyBufferToBuffer(backend.get(from).buffer, offset, backend.get(to).buffer, offset, bytes);
    };
    for (const tile of this.layout.tiles) {
      if (edited.has(this.layers.get(tile.id)!.productId)) continue;
      copy(previous.attribute, this.attribute, tile.offset * 4, tile.width * tile.height * 4);
      copy(previous.materialAttribute, this.materialAttribute, tile.offset * 16, tile.width * tile.height * 16);
    }
    const source = previous.pickup,
      target = this.pickup;
    if (source && target)
      this.look.products.forEach((product, index) => {
        if (!edited.has(product.id)) copy(source.attribute, target.attribute, index * 32, 32);
      });
    backend.device.queue.submit([encoder.finish()]);
    this.hasMaterial ||= previous.hasMaterial;
    this.writtenAll = true;
  }
  reset() {
    this.renderer.compute(this.zeroKernel);
    this.pickup?.reset();
    this.brushPlan = null;
    this.lastTransfer = null;
    this.tick = 0;
    this.hasMaterial = false;
    this.writtenAll = true;
  }
  cleanTool(productId: string) {
    if (!this.pickup) throw new Error('Moteur de prélèvement absent.');
    this.pickup.clean(productId);
  }
  readbackTools() {
    return this.pickup ? this.pickup.readback() : Promise.resolve(new Float32Array());
  }
  private opticsCache = new WeakMap<CosmeticProduct, ReturnType<typeof productOptics>>();
  private opticsOf(product: CosmeticProduct) {
    let known = this.opticsCache.get(product);
    if (!known) this.opticsCache.set(product, (known = productOptics(product)));
    return known;
  }
  sync(look: MakeupLook, before: boolean, model: PigmentModel = 'alpha') {
    this.view.cosmeticSurface.value = hasCosmeticSurface(look) ? 1 : 0;
    this.view.before.value = before ? 1 : 0;
    this.view.pigmentModel.value = model === 'pigment-km-v1' ? 1 : 0;
    let changed = false,
      fxChanged = false;
    const write = (at: number, value: number) => {
      const stored = Math.fround(value);
      if (this.layerTable[at] !== stored) {
        this.layerTable[at] = stored;
        changed = true;
      }
    };
    for (const layer of look.layers) {
      // L'étude affichée peut porter une teinte essayée (layer-session-v1) : toute l'optique vient d'elle, pas du moteur.
      const product = look.products.find(entry => entry.id === layer.productId) ?? this.products.get(layer.productId)!,
        base = this.layerSlot.get(layer.id)! * LAYER_ROWS * 4,
        opacity = layer.visible ? layer.opacity : 0,
        { profile, optics } = this.opticsOf(product);
      write(base + 7, opacity);
      write(base + 12, profile.absorption);
      write(base + 13, profile.vehicle);
      write(base + 14, profile.dryRoughness);
      write(base + 15, product.parameters.specular);
      optics.absorption.forEach((value, index) => write(base + 20 + index, value));
      optics.scattering.forEach((value, index) => write(base + 24 + index, value));
      write(base + 19, product.parameters.roughness);
      write(base + 23, sparkleProfile(product).glitter);
      write(base + 27, sparkleProfile(product).pearl);
      const fxBase = this.layerSlot.get(layer.id)! * FX_ROWS * 4;
      fxRows(product).forEach((value, index) => {
        const stored = Math.fround(value);
        if (this.fxTable[fxBase + index] !== stored) {
          this.fxTable[fxBase + index] = stored;
          fxChanged = true;
        }
      });
      product.parameters.opticalTintLinear.forEach((channel, index) => write(base + 16 + index, channel));
      const direct = this.view.opacity.get(layer.id);
      if (direct) {
        direct.value = opacity;
        this.view.tint.get(layer.id)!.value.setRGB(...product.parameters.opticalTintLinear);
      }
    }
    if (changed) this.layerAttribute.needsUpdate = true;
    if (fxChanged) this.fxAttribute.needsUpdate = true;
  }
  /** Grid of a dense tile for the CPU-planned brush budget; historical tiles keep the whole atlas. */
  private gridOf(tile: LayerTile): LayerGrid | undefined {
    const key = tile.resolution === undefined ? 'uniform' : `tile:${tile.id}`;
    let grid = this.budgetGrids.get(key);
    if (!grid) {
      grid =
        tile.resolution === undefined
          ? { resolution: this.size, x0: 0, y0: 0, width: this.size, height: this.size, mask: this.mask }
          : {
              resolution: tile.resolution,
              x0: tile.x,
              y0: tile.y,
              width: tile.width,
              height: tile.height,
              mask: this.cellCodes.subarray(tile.offset, tile.offset + tile.width * tile.height),
            };
      this.budgetGrids.set(key, grid);
    }
    return grid;
  }
  apply(stroke: BrushStroke, product: CosmeticProduct, fromStamp = 0) {
    const stamps = strokeStamps(stroke.samples, stroke.radiusUV, stroke.contact);
    const layer = this.layers.get(stroke.layerId)!;
    this.applyBatch(stroke, product, layer, stamps, fromStamp, stamps.length);
    return stamps.length;
  }
  applyBatch(
    stroke: BrushStroke,
    product: CosmeticProduct,
    layer: MakeupLayer,
    stamps: Stamp[],
    fromStamp: number,
    end: number,
  ) {
    const tiles = (stroke.surface?.layerIds ?? [stroke.layerId]).map(id => {
      const tile = this.tiles.get(id);
      if (!tile) throw new Error('Calque absent du GPU.');
      return tile;
    });
    const tile = this.tiles.get(stroke.layerId)!;
    if (!allowsPaintRegion(product, layer.region)) return 0;
    if (stroke.pickup || isMicellarCottonStroke(stroke)) {
      if (!this.pickup) throw new Error('Moteur de prélèvement absent.');
      for (let i = Math.max(fromStamp, stroke.surface?.continuation ? 1 : 0); i < end; i++) {
        for (const target of stroke.surface ? tiles : [tile]) this.markStamp(stroke, stamps[i]!, target);
        if (stroke.surface) this.pickup.applySurface(stamps[i]!, stroke, product, tiles, pickupDuration(stamps, i));
        else this.pickup.apply(stamps[i]!, stroke, product, tile, pickupDuration(stamps, i));
      }
      this.hasMaterial = true;
      this.lastTransfer = null;
      return end;
    }
    if (stroke.transfer) {
      if (fromStamp === 0)
        this.brushPlan = new FiniteBrushPlan(
          this.size,
          this.mask,
          tile.regionCode,
          stroke,
          product,
          this.gridOf(tile),
          stroke.surface ? tiles.map(entry => ({ region: entry.regionCode, grid: this.gridOf(entry)! })) : undefined,
        );
      if (!this.brushPlan || this.brushPlan.report.strokeId !== stroke.id)
        throw new Error('Budget de pinceau absent pour ce geste.');
      const transfers = this.brushPlan.append(stamps, fromStamp, end);
      this.queue.run(() => {
        for (const { stamp, scale } of transfers)
          if (scale > 0) for (const target of tiles) this.applyStamp(stamp, stroke, product, target, scale);
      });
      this.lastTransfer = this.brushPlan.report;
    } else {
      this.queue.run(() => {
        for (const stamp of stamps.slice(Math.max(fromStamp, stroke.surface?.continuation ? 1 : 0), end))
          for (const target of tiles) this.applyStamp(stamp, stroke, product, target);
      });
      this.lastTransfer = null;
    }
    return end;
  }
  private applyStamp(stamp: Stamp, stroke: BrushStroke, product: CosmeticProduct, tile: LayerTile, dose = stroke.load) {
    this.contact.set(stroke, stamp);
    this.markStamp(stroke, stamp, tile);
    const resolution = tileResolution(tile, this.size),
      cx = stamp.uv.u * resolution,
      cy = (1 - stamp.uv.v) * resolution,
      radius = stroke.radiusUV * resolution,
      [reachX, reachY] = footprintReach(stamp, radius);
    const x0 = Math.max(tile.x, Math.floor(cx - reachX)),
      x1 = Math.min(tile.x + tile.width - 1, Math.ceil(cx + reachX));
    const y0 = Math.max(tile.y, Math.floor(cy - reachY)),
      y1 = Math.min(tile.y + tile.height - 1, Math.ceil(cy + reachY));
    if (x1 < x0 || y1 < y0) return;
    this.crop.value.set(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    this.tile.value.set(tile.x, tile.y, tile.width, tile.offset);
    this.tileExtent.value = tile.height;
    this.brush.value.set(cx, cy, radius, stamp.pressure);
    this.region.value = tile.regionCode;
    this.seed.value = stroke.seed;
    this.powder.value = product.family === 'powder' ? 1 : 0;
    this.amount.value = dose;
    this.grainAmplitude.value = stroke.transfer ? 2 * product.parameters.grain : 0.7;
    this.grainOffset.value = stroke.transfer ? 1 - product.parameters.grain : 0.65;
    this.erase.value = stroke.mode === 'erase' ? 1 : 0;
    this.materialMode.value = stroke.material ? 1 : 0;
    const profile = filmProfile(product);
    this.materialProfile.value.set(profile.pigment, profile.binder, profile.vehicle);
    this.smudgeMobility.value = profile.smudgeMobility;
    if (stroke.material) this.hasMaterial = true;
    // Depuis r187, les noyaux créés par compute(count) prennent leur taille de dispatch via count.
    if (stroke.mode !== 'smudge') this.depositKernel.count = (x1 - x0 + 1) * (y1 - y0 + 1);
    this.queue.compute(stroke.mode === 'smudge' ? this.smudgeKernel : this.depositKernel);
  }
  replay(look: MakeupLook) {
    this.reset();
    this.configureSimulation(look);
    replayFilmTimeline(look, this);
  }
  advanceToTick(tick: number) {
    if (!Number.isSafeInteger(tick) || tick < this.tick || tick > 108000)
      throw new Error('Temps matière invalide ou décroissant.');
    if (!this.hasMaterial) {
      this.tick = tick;
      return;
    }
    this.writtenAll = true;
    for (const interval of flowIntervals(this.tick, tick, this.flowConfig)) {
      if (interval.flow) {
        this.renderer.compute(this.flowKernel!);
        this.renderer.compute(this.flowCopyKernel!);
      } else {
        this.dryDuration.value = (interval.tick - this.tick) / FILM_HZ;
        this.renderer.compute(this.dryKernel);
      }
      this.tick = interval.tick;
    }
  }
  async readback() {
    return new Float32Array(await this.renderer.getArrayBufferAsync(this.attribute));
  }
  async readbackMaterial() {
    return new Float32Array(await this.renderer.getArrayBufferAsync(this.materialAttribute));
  }
  readReducedTotals() {
    if (!this.layout.tiles.length) return Promise.resolve({ scalar: 0, material: emptyMaterialTotals() });
    this.materialTotals ??= new GPUMaterialTotals(this.renderer, this.layout, this.attribute, this.materialAttribute);
    return this.materialTotals.read();
  }
  get totalsReadbackBytes() {
    return this.materialTotals?.readbackBytes ?? 0;
  }
  /** Totaux lus par tranches, sans bloc de plusieurs dizaines de Mio. `null` si `current()` cesse d'être vrai en route. */
  async readTotals(current: () => boolean, pause: () => Promise<void>, cells = 1 << 17) {
    const sums = new TileSums(this.layout);
    for (let from = 0; from < this.layout.count; from += cells) {
      const count = Math.min(cells, this.layout.count - from);
      const [scalar, material] = await Promise.all([
        this.renderer.getArrayBufferAsync(this.attribute, null, from * 4, count * 4),
        this.renderer.getArrayBufferAsync(this.materialAttribute, null, from * 16, count * 16),
      ]);
      if (!current()) return null;
      sums.add(from, new Float32Array(scalar), new Float32Array(material));
      await pause();
      if (!current()) return null;
    }
    return sums.totals();
  }
  /** Lignes écrites par calque depuis la dernière lecture : [première, dernière] dans la tuile ; `all` après un pas de temps. */
  private written = new Map<string, [number, number]>();
  private writtenAll = false;
  private markRows(tile: LayerTile, y0: number, y1: number) {
    const rows = this.written.get(tile.id);
    if (rows) {
      rows[0] = Math.min(rows[0], y0 - tile.y);
      rows[1] = Math.max(rows[1], y1 - tile.y);
    } else this.written.set(tile.id, [y0 - tile.y, y1 - tile.y]);
  }
  private markStamp(stroke: BrushStroke, stamp: Stamp, tile: LayerTile) {
    const resolution = tileResolution(tile, this.size),
      cy = (1 - stamp.uv.v) * resolution,
      [, reachY] = footprintReach(stamp, stroke.radiusUV * resolution);
    const y0 = Math.max(tile.y, Math.floor(cy - reachY)),
      y1 = Math.min(tile.y + tile.height - 1, Math.ceil(cy + reachY));
    if (y1 >= y0) this.markRows(tile, y0, y1);
  }
  readonly changes = {
    pending: () => {
      if (this.writtenAll) return this.layout.count * 20;
      let cells = 0;
      for (const [id, [a, b]] of this.written) cells += (b - a + 1) * this.tiles.get(id)!.width;
      return cells * 20;
    },
    restart: () => {
      this.written.clear();
      this.writtenAll = false;
    },
    read: async (look: MakeupLook) => {
      if (this.tick !== lookTick(look)) throw new Error('Horloge du checkpoint incohérente.');
      const spans = this.writtenAll
        ? this.layout.tiles.map(tile => ({ tile, from: 0, count: tile.width * tile.height }))
        : [...this.written].map(([id, [a, b]]) => {
            const tile = this.tiles.get(id)!;
            return { tile, from: a * tile.width, count: (b - a + 1) * tile.width };
          });
      this.changes.restart();
      const [tools, ...fields] = await Promise.all([
        this.readbackTools(),
        ...spans.map(async ({ tile, from, count }) => {
          const at = tile.offset + from;
          const [scalar, material] = await Promise.all([
            this.renderer.getArrayBufferAsync(this.attribute, null, at * 4, count * 4),
            this.renderer.getArrayBufferAsync(this.materialAttribute, null, at * 16, count * 16),
          ]);
          return {
            tile,
            from,
            scalar: new Float32Array(scalar as ArrayBuffer),
            material: new Float32Array(material as ArrayBuffer),
          };
        }),
      ]);
      validateRanges(fields);
      const brush = hasPickup(look)
        ? {
            model: 'brush-pickup-v1' as const,
            productIds: look.products.map(product => product.id),
            cleanCount: look.toolCleanEvents.length,
            values: tools,
          }
        : undefined;
      return {
        meta: {
          format: brush ? ('paint-f32-v2' as const) : ('paint-f32-v1' as const),
          layout: this.layout,
          tick: lookTick(look),
          strokeCount: look.strokes.length,
          ...(brush ? { brush } : {}),
        },
        ranges: fields,
      };
    },
  };
  async checkpoint(look: MakeupLook): Promise<PaintCheckpoint> {
    if (this.tick !== lookTick(look)) throw new Error('Horloge du checkpoint incohérente.');
    const [scalar, material, tools] = await Promise.all([
      this.readback(),
      this.readbackMaterial(),
      this.readbackTools(),
    ]);
    const brush = hasPickup(look)
      ? {
          model: 'brush-pickup-v1' as const,
          productIds: look.products.map(product => product.id),
          cleanCount: look.toolCleanEvents.length,
          values: tools,
        }
      : undefined;
    const value: PaintCheckpoint = {
      format: brush ? 'paint-f32-v2' : 'paint-f32-v1',
      layout: structuredClone(this.layout),
      tick: lookTick(look),
      strokeCount: look.strokes.length,
      scalar,
      material,
      ...(brush ? { brush } : {}),
    };
    validateCheckpoint(value, look, this.layout);
    return value;
  }
  async preview(mode: 'color' | 'surface' | 'skin' | 'brows' | 'sparkle' = 'color') {
    if (mode !== this.previewMode) {
      this.previewMode = mode;
      this.previewMaterial.fragmentNode =
        mode === 'sparkle'
          ? vec4(this.nodes.sparkle(), 0, 1)
          : mode === 'color'
            ? vec4(this.nodes.color, this.nodes.alpha)
            : mode === 'skin'
              ? vec4(this.nodes.skin, 1)
              : mode === 'brows'
                ? vec4(this.nodes.brows, 0, 0, 1)
                : vec4(this.nodes.clearcoat, this.nodes.roughness, 0, 1);
      this.previewMaterial.needsUpdate = true;
    }
    this.renderer.setRenderTarget(this.previewTarget);
    this.renderer.render(this.previewScene, this.previewCamera);
    this.renderer.setRenderTarget(null);
    const pixels = await this.renderer.readRenderTargetPixelsAsync(
      this.previewTarget,
      0,
      0,
      this.previewSize,
      this.previewSize,
    );
    return new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  }
  get bytes() {
    return (
      this.layout.count * (24 + (this.flowScratch ? 16 : 0)) +
      this.size * this.size * 4 +
      this.previewSize * this.previewSize * 4 +
      (this.pickup?.bytes ?? 0) +
      (this.materialTotals?.bytes ?? 0)
    );
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.queue.dispose();
    this.zeroKernel.dispose();
    this.depositKernel.dispose();
    this.smudgeKernel.dispose();
    this.dryKernel.dispose();
    this.attribute.dispose();
    this.materialAttribute.dispose();
    this.flowKernel?.dispose();
    this.flowCopyKernel?.dispose();
    this.flowScratch?.dispose();
    this.pickup?.dispose();
    this.materialTotals?.dispose();
    this.contact.dispose();
    this.maskTexture.dispose();
    this.cellAttribute.dispose();
    this.layerAttribute.dispose();
    this.fxAttribute.dispose();
    this.previewMaterial.dispose();
    this.previewGeometry.dispose();
    this.previewTarget.dispose();
  }
}
