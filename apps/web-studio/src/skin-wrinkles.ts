/**
 * skin-wrinkles-v1 : plis et rougeurs d'expression d'Epic MetaHuman (OP-22).
 *
 * La peau du studio est déjà au plafond de 16 textures par fragment : ce module compose hors écran, sur le GPU, la
 * couleur (`Head_Basecolor` + `CM1`/`CM3`) et la normale (`Head_Normal` + `WM1`/`WM3`) selon les 16 canaux d'expression
 * et les huit masques régionaux d'Epic, puis présente les deux textures composées à la place des originaux sur les
 * mêmes `TextureNode` (0 texture ajoutée, 0 attribut ajouté, 0 recompilation du shader de peau).
 *
 * - Module chargé à la demande (`import()`) seulement quand l'option est active (éteinte par défaut).
 * - Au repos (tous les poids nuls), les textures d'origine sont restituées directement : image identique au bit près,
 *   coût nul. Entre deux poses identiques, rien n'est recalculé.
 * - Hors look et hors projet ; ne s'active que sur les visages disposant de `skin-wrinkles.json`.
 */
import * as THREE from 'three/webgpu';
import { Fn, If, float, mix, mrt, positionGeometry, texture, uniform, uv, vec4 } from 'three/tsl';

export const SKIN_WRINKLES = {
  model: 'skin-wrinkles-v1',
  /** Résolution des textures composées, identique aux cartes Epic 2048×2048. */
  size: 2048,
  /** Part de la couleur CM1 appliquée à la paupière close (évite de doubler `lidLift` / `lidFold`). */
  blinkColorScale: 0.35,
  /** Seuil sous lequel les textures neutres d'origine sont conservées directement. */
  restEpsilon: 1e-4,
  /** Seuil de changement minimal d'un poids pour relancer la composition GPU (< 0,15/255 d'écart). */
  dirtyEpsilon: 4e-3,
} as const;

export type SkinWrinklesModel = 'off' | typeof SKIN_WRINKLES.model;

export interface SkinWrinklesMapEntry {
  file: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  colorSpace: 'srgb' | 'linear';
}

export interface SkinWrinklesManifest {
  model: typeof SKIN_WRINKLES.model;
  geometrySha256: string;
  colorSha256: string;
  normalSha256: string;
  masks: { file: string; sha256: string; bytes: number; size: number };
  textures: {
    cm1: SkinWrinklesMapEntry;
    cm3: SkinWrinklesMapEntry;
    wm1: SkinWrinklesMapEntry;
    wm3: SkinWrinklesMapEntry;
  };
}

const HASH = /^[0-9a-f]{64}$/;
const FILE = /^[\w.-]+\.(lossless\.webp|bin)$/;

function validMap(entry: unknown, space: 'srgb' | 'linear'): entry is SkinWrinklesMapEntry {
  const e = entry as Partial<SkinWrinklesMapEntry> | null;
  return (
    !!e &&
    typeof e.file === 'string' &&
    FILE.test(e.file) &&
    typeof e.sha256 === 'string' &&
    HASH.test(e.sha256) &&
    Number.isSafeInteger(e.bytes) &&
    e.bytes! > 0 &&
    e.bytes! <= 32 * 2 ** 20 &&
    e.width === SKIN_WRINKLES.size &&
    e.height === SKIN_WRINKLES.size &&
    e.colorSpace === space
  );
}

/** Valide `skin-wrinkles.json` contre les empreintes du visage chargé ; renvoie `null` si absent ou incompatible. */
export function parseSkinWrinkles(
  value: unknown,
  geometrySha256: string,
  colorSha256: string,
  normalSha256: string,
): SkinWrinklesManifest | null {
  const f = value as Partial<SkinWrinklesManifest> | null;
  if (
    f?.model !== SKIN_WRINKLES.model ||
    f.geometrySha256 !== geometrySha256 ||
    f.colorSha256 !== colorSha256 ||
    f.normalSha256 !== normalSha256 ||
    !f.masks ||
    typeof f.masks.file !== 'string' ||
    !FILE.test(f.masks.file) ||
    !HASH.test(f.masks.sha256) ||
    !Number.isSafeInteger(f.masks.size) ||
    f.masks.size < 64 ||
    f.masks.size > 1024 ||
    f.masks.bytes !== f.masks.size * f.masks.size * 8 ||
    !f.textures ||
    !validMap(f.textures.cm1, 'srgb') ||
    !validMap(f.textures.cm3, 'srgb') ||
    !validMap(f.textures.wm1, 'linear') ||
    !validMap(f.textures.wm3, 'linear')
  )
    return null;
  return f as SkinWrinklesManifest;
}

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

