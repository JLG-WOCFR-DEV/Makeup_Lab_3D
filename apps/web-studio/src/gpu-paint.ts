import { isFuzzCoating } from '../../../packages/domain/src/surface-cosmetics';
import { GPUContact } from './gpu-contact';
import * as THREE from 'three/webgpu';
import { hasPickup } from '../../../packages/domain/src';
import { Fn, If, Loop, instanceIndex, storage, float, int, uint, uniform, uv, vec2, vec3, vec4, texture, select, max, clamp, mix, step } from 'three/tsl';
import { buildPaintLayout, cellMask, tileResolution, type LayerTile } from '../../../packages/paint-engine/src/layout';
import { atlasMasks, type RegionGridSource } from '../../../packages/paint-engine/src/density';
import type { LayerGrid } from '../../../packages/paint-engine/src/grid';
import { strokeStamps, type Stamp } from '../../../packages/paint-engine/src/atlas';
import { FiniteBrushPlan, type BrushTransferReport } from '../../../packages/paint-engine/src/brush-transfer';
import { filmProfile, FILM_HZ, replayFilmTimeline } from '../../../packages/paint-engine/src/film';
import type { BrushStroke, CosmeticProduct, MakeupLook, MakeupLayer, FlowEvent } from '../../../packages/domain/src';
import { lookTick, validateCheckpoint, type PaintCheckpoint } from '../../../packages/paint-engine/src/checkpoint';
import { FLOW_NEIGHBORS, flowEvents, flowIntervals, flowProfile } from '../../../packages/paint-engine/src/flow';
import { GPUPickup } from './gpu-pickup';
import { pickupDuration } from '../../../packages/paint-engine/src/pickup';
import { KM_MAX_DEPTH, kmCoefficients, type PigmentModel } from '../../../packages/paint-engine/src/optics';
import { BROW_COSMETICS, isBrowGelLayer } from '../../../packages/paint-engine/src/brow-cosmetics';

const scalarUniform = () => uniform(0);
const colorUniform = () => uniform(new THREE.Color());

/** GPU state is authoritative. CPU readback is used for inspection, never for painting or face rendering. */
export class GPUPaintAtlas {
  readonly layout;
  readonly attribute: THREE.StorageBufferAttribute;
  /** vec4(pigment, binder, vehicle, vehicle+released), separate from historical scalar state. */
  readonly materialAttribute: THREE.StorageBufferAttribute;
  private state;
  private readState;
  private materialState;
  private readMaterial;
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
  private brush = uniform(new THREE.Vector4(0, 0, 1, .6));
  private amount = uniform(.65);
  private region = uniform(1, 'uint');
  private seed = uniform(41, 'uint');
  private powder = uniform(1);
  private grainAmplitude = uniform(.7);
  private grainOffset = uniform(.65);
  private erase = uniform(0);
  private before = uniform(0);
  /** paint-seam-v1 : 1 comble les points de frontière qu'aucune région ne couvre (voir PaintAtlas.seamFill), 0 rend la composition d'avant. */
  readonly seamFill = uniform(1);
  /** 1 = pigment-km-v1, 0 = historical alpha stack; both are compiled, switching needs no rebuild. */
  private pigmentModel = uniform(0);
  private zeroKernel;
  private depositKernel;
  private smudgeKernel;
  private layerOpacity = new Map<string, ReturnType<typeof scalarUniform>>();
  private layerTint = new Map<string, ReturnType<typeof colorUniform>>();
  private layerRoughness = new Map<string, ReturnType<typeof scalarUniform>>();
  private layerAbsorption = new Map<string, THREE.Vector3>();
  private layerScattering = new Map<string, THREE.Vector3>();
  readonly nodes;
  private previewScene = new THREE.Scene();
  private previewCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private previewTarget: THREE.RenderTarget;
  private previewMaterial = new THREE.MeshBasicNodeMaterial();
  private previewGeometry = new THREE.PlaneGeometry(2, 2);
  readonly previewSize: number;
  private disposed = false;
  private previewMode: 'color' | 'surface' | 'skin' | 'brows' = 'color';
  private products: Map<string, CosmeticProduct>;
  private layers: Map<string, MakeupLayer>;
  private tiles: Map<string, LayerTile>;
  private budgetGrids = new Map<string, LayerGrid>();
  private brushPlan: FiniteBrushPlan | null = null;
  lastTransfer: BrushTransferReport | null = null;