/**
 * Convertit les 16 canaux de `face-motion-v1` en 8 poids régionaux de plis/rougeurs [0..1] :
 * 0: blinkL, 1: blinkR, 2: squintL, 3: squintR, 4: browsRaise, 5: lipsPout, 6: smile, 7: smileLips.
 * Le sourire à dents visibles (`open-smile-v1`, 17e poids, facultatif) compte comme un sourire plein.
 * Au repos (tous à 0), renvoie huit zéros exacts.
 */
export function wrinkleWeights(face: Float32Array | null | undefined, out = new Float32Array(8)): Float32Array {
  if (!face || face.length < 16) {
    out.fill(0);
    return out;
  }
  const blinkLO = face[0]!,
    blinkLC = face[1]!,
    blinkRO = face[2]!,
    blinkRC = face[3]!,
    lookDown = face[5]!,
    lipsPress = face[8]!,
    lipsPout = face[9]!,
    browRaise = face[11]!,
    softSmile = face[12]! + (face[16] ?? 0),
    softSquint = face[14]!;
  // Rapports tirés du DNA RigLogic de MakeupNeutral, étalonnés sur la course des 16 poses cuites.
  out[0] = clamp01(0.55 * blinkLO + 0.45 * blinkLC + 0.4 * lookDown + 0.25 * browRaise);
  out[1] = clamp01(0.55 * blinkRO + 0.45 * blinkRC + 0.4 * lookDown + 0.25 * browRaise);
  out[2] = clamp01(0.165 * blinkLO + 0.135 * blinkLC + 0.5 * softSquint);
  out[3] = clamp01(0.165 * blinkRO + 0.135 * blinkRC + 0.5 * softSquint);
  out[4] = clamp01(0.75 * browRaise);
  out[5] = clamp01(0.85 * lipsPout + 0.35 * lipsPress);
  out[6] = clamp01(softSmile);
  out[7] = clamp01(0.85 * softSmile);
  return out;
}

const hex = async (bytes: ArrayBuffer) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');

async function fetchExact(url: string, bytes: number, sha256: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Carte d'expression indisponible (${response.status}).`);
  const data = await response.arrayBuffer();
  if (data.byteLength !== bytes || (await hex(data)) !== sha256) throw new Error("Carte d'expression altérée.");
  return data;
}

async function decodeTexture(bytes: ArrayBuffer, colorSpace: 'srgb' | 'linear') {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const tex = new THREE.Texture(bitmap);
  tex.flipY = false;
  tex.colorSpace = colorSpace === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.onUpdate = () => {
    tex.onUpdate = null;
    bitmap.close();
  };
  return tex;
}

function makeMaskTexture(bytes: Uint8Array, size: number) {
  const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export interface SkinWrinklesAssets {
  manifest: SkinWrinklesManifest;
  cm1: THREE.Texture;
  cm3: THREE.Texture;
  wm1: THREE.Texture;
  wm3: THREE.Texture;
  maskA: THREE.DataTexture;
  maskB: THREE.DataTexture;
  /** Boîtes UV (en pixels 2048 top-down : [x0, y0, x1, y1]) des 8 masques actifs pour le découpage GPU. */
  boxes: readonly (readonly [number, number, number, number])[];
}

function maskBoxes(bytes: Uint8Array, maskSize: number): [number, number, number, number][] {
  const half = maskSize * maskSize * 4,
    scale = SKIN_WRINKLES.size / maskSize,
    pad = 4,
    out: [number, number, number, number][] = [];
  for (let k = 0; k < 8; k++) {
    const base = k < 4 ? 0 : half,
      c = k % 4;
    let x0 = maskSize,
      y0 = maskSize,
      x1 = 0,
      y1 = 0;
    for (let y = 0; y < maskSize; y++)
      for (let x = 0; x < maskSize; x++)
        if (bytes[base + (y * maskSize + x) * 4 + c]! > 0) {
          if (x < x0) x0 = x;
          if (y < y0) y0 = y;
          if (x + 1 > x1) x1 = x + 1;
          if (y + 1 > y1) y1 = y + 1;
        }
    out.push(
      x1 > x0
        ? [
            Math.max(0, Math.floor(x0 * scale) - pad),
            Math.max(0, Math.floor(y0 * scale) - pad),
            Math.min(SKIN_WRINKLES.size, Math.ceil(x1 * scale) + pad),
            Math.min(SKIN_WRINKLES.size, Math.ceil(y1 * scale) + pad),
          ]
        : [0, 0, 0, 0],
    );
  }
  return out;
}

/** Charge le manifeste et les textures vérifiées d'un visage ; renvoie `null` si ce visage n'a pas de plis préparés. */
export async function loadSkinWrinkles(
  directory: string,
  geometrySha256: string,
  colorSha256: string,
  normalSha256: string,
): Promise<SkinWrinklesAssets | null> {
  const response = await fetch(directory + 'skin-wrinkles.json', {
    headers: { Accept: 'application/json' },
  }).catch(() => null);
  if (!response?.ok || !response.headers.get('content-type')?.includes('json')) return null;
  const manifest = parseSkinWrinkles(
    await response.json().catch(() => null),
    geometrySha256,
    colorSha256,
    normalSha256,
  );
  if (!manifest) return null;
  const { masks, textures } = manifest;
  const [maskRaw, cm1Raw, cm3Raw, wm1Raw, wm3Raw] = await Promise.all([
    fetchExact(directory + masks.file, masks.bytes, masks.sha256),
    fetchExact(directory + textures.cm1.file, textures.cm1.bytes, textures.cm1.sha256),
    fetchExact(directory + textures.cm3.file, textures.cm3.bytes, textures.cm3.sha256),
    fetchExact(directory + textures.wm1.file, textures.wm1.bytes, textures.wm1.sha256),
    fetchExact(directory + textures.wm3.file, textures.wm3.bytes, textures.wm3.sha256),
  ]);
  const [cm1, cm3, wm1, wm3] = await Promise.all([
    decodeTexture(cm1Raw, 'srgb'),
    decodeTexture(cm3Raw, 'srgb'),
    decodeTexture(wm1Raw, 'linear'),
    decodeTexture(wm3Raw, 'linear'),
  ]);
  const half = masks.size * masks.size * 4;
  const bytes = new Uint8Array(maskRaw);
  const maskA = makeMaskTexture(bytes.slice(0, half), masks.size);
  const maskB = makeMaskTexture(bytes.slice(half), masks.size);
  const boxes = maskBoxes(bytes, masks.size);
  return { manifest, cm1, cm3, wm1, wm3, maskA, maskB, boxes };
}

export class SkinWrinkles {
  private readonly target: THREE.RenderTarget;
  private readonly quad: THREE.QuadMesh;
  private readonly material: THREE.NodeMaterial;
  private readonly mrtNode: ReturnType<typeof mrt>;
  private readonly uA = uniform(new THREE.Vector4(0, 0, 0, 0));
  private readonly uB = uniform(new THREE.Vector4(0, 0, 0, 0));
  private readonly current = new Float32Array(8);
  private readonly next = new Float32Array(8);
  private rendered = false;
  /** Nombre de recompositions GPU exécutées (diagnostic). */
  passes = 0;

  constructor(
    readonly skin: THREE.Mesh,
    baseColor: THREE.Texture,
    baseNormal: THREE.Texture,
    private readonly assets: SkinWrinklesAssets,
  ) {
    const { size, blinkColorScale } = SKIN_WRINKLES;
    // Une seule passe MRT (couleur sRGB + normale linéaire), avec mipmaps complets sur les deux cibles.
    this.target = new THREE.RenderTarget(size, size, {
      count: 2,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      stencilBuffer: false,
      type: THREE.UnsignedByteType,
    });
    const colorTex = this.target.textures[0]!,
      normalTex = this.target.textures[1]!;
    colorTex.name = 'output';
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.flipY = false;
    normalTex.name = 'normal';
    normalTex.colorSpace = THREE.NoColorSpace;
    normalTex.flipY = false;

    // QuadMesh a déjà flipY = false (v = 0 en haut, v = 1 en bas), identique aux cartes Epic et aux cibles WebGPU.
    const c = uv(),
      lod0 = float(0),
      mA = texture(assets.maskA, c).level(lod0),
      mB = texture(assets.maskB, c).level(lod0);
    const w1Color = mA.r
      .mul(this.uA.x.mul(blinkColorScale))
      .add(mA.g.mul(this.uA.y.mul(blinkColorScale)))
      .add(mA.b.mul(this.uA.z))
      .add(mA.a.mul(this.uA.w))
      .add(mB.r.mul(this.uB.x))
      .add(mB.g.mul(this.uB.y))
      .clamp(0, 1);
    const w1Normal = mA.r
      .mul(this.uA.x)
      .add(mA.g.mul(this.uA.y))
      .add(mA.b.mul(this.uA.z))
      .add(mA.a.mul(this.uA.w))
      .add(mB.r.mul(this.uB.x))
      .add(mB.g.mul(this.uB.y))
      .clamp(0, 1);
    const w3 = mB.b.mul(this.uB.z).add(mB.a.mul(this.uB.w)).clamp(0, 1);

    const outColor = Fn(() => {
      const col = texture(baseColor, c).level(lod0).rgb.toVar();
      If(w1Color.greaterThan(0), () => {
        col.assign(mix(col, texture(assets.cm1, c).level(lod0).rgb, w1Color));
      });
      If(w3.greaterThan(0), () => {
        col.assign(mix(col, texture(assets.cm3, c).level(lod0).rgb, w3));
      });
      return vec4(col, 1);
    })();

    const outNormal = Fn(() => {
      const n0 = texture(baseNormal, c).level(lod0).rgb;
      const out = n0.toVar();
      If(w1Normal.add(w3).greaterThan(0), () => {
        const blended = n0.mul(2).sub(1).toVar();
        If(w1Normal.greaterThan(0), () => {
          blended.assign(mix(blended, texture(assets.wm1, c).level(lod0).rgb.mul(2).sub(1), w1Normal));
        });
        If(w3.greaterThan(0), () => {
          blended.assign(mix(blended, texture(assets.wm3, c).level(lod0).rgb.mul(2).sub(1), w3));
        });
        out.assign(blended.normalize().mul(0.5).add(0.5));
      });
      return vec4(out, 1);
    })();

    this.mrtNode = mrt({ output: outColor, normal: outNormal });
    this.material = new THREE.NodeMaterial();
    this.material.depthTest = false;
    this.material.depthWrite = false;
    // MRTNode étend OutputStructNode : un seul passage écrit directement @location(0) couleur sRGB et @location(1) normale.
    this.material.fragmentNode = this.mrtNode;
    // `QuadMesh.render()` pose son propre code de sommets, que `compileAsync` ne voit pas : le shader préparé n'aurait
    // jamais servi. Le triangle plein écran est donc écrit ici, et la passe dessinée par `renderer.render()`.
    this.material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    this.material.name = SKIN_WRINKLES.model;
    this.quad = new THREE.QuadMesh(this.material);
  }

  /**
   * Précompile le quad MRT hors écran avant la première présentation. Three note la cible et les sorties dès l'appel :
   * l'état du studio revient avant d'attendre, sinon l'image suivante se dessinerait dans la cible des plis.
   */
  async compile(renderer: THREE.WebGPURenderer) {
    const prevTarget = renderer.getRenderTarget(),
      prevMRT = renderer.getMRT(),
      { toneMapping, depth, stencil } = renderer;
    let job: Promise<void>;
    renderer.toneMapping = THREE.NoToneMapping;
    // `compileAsync` lit la profondeur du canevas, pas celle de la cible : le pipeline n'aurait jamais servi.
    renderer.depth = this.target.depthBuffer;
    renderer.stencil = this.target.stencilBuffer;
    renderer.setRenderTarget(this.target);
    renderer.setMRT(this.mrtNode);
    try {
      job = renderer.compileAsync(this.quad, this.quad.camera);
    } finally {
      renderer.toneMapping = toneMapping;
      renderer.depth = depth;
      renderer.stencil = stencil;
      renderer.setMRT(prevMRT);
      renderer.setRenderTarget(prevTarget);
    }
    await job;
  }

  /**
   * Met à jour les textures composées si la pose a bougé. Au repos (tous poids nuls), renvoie `null` pour que la peau
   * lise directement ses cartes d'origine, au bit près et sans coût GPU.
   * `forceRender` (diagnostic) force la passe complète à poids nuls pour vérifier l'identité du compositeur.
   */
  update(
    renderer: THREE.WebGPURenderer,
    faceWeights: Float32Array | null,
    forceRender = false,
  ): { color: THREE.Texture | null; normal: THREE.Texture | null } {
    const w = wrinkleWeights(faceWeights, this.next);
    let peak = 0;
    for (let i = 0; i < 8; i++) if (w[i]! > peak) peak = w[i]!;
    if (!forceRender && peak < SKIN_WRINKLES.restEpsilon) return { color: null, normal: null };

    const full = !this.rendered || forceRender;
    let dirty = full,
      x0: number = SKIN_WRINKLES.size,
      y0: number = SKIN_WRINKLES.size,
      x1 = 0,
      y1 = 0;
    if (!full) {
      for (let i = 0; i < 8; i++) {
        if (Math.abs(w[i]! - this.current[i]!) > SKIN_WRINKLES.dirtyEpsilon) {
          dirty = true;
          const box = this.assets.boxes[i]!;
          if (box[2] > box[0]) {
            if (box[0] < x0) x0 = box[0];
            if (box[1] < y0) y0 = box[1];
            if (box[2] > x1) x1 = box[2];
            if (box[3] > y1) y1 = box[3];
          }
        }
      }
    }
    if (dirty) {
      this.current.set(w);
      this.uA.value.set(w[0]!, w[1]!, w[2]!, w[3]!);
      this.uB.value.set(w[4]!, w[5]!, w[6]!, w[7]!);
      if (!full && x1 > x0 && y1 > y0) {
        // Sur WebGPU, `RenderTarget.scissor` est déjà compté depuis le haut (comme nos boîtes masques).
        this.target.scissor.set(x0, y0, x1 - x0, y1 - y0);
        this.target.scissorTest = true;
      } else {
        this.target.scissorTest = false;
      }
      const prevTarget = renderer.getRenderTarget(),
        prevMRT = renderer.getMRT(),
        prevAutoClear = renderer.autoClear,
        prevTone = renderer.toneMapping;
      renderer.autoClear = false;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(this.target);
      renderer.setMRT(this.mrtNode);
      try {
        renderer.render(this.quad, this.quad.camera);
      } finally {
        this.target.scissorTest = false;
        renderer.toneMapping = prevTone;
        renderer.autoClear = prevAutoClear;
        renderer.setMRT(prevMRT);
        renderer.setRenderTarget(prevTarget);
      }
      this.rendered = true;
      this.passes++;
    }
    return { color: this.target.textures[0]!, normal: this.target.textures[1]! };
  }

  fits(skin: THREE.Mesh) {
    return this.skin === skin;
  }

  dispose() {
    this.target.dispose();
    this.quad.dispose();
    this.material.dispose();
    this.assets.cm1.dispose();
    this.assets.cm3.dispose();
    this.assets.wm1.dispose();
    this.assets.wm3.dispose();
    this.assets.maskA.dispose();
    this.assets.maskB.dispose();
  }
}