  constructor(private renderer: THREE.WebGPURenderer, readonly size: number, readonly mask: Uint8Array, readonly look: MakeupLook, checkpoint?: PaintCheckpoint, regionGrids?: RegionGridSource) {
    const masks = atlasMasks(look, size, mask, (region, resolution) => {
      if (!regionGrids) throw new Error('Grilles de régions absentes pour un atlas adaptatif.');
      return regionGrids(region, resolution);
    });
    this.layout = buildPaintLayout(size, mask, look.layers, masks.density);
    this.cellCodes = cellMask(this.layout, masks);
    this.contact = new GPUContact(this.layout, this.cellCodes);
    this.cellAttribute = new THREE.StorageBufferAttribute(Float32Array.from(this.cellCodes), 1);
    this.cells = storage(this.cellAttribute, 'float', this.layout.count).toReadOnly();
    if (checkpoint) validateCheckpoint(checkpoint, look, this.layout);
    this.products = new Map(look.products.map(p => [p.id, p]));
    this.layers = new Map(look.layers.map(l => [l.id, l]));
    this.tiles = new Map(this.layout.tiles.map(t => [t.id, t]));
    this.attribute = new THREE.StorageBufferAttribute(checkpoint ? checkpoint.scalar.slice() : new Float32Array(this.layout.count), 1);
    this.state = storage(this.attribute, 'float', this.layout.count);
    this.readState = storage(this.attribute, 'float', this.layout.count).toReadOnly();
    this.materialAttribute = new THREE.StorageBufferAttribute(checkpoint ? checkpoint.material.slice() : new Float32Array(this.layout.count * 4), 4);
    this.materialState = storage(this.materialAttribute, 'vec4', this.layout.count);
    this.readMaterial = storage(this.materialAttribute, 'vec4', this.layout.count).toReadOnly();
    const pixels = new Uint8Array(size * size * 4);
    for (let i = 0; i < mask.length; i++) { pixels[i * 4] = mask[i]!; pixels[i * 4 + 3] = 255; }
    this.maskTexture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
    this.maskTexture.minFilter = this.maskTexture.magFilter = THREE.NearestFilter;
    this.maskTexture.flipY = false; this.maskTexture.needsUpdate = true;

    this.zeroKernel = Fn(() => { this.state.element(instanceIndex).assign(0); this.materialState.element(instanceIndex).assign(vec4(0)); })().compute(this.layout.count);
    this.dryKernel = Fn(() => {
      for (const tile of this.layout.tiles) {
        const profile = filmProfile(this.products.get(this.layers.get(tile.id)!.productId)!);
        if (!profile.dryingRate) continue;
        If(instanceIndex.greaterThanEqual(tile.offset).and(instanceIndex.lessThan(tile.offset + tile.width * tile.height)), () => {
          const old = this.materialState.element(instanceIndex).toVar();
          const vehicle = old.z.mul(this.dryDuration.mul(-profile.dryingRate).exp());
          this.materialState.element(instanceIndex).assign(vec4(old.xy, vehicle, old.w));
        });
      }
    })().compute(this.layout.count);
    this.depositKernel = Fn(() => {
      const cropWidth = uint(this.crop.z), cropHeight = uint(this.crop.w);
      If(instanceIndex.lessThan(cropWidth.mul(cropHeight)), () => {
        const x = int(instanceIndex.mod(cropWidth)).add(int(this.crop.x));
        const y = int(instanceIndex.div(cropWidth)).add(int(this.crop.y));
        // The crop lies inside the tile: every cell has an index and its own region code.
        const index = uint(this.tile.w).add(uint(y.sub(int(this.tile.y))).mul(uint(this.tile.z))).add(uint(x.sub(int(this.tile.x))));
        const code = uint(this.cells.element(index));
        const dx = float(x).add(.5).sub(this.brush.x), dy = float(y).add(.5).sub(this.brush.y);
        const d = dx.mul(dx).add(dy.mul(dy)).sqrt().div(this.brush.z);
        If(code.equal(this.region).and(d.lessThan(1)), () => {
          const n0 = uint(x).bitXor(this.seed).mul(uint(374761393)).bitXor(uint(y).mul(uint(668265263)));
          const n1 = n0.bitXor(n0.shiftRight(uint(13))).mul(uint(1274126177));
          const noise = float(n1.bitXor(n1.shiftRight(uint(16)))).div(4294967295);
          const grain = mix(float(1), noise.mul(this.grainAmplitude).add(this.grainOffset), this.powder);
          const falloff = this.contact.weight(index, dx.div(this.brush.z), dy.negate().div(this.brush.z), max(float(1).sub(d.mul(d)), 0).pow(mix(float(.7), float(2.8), this.powder)));
          const old = this.state.element(index);
          const deposited = falloff.mul(this.brush.w).mul(this.amount).mul(.18).mul(grain);
          const erased = old.mul(max(float(1).sub(falloff.mul(this.brush.w).mul(.55)), 0));
          If(this.materialMode.greaterThan(.5), () => {
            const material = this.materialState.element(index).toVar();
            If(this.erase.greaterThan(.5), () => {
              old.assign(erased);
              const kept = material.xyz.mul(max(float(1).sub(falloff.mul(this.brush.w).mul(.55)), 0));
              this.materialState.element(index).assign(vec4(kept, material.w.add(material.xy.sub(kept.xy).dot(vec2(1)))));
            }).Else(() => {
              this.materialState.element(index).assign(vec4(material.xyz.add(this.materialProfile.mul(deposited)), material.w.add(deposited.mul(this.materialProfile.z))));
            });
          }).Else(() => { old.assign(mix(old.add(deposited), erased, this.erase)); });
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
          const index = uint(this.tile.w).add(uint(y.sub(int(this.tile.y))).mul(uint(this.tile.z))).add(uint(x.sub(int(this.tile.x))));
          const code = uint(this.cells.element(index));
          const distance = vec2(float(x).add(.5), float(y).add(.5)).sub(this.brush.xy).length();
          If(code.equal(this.region).and(distance.lessThanEqual(this.brush.z)), () => {
            for (const [dx, dy] of [[1, 0], [0, 1]]) {
              const nx = x.add(dx!), ny = y.add(dy!);
              // Region cells never leave their tile: a neighbor outside it is not in the region.
              If(nx.lessThan(int(this.tile.x).add(int(this.tile.z))).and(ny.lessThan(int(this.tile.y).add(int(this.tileExtent)))), () => {
                const j = uint(this.tile.w).add(uint(ny.sub(int(this.tile.y))).mul(uint(this.tile.z))).add(uint(nx.sub(int(this.tile.x))));
                const neighborCode = uint(this.cells.element(j));
                If(neighborCode.equal(this.region), () => {
                  const transfer = this.state.element(index).sub(this.state.element(j)).mul(.24).mul(this.brush.w).toVar();
                  this.state.element(index).subAssign(transfer); this.state.element(j).addAssign(transfer);
                  If(this.materialMode.greaterThan(.5), () => {
                    const a = this.materialState.element(index).toVar(), b = this.materialState.element(j).toVar();
                    const wet = a.z.add(b.z).div(max(a.xyz.add(b.xyz).dot(vec3(1)).mul(this.materialProfile.z), 1e-12)).clamp(0, 1);
                    const mobility = this.smudgeMobility.mul(mix(wet.mul(.9).add(.1), float(1), this.powder));
                    const moved = a.xyz.sub(b.xyz).mul(.24).mul(this.brush.w).mul(mobility);
                    this.materialState.element(index).assign(vec4(a.xyz.sub(moved), a.w.sub(moved.z)));
                    this.materialState.element(j).assign(vec4(b.xyz.add(moved), b.w.add(moved.z)));
                  });
                });
              });
            }
          });
        });
    })().compute(1);

    for (const layer of look.layers) {
      const product = this.products.get(layer.productId)!;
      this.layerOpacity.set(layer.id, uniform(layer.visible ? layer.opacity : 0));
      this.layerTint.set(layer.id, uniform(new THREE.Color(...product.parameters.opticalTintLinear)));
      this.layerRoughness.set(layer.id, uniform(product.parameters.roughness));
      const optics = kmCoefficients(product);
      this.layerAbsorption.set(layer.id, new THREE.Vector3(...optics.absorption)); this.layerScattering.set(layer.id, new THREE.Vector3(...optics.scattering));
    }
    this.nodes = this.surfaceNodes();
    this.previewSize = Math.min(size, 256);
    this.previewTarget = new THREE.RenderTarget(this.previewSize, this.previewSize, { type: THREE.UnsignedByteType, depthBuffer: false });
    this.previewMaterial.fragmentNode = vec4(this.nodes.color, this.nodes.alpha);
    this.previewScene.add(new THREE.Mesh(this.previewGeometry, this.previewMaterial));
    this.previewCamera.position.z = 1;
    if (hasPickup(look)) this.pickup = new GPUPickup(this.renderer, this.size, this.cells, this.state, this.materialState, look.products, checkpoint?.brush, this.contact);
    if (checkpoint) { this.tick = checkpoint.tick; this.hasMaterial = checkpoint.material.some(value => value !== 0); }
    else this.reset();
    this.configureSimulation(look);
  }

  surfaceNodes(coordinates: THREE.Node<'vec2'> = uv(), nativeBase?: THREE.Node<'vec3'>, nativeRoughness?: THREE.Node<'float'>) {
    const pixel = vec2(coordinates.x.mul(this.size).floor(), float(1).sub(coordinates.y).mul(this.size).floor()).clamp(0, this.size - 1);
    const valid = coordinates.x.greaterThanEqual(0).and(coordinates.x.lessThanEqual(1)).and(coordinates.y.greaterThanEqual(0)).and(coordinates.y.lessThanEqual(1));
    // Region codes are small exact floats here; storage indices remain uint below.
    // Keeping this select float avoids mixed u32/f32 comparison inference in WGSL.
    const regionCode = select(valid, texture(this.maskTexture, vec2(coordinates.x, float(1).sub(coordinates.y))).r.mul(255).round(), float(0));
    const isLip = regionCode.equal(3).or(regionCode.equal(4));
    // Storage cell of a layer under this fragment, and whether the fragment belongs to its region.
    // Historical tiles read the atlas pixel; a dense tile reads its own grid, nudged by 1e-3 cell
    // like the CPU reference, and checks its own mask.
    const cellOf = (tile: LayerTile) => {
      if (tile.resolution === undefined) {
        const x = clamp(pixel.x.sub(tile.x), 0, tile.width - 1), y = clamp(pixel.y.sub(tile.y), 0, tile.height - 1);
        return { index: uint(y.mul(tile.width).add(x).add(tile.offset)), member: float(regionCode.equal(tile.regionCode)) };
      }
      const seam = seams.get(seamKey(tile))!;
      const index = uint(clamp(seam.y, 0, tile.height - 1).mul(tile.width).add(clamp(seam.x, 0, tile.width - 1)).add(tile.offset));
      return { index, member: seam.member };
    };
    // paint-seam-v1 : une entrée par grille de région dense. Les calques d'une région partagent sa grille : l'appartenance
    // et la cellule voisine sont lues une fois, sur la tuile du premier calque, puis chaque calque y ajoute son décalage.
    const seamKey = (tile: LayerTile) => `${tile.regionCode}:${tile.resolution}:${tile.x}:${tile.y}:${tile.width}:${tile.height}`;
    const dense = new Map<string, LayerTile>();
    for (const layer of this.look.layers) { const tile = this.tiles.get(layer.id)!; if (tile.resolution !== undefined && !dense.has(seamKey(tile))) dense.set(seamKey(tile), tile); }
    const own = [...dense].map(([key, tile]) => {
      const x = coordinates.x.mul(tile.resolution!).sub(1e-3).floor().sub(tile.x), y = float(1).sub(coordinates.y).mul(tile.resolution!).sub(1e-3).floor().sub(tile.y);
      const memberAt = (cx: THREE.Node<'float'>, cy: THREE.Node<'float'>) => {
        const inside = cx.greaterThanEqual(0).and(cx.lessThan(tile.width)).and(cy.greaterThanEqual(0)).and(cy.lessThan(tile.height)).and(valid);
        const index = uint(clamp(cy, 0, tile.height - 1).mul(tile.width).add(clamp(cx, 0, tile.width - 1)).add(tile.offset));
        return select(inside, float(this.cells.element(index).equal(tile.regionCode)), float(0));
      };
      return { key, tile, x, y, memberAt, member: memberAt(x, y) };
    });
    let claimed: THREE.Node<'float'> = float(0);
    for (const entry of own) claimed = claimed.add(entry.member) as THREE.Node<'float'>;
    const seams = new Map(own.map(({ key, tile, x, y, memberAt, member }) => {
      const left = memberAt(x.sub(1), y), right = memberAt(x.add(1), y), up = memberAt(x, y.sub(1)), down = memberAt(x, y.add(1));
      const horizontal = left.max(right);
      // Comblement : point qu'aucune région ne couvre, que le masque de l'atlas donne à cette région, et dont une voisine en fait partie.
      const fill = this.seamFill.mul(float(claimed.lessThan(.5))).mul(float(regionCode.equal(tile.regionCode))).mul(horizontal.max(up).max(down));
      const dx = select(left.greaterThan(.5), float(-1), select(right.greaterThan(.5), float(1), float(0)));
      const dy = select(horizontal.greaterThan(.5), float(0), select(up.greaterThan(.5), float(-1), float(1)));
      return [key, { x: x.add(dx.mul(fill)), y: y.add(dy.mul(fill)), member: member.max(fill) }] as const;
    }));
    const colors = Fn(() => {
      const background = (nativeBase ?? select(isLip, vec3(.43, .25, .23), vec3(.52, .40, .32))).toVar();
      const color = background.toVar(), absorption = vec3(0).toVar(), scattering = vec3(0).toVar();
      for (const layer of [...this.look.layers].sort((a, b) => a.order - b.order)) {
        const tile = this.tiles.get(layer.id)!, product = this.products.get(layer.productId)!;
        if (product.family === 'gloss' || isFuzzCoating(product)) continue;
        const { index, member } = cellOf(tile);
        const amount = this.readState.element(index);
        const material = this.readMaterial.element(index), profile = filmProfile(product);
        const visible = this.layerOpacity.get(layer.id)!.mul(float(1).sub(this.before)).mul(member);
        const depth = amount.mul(2.3).add(material.x.mul(profile.absorption)).toVar();
        const alpha = float(1).sub(depth.negate().exp()).mul(visible);
        color.assign(mix(color, this.layerTint.get(layer.id)!, alpha));
        // pigment-km-v1: the products of a texel form one mixed film; K and S add up.
        absorption.addAssign(uniform(this.layerAbsorption.get(layer.id)!).mul(depth.mul(visible)));
        scattering.addAssign(uniform(this.layerScattering.get(layer.id)!).mul(depth.mul(visible)));
      }
      // Kubelka layer over the skin, written with sinh(q)/q so that q → 0 stays finite.
      const q = absorption.mul(absorption).add(absorption.mul(scattering).mul(2)).sqrt().min(KM_MAX_DEPTH).toVar();
      const expQ = q.exp(), expMinusQ = q.negate().exp();
      // Per-channel blend, not a vector select: the series below 1e-2, the exponential form above.
      const shq = mix(q.mul(q).div(6).add(q.mul(q).mul(q.mul(q)).div(120)).add(1), expQ.sub(expMinusQ).div(q.mul(2).max(1e-30)), step(float(1e-2), q));
      const denominator = scattering.add(absorption).mul(shq).add(expQ.add(expMinusQ).mul(.5)).toVar();
      const reflectance = scattering.mul(shq).div(denominator).toVar(), transmittance = float(1).div(denominator);
      const km = reflectance.add(transmittance.mul(transmittance).mul(background).div(float(1).sub(reflectance.mul(background))));
      return mix(color, km, this.pigmentModel);
    })();
    const surface = Fn(() => {
      const roughness = (nativeRoughness ?? select(isLip, float(.5), float(.58))).toVar(), gloss = float(0).toVar();
      for (const layer of [...this.look.layers].sort((a, b) => a.order - b.order)) {
        const tile = this.tiles.get(layer.id)!, product = this.products.get(layer.productId)!;
        if (isBrowGelLayer(product, layer.region) || isFuzzCoating(product)) continue;
        const { index, member } = cellOf(tile);
        const amount = this.readState.element(index);
        const material = this.readMaterial.element(index), profile = filmProfile(product);
        const thickness = material.xyz.dot(vec3(1)), total = amount.add(thickness);
        const wet = material.z.div(max(thickness.mul(profile.vehicle), 1e-12)).clamp(0, 1);
        const fraction = thickness.div(max(total, 1e-12));
        const alpha = float(1).sub(total.mul(-2.3).exp()).mul(this.layerOpacity.get(layer.id)!).mul(float(1).sub(this.before)).mul(member);
        const baseRoughness = this.layerRoughness.get(layer.id)!;
        const target = select(thickness.greaterThan(0), baseRoughness.add(float(1).sub(wet).mul(profile.dryRoughness).mul(fraction)).min(.98), baseRoughness);
        roughness.assign(mix(roughness, target, alpha));
        if (product.family === 'gloss') gloss.assign(max(gloss, alpha.mul(float(1).sub(fraction.mul(float(1).sub(wet.mul(.65).add(.35).mul(product.parameters.specular)))))));
      }
      return vec2(roughness, gloss);
    })();
    // Makeup seen by the skin (skin-shading-v1): pores filled by creams and gloss, powder coverage, pigment coverage.
    const skin = Fn(() => {
      const poreFill = float(0).toVar(), powder = float(0).toVar(), uncovered = float(1).toVar();
      for (const layer of this.look.layers) {
        const tile = this.tiles.get(layer.id)!, product = this.products.get(layer.productId)!;
        if (isBrowGelLayer(product, layer.region) || isFuzzCoating(product)) continue;
        const { index, member } = cellOf(tile);
        const amount = this.readState.element(index), material = this.readMaterial.element(index), profile = filmProfile(product);
        const visible = this.layerOpacity.get(layer.id)!.mul(float(1).sub(this.before)).mul(member);
        const coverage = float(1).sub(amount.add(material.xyz.dot(vec3(1))).mul(-2.3).exp()).mul(visible);
        if (product.family === 'powder') powder.assign(max(powder, coverage)); else poreFill.assign(max(poreFill, coverage));
        if (product.family !== 'gloss') uncovered.mulAssign(float(1).sub(float(1).sub(amount.mul(2.3).add(material.x.mul(profile.absorption)).negate().exp()).mul(visible)));
      }
      return vec3(poreFill, powder, float(1).sub(uncovered));
    })();
    return { color: colors, roughness: surface.x, clearcoat: surface.y, alpha: select(regionCode.greaterThan(0), float(1), float(.14)), skin, brows: this.browGelNode(coordinates) };
  }

  /** fiber-coating-v1 : couleur prémultipliée du duvet, indépendante de la peau. */
  fuzzNode(coordinates: THREE.Node<'vec2'> = uv()): THREE.Node<'vec4'> {
    const layers = this.look.layers.filter(layer => isFuzzCoating(this.products.get(layer.productId)!));
    if (!layers.length) return vec4(0);
    return Fn(() => {
      const result = vec4(0).toVar();
      for (const layer of [...layers].sort((a, b) => a.order - b.order)) {
        const tile = this.tiles.get(layer.id)!, resolution = tileResolution(tile, this.size);
        const x = coordinates.x.mul(resolution).sub(tile.resolution === undefined ? 0 : 1e-3).floor().sub(tile.x);
        const y = float(1).sub(coordinates.y).mul(resolution).sub(tile.resolution === undefined ? 0 : 1e-3).floor().sub(tile.y);
        const inside = x.greaterThanEqual(0).and(x.lessThan(tile.width)).and(y.greaterThanEqual(0)).and(y.lessThan(tile.height));
        const index = uint(y.clamp(0, tile.height - 1).mul(tile.width).add(x.clamp(0, tile.width - 1)).add(tile.offset));
        const member = select(inside, float(this.cells.element(index).equal(tile.regionCode)), float(0));
        const product = this.products.get(layer.productId)!, pigment = this.readMaterial.element(index).x;
        const depth = this.readState.element(index).mul(2.3).add(pigment.mul(filmProfile(product).absorption));
        const alpha = float(1).sub(depth.negate().exp()).mul(this.layerOpacity.get(layer.id)!).mul(float(1).sub(this.before)).mul(member).toVar();
        result.assign(vec4(result.rgb.mul(float(1).sub(alpha)).add(this.layerTint.get(layer.id)!.mul(alpha)), result.a.add(float(1).sub(result.a).mul(alpha))));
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
      const valid = coordinates.x.greaterThanEqual(0).and(coordinates.x.lessThanEqual(1)).and(coordinates.y.greaterThanEqual(0)).and(coordinates.y.lessThanEqual(1));
      for (const layer of layers) {
        const tile = this.tiles.get(layer.id)!, resolution = tile.resolution ?? this.size;
        const bias = tile.resolution === undefined ? 0 : 1e-3;
        const x = coordinates.x.mul(resolution).sub(bias).floor().sub(tile.x), y = float(1).sub(coordinates.y).mul(resolution).sub(bias).floor().sub(tile.y);
        const inside = valid.and(x.greaterThanEqual(0)).and(x.lessThan(tile.width)).and(y.greaterThanEqual(0)).and(y.lessThan(tile.height));
        const index = uint(clamp(y, 0, tile.height - 1).mul(tile.width).add(clamp(x, 0, tile.width - 1)).add(tile.offset));
        const member = select(inside, float(this.cells.element(index).equal(tile.regionCode)), float(0));
        const binder = this.readState.element(index).add(this.readMaterial.element(index).y);
        const alpha = float(1).sub(binder.mul(-BROW_COSMETICS.gel.binderExtinction).exp())
          .mul(this.layerOpacity.get(layer.id)!).mul(float(1).sub(this.before)).mul(member);
        uncovered.mulAssign(float(1).sub(alpha));
      }
      return float(1).sub(uncovered);
    })() as THREE.Node<'float'>;
  }

  configureSimulation(look: MakeupLook) {
    this.flowConfig = structuredClone(flowEvents(look));
    if (this.flowConfig.length && !this.flowScratch) this.createFlowKernels();
    if (hasPickup(look) && !this.pickup) {
      this.pickup = new GPUPickup(this.renderer, this.size, this.cells, this.state, this.materialState, look.products, undefined, this.contact);
      // A first contact/deposit also enables pickup. Allocate its empty reserve before diagnostics
      // read it, even when no smudge kernel has run. This path never restores a checkpoint.
      this.pickup.reset();
    }
  }
  private createFlowKernels() {
    this.flowScratch = new THREE.StorageBufferAttribute(new Float32Array(this.layout.count * 4), 4);
    const output = storage(this.flowScratch, 'vec4', this.layout.count);
    this.flowKernel = Fn(() => {
      const own = this.materialState.element(instanceIndex).toVar(), result = own.xyz.toVar(), ledger = own.w.toVar(), decay = float(1).toVar();
      // Materialize before all neighbor branches. A lazy shared dot expression can
      // otherwise be cached inside an optional face and reused when that face is absent.
      const ownH = own.xyz.dot(vec3(1)).toVar();
      for (const tile of this.layout.tiles) {
        const product = this.products.get(this.layers.get(tile.id)!.productId)!, profile = filmProfile(product);
        const resolution = tileResolution(tile, this.size), k = flowProfile(product).diffusivity * resolution * resolution / FILM_HZ;
        If(instanceIndex.greaterThanEqual(tile.offset).and(instanceIndex.lessThan(tile.offset + tile.width * tile.height)), () => {
          decay.assign(Math.exp(-profile.dryingRate / FILM_HZ));
          if (!k) return;
          const local = instanceIndex.sub(tile.offset), x = int(local.mod(uint(tile.width))).add(tile.x), y = int(local.div(uint(tile.width))).add(tile.y);
          const code = uint(this.cells.element(instanceIndex));
          If(code.equal(uint(tile.regionCode)), () => {
            for (const [dx, dy] of FLOW_NEIGHBORS) {
              const nx = x.add(dx), ny = y.add(dy);
              If(nx.greaterThanEqual(tile.x).and(nx.lessThan(tile.x + tile.width)).and(ny.greaterThanEqual(tile.y)).and(ny.lessThan(tile.y + tile.height)), () => {
                const index = uint(ny.sub(tile.y).mul(tile.width).add(nx.sub(tile.x)).add(tile.offset));
                const neighborCode = uint(this.cells.element(index));
                If(neighborCode.equal(uint(tile.regionCode)), () => {
                  const neighbor = this.materialState.element(index), neighborH = neighbor.xyz.dot(vec3(1));
                  const outgoing = ownH.greaterThanEqual(neighborH), donor = select(outgoing, own.xyz, neighbor.xyz), donorH = select(outgoing, ownH, neighborH);
                  const wet = donor.z.div(max(donorH.mul(profile.vehicle), 1e-20)).clamp(0, 1);
                  const fraction = wet.mul(wet).mul(k).min(.24).mul(ownH.sub(neighborH).abs()).div(max(donorH, 1e-20)).mul(select(outgoing, float(-1), float(1)));
                  const moved = donor.mul(fraction); result.addAssign(moved); ledger.addAssign(moved.z);
                });
              });
            }
          });
        });
      }
      output.element(instanceIndex).assign(vec4(result.xy, result.z.mul(decay), ledger));
    })().compute(this.layout.count);
    this.flowCopyKernel = Fn(() => { this.materialState.element(instanceIndex).assign(output.element(instanceIndex)); })().compute(this.layout.count);
  }
  async warmup() { await this.renderer.compileComputeAsync([this.zeroKernel, this.depositKernel, this.smudgeKernel, this.dryKernel, ...(this.flowKernel && this.flowCopyKernel ? [this.flowKernel, this.flowCopyKernel] : []), ...(this.pickup?.kernels ?? [])]); }
  reset() { this.renderer.compute(this.zeroKernel); this.pickup?.reset(); this.brushPlan = null; this.lastTransfer = null; this.tick = 0; this.hasMaterial = false; }
  cleanTool(productId: string) { if (!this.pickup) throw new Error('Moteur de prélèvement absent.'); this.pickup.clean(productId); }
  readbackTools() { return this.pickup ? this.pickup.readback() : Promise.resolve(new Float32Array()); }
  sync(look: MakeupLook, before: boolean, model: PigmentModel = 'alpha') {
    this.before.value = before ? 1 : 0; this.pigmentModel.value = model === 'pigment-km-v1' ? 1 : 0;
    for (const layer of look.layers) {
      const product = this.products.get(layer.productId)!;
      this.layerOpacity.get(layer.id)!.value = layer.visible ? layer.opacity : 0;
      this.layerRoughness.get(layer.id)!.value = product.parameters.roughness;
      this.layerTint.get(layer.id)!.value.setRGB(...product.parameters.opticalTintLinear);
    }
  }
  /** Grid of a dense tile for the CPU-planned brush budget; historical tiles keep the whole atlas. */
  private gridOf(tile: LayerTile): LayerGrid | undefined {
    const key = tile.resolution === undefined ? 'uniform' : `tile:${tile.id}`;
    let grid = this.budgetGrids.get(key);
    if (!grid) {
      grid = tile.resolution === undefined ? { resolution: this.size, x0: 0, y0: 0, width: this.size, height: this.size, mask: this.mask }
        : { resolution: tile.resolution, x0: tile.x, y0: tile.y, width: tile.width, height: tile.height, mask: this.cellCodes.subarray(tile.offset, tile.offset + tile.width * tile.height) };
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
  applyBatch(stroke: BrushStroke, product: CosmeticProduct, layer: MakeupLayer, stamps: Stamp[], fromStamp: number, end: number) {
    const tile = this.tiles.get(stroke.layerId);
    if (!tile) throw new Error('Calque absent du GPU.');
    if (!product.allowedRegions.includes(layer.region)) return 0;
    if (stroke.pickup) {
      if (!this.pickup) throw new Error('Moteur de prélèvement absent.');
      for (let i = fromStamp; i < end; i++) this.pickup.apply(stamps[i]!, stroke, product, tile, pickupDuration(stamps, i));
      this.hasMaterial = true; this.lastTransfer = null; return end;
    }
    if (stroke.transfer) {
      if (fromStamp === 0) this.brushPlan = new FiniteBrushPlan(this.size, this.mask, tile.regionCode, stroke, product, this.gridOf(tile));
      if (!this.brushPlan || this.brushPlan.report.strokeId !== stroke.id) throw new Error('Budget de pinceau absent pour ce geste.');
      const transfers = this.brushPlan.append(stamps, fromStamp, end);
      for (const { stamp, scale } of transfers) if (scale > 0) this.applyStamp(stamp, stroke, product, tile, scale);
      this.lastTransfer = this.brushPlan.report;
    } else {
      for (const stamp of stamps.slice(fromStamp, end)) this.applyStamp(stamp, stroke, product, tile);
      this.lastTransfer = null;
    }
    return end;
  }
  private applyStamp(stamp: Stamp, stroke: BrushStroke, product: CosmeticProduct, tile: LayerTile, dose = stroke.load) {
    this.contact.set(stroke, stamp);
    const resolution = tileResolution(tile, this.size), cx = stamp.uv.u * resolution, cy = (1 - stamp.uv.v) * resolution, radius = stroke.radiusUV * resolution;
    const x0 = Math.max(tile.x, Math.floor(cx - radius)), x1 = Math.min(tile.x + tile.width - 1, Math.ceil(cx + radius));
    const y0 = Math.max(tile.y, Math.floor(cy - radius)), y1 = Math.min(tile.y + tile.height - 1, Math.ceil(cy + radius));
    if (x1 < x0 || y1 < y0) return;
    this.crop.value.set(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    this.tile.value.set(tile.x, tile.y, tile.width, tile.offset); this.tileExtent.value = tile.height;
    this.brush.value.set(cx, cy, radius, stamp.pressure);
    this.region.value = tile.regionCode; this.seed.value = stroke.seed;
    this.powder.value = product.family === 'powder' ? 1 : 0; this.amount.value = dose;
    this.grainAmplitude.value = stroke.transfer ? 2 * product.parameters.grain : .7;
    this.grainOffset.value = stroke.transfer ? 1 - product.parameters.grain : .65;
    this.erase.value = stroke.mode === 'erase' ? 1 : 0;
    this.materialMode.value = stroke.material ? 1 : 0;
    const profile = filmProfile(product);
    this.materialProfile.value.set(profile.pigment, profile.binder, profile.vehicle); this.smudgeMobility.value = profile.smudgeMobility;
    if (stroke.material) this.hasMaterial = true;
    // Depuis r187 (#34813), renderer.compute() refuse une taille de dispatch pour un nœud compute(count) :
    // on règle `count`, dont l'uniforme de borne laisse le WGSL inchangé. Le dépôt borne déjà ses threads
    // à l'empreinte (cropWidth × cropHeight) ; l'estompage reste à un thread.
    if (stroke.mode !== 'smudge') this.depositKernel.count = (x1 - x0 + 1) * (y1 - y0 + 1);
    this.renderer.compute(stroke.mode === 'smudge' ? this.smudgeKernel : this.depositKernel);
  }
  replay(look: MakeupLook) {
    this.reset();
    this.configureSimulation(look);
    replayFilmTimeline(look, this);
  }
  advanceToTick(tick: number) {
    if (!Number.isSafeInteger(tick) || tick < this.tick || tick > 108000) throw new Error('Temps matière invalide ou décroissant.');
    if (!this.hasMaterial) { this.tick = tick; return; }
    for (const interval of flowIntervals(this.tick, tick, this.flowConfig)) {
      if (interval.flow) { this.renderer.compute(this.flowKernel!); this.renderer.compute(this.flowCopyKernel!); }
      else { this.dryDuration.value = (interval.tick - this.tick) / FILM_HZ; this.renderer.compute(this.dryKernel); }
      this.tick = interval.tick;
    }
  }
  async readback() { return new Float32Array(await this.renderer.getArrayBufferAsync(this.attribute)); }
  async readbackMaterial() { return new Float32Array(await this.renderer.getArrayBufferAsync(this.materialAttribute)); }
  async checkpoint(look: MakeupLook): Promise<PaintCheckpoint> {
    if (this.tick !== lookTick(look)) throw new Error('Horloge du checkpoint incohérente.');
    const [scalar, material, tools] = await Promise.all([this.readback(), this.readbackMaterial(), this.readbackTools()]);
    const brush = hasPickup(look) ? { model: 'brush-pickup-v1' as const, productIds: look.products.map(product => product.id), cleanCount: look.toolCleanEvents.length, values: tools } : undefined;
    const value: PaintCheckpoint = { format: brush ? 'paint-f32-v2' : 'paint-f32-v1', layout: structuredClone(this.layout), tick: lookTick(look), strokeCount: look.strokes.length, scalar, material, ...(brush ? { brush } : {}) };
    validateCheckpoint(value, look, this.layout); return value;
  }
  async preview(mode: 'color' | 'surface' | 'skin' | 'brows' = 'color') {
    if (mode !== this.previewMode) {
      this.previewMode = mode;
      this.previewMaterial.fragmentNode = mode === 'color' ? vec4(this.nodes.color, this.nodes.alpha) : mode === 'skin' ? vec4(this.nodes.skin, 1) : mode === 'brows' ? vec4(this.nodes.brows, 0, 0, 1) : vec4(this.nodes.clearcoat, this.nodes.roughness, 0, 1);
      this.previewMaterial.needsUpdate = true;
    }
    this.renderer.setRenderTarget(this.previewTarget); this.renderer.render(this.previewScene, this.previewCamera); this.renderer.setRenderTarget(null);
    const pixels = await this.renderer.readRenderTargetPixelsAsync(this.previewTarget, 0, 0, this.previewSize, this.previewSize);
    return new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  }
  get bytes() { return this.layout.count * (24 + (this.flowScratch ? 16 : 0)) + this.size * this.size * 4 + this.previewSize * this.previewSize * 4 + (this.pickup?.bytes ?? 0); }
  dispose() {
    if (this.disposed) return; this.disposed = true;
    this.zeroKernel.dispose(); this.depositKernel.dispose(); this.smudgeKernel.dispose(); this.dryKernel.dispose(); this.attribute.dispose(); this.materialAttribute.dispose();
    this.flowKernel?.dispose(); this.flowCopyKernel?.dispose(); this.flowScratch?.dispose();
    this.pickup?.dispose(); this.contact.dispose();
    this.maskTexture.dispose(); this.cellAttribute.dispose(); this.previewMaterial.dispose(); this.previewGeometry.dispose(); this.previewTarget.dispose();
  }
}
