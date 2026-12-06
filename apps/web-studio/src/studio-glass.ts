import * as THREE from 'three/webgpu';
import {
  float,
  Fn,
  If,
  int,
  ivec2,
  mix,
  screenCoordinate,
  select,
  texture,
  textureLoad,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { RefObject } from 'react';
import type { Studio } from './studio';
import type { GlassFrame } from './studio-types';
import { STUDIO_GLASS, glassUniformData, type GlassIsland } from './studio-glass-model';

type Vec2 = THREE.Node<'vec2'>;
type Vec4 = THREE.Node<'vec4'>;
type Float = THREE.Node<'float'>;

/**
 * studio-glass-v1 (lot 40c) : passe de verre liquide du studio web, sur WebGPU seulement.
 *
 * Port TSL fidèle de `crates/makeup-render/src/glass/glass.wgsl` (mêmes formules, mêmes constantes, même bloc de
 * 35 vec4). La scène (pipeline de `StudioLighting`, tone mapping et sRGB compris) est rendue dans une cible RGBA8 de
 * la taille du tampon d'affichage, puis ce quad la recopie vers le canevas : `textureLoad` d'une valeur 8 bits rend
 * la même valeur 8 bits, donc tout pixel hors des empreintes (forme + ombre) reste identique au bit près. Le canevas
 * n'est jamais redimensionné ; changer les îlots ne change que des uniformes, jamais le shader.
 */
class StudioGlassPass {
  readonly target = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  /** Dernier bloc uniforme (pixels du tampon), lu par les preuves. */
  readonly data = new Float32Array(STUDIO_GLASS.uniformBytes / 4);
  private pipeline: THREE.RenderPipeline;
  private slots: THREE.Vector4[] = [];

  constructor(private renderer: THREE.WebGPURenderer) {
    const nodes = Array.from({ length: 35 }, () => {
      const node = uniform(new THREE.Vector4());
      this.slots.push(node.value as THREE.Vector4);
      return node;
    });
    this.pipeline = new THREE.RenderPipeline(renderer, glassNode(this.target.texture, nodes));
    this.pipeline.outputColorTransform = false;
  }

  /** Îlots en pixels CSS du canevas ; `scale` = pixels du tampon par pixel CSS. */
  update(islands: readonly GlassIsland[], scale: number) {
    const { width: x, height: y } = this.renderer.domElement;
    if (this.target.width !== x || this.target.height !== y) this.target.setSize(x, y);
    glassUniformData(islands, x, y, scale, this.data);
    this.slots.forEach((slot, i) => slot.fromArray(this.data, i * 4));
  }

  /** Rend la scène dans la cible, puis le verre vers la cible d'origine (le canevas). */
  render(renderScene: () => void) {
    const renderer = this.renderer,
      previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    try {
      renderScene();
    } finally {
      renderer.setRenderTarget(previous);
    }
    this.pipeline.render();
  }

  dispose() {
    this.pipeline.dispose();
    this.target.dispose();
  }
}

/**
 * Îlots du plein écran posés sur le verre, par priorité (au plus 8). Un élément contenu dans un îlot déjà retenu est
 * ignoré (l'historique est dans l'îlot haut sur bureau, seul sur mobile). Même liste dans `immersive.css`, qui retire le
 * flou CSS de ces îlots tant que le verre est affiché.
 */
const GLASS_ISLAND_SELECTORS = [
  '.zen-exit-button',
  '.tool-capsule',
  '#studio-inspector',
  '.capsule-steps',
  '.mobile-more-menu',
  '.top-actions',
  '.top-island-history',
  '.step-rail',
  '.view-angles',
  '.history-buttons',
  '.app-shell > .statusbar',
  '.studio-guide-toggle',
];

/** Mesure les îlots visibles et non transparents, en pixels CSS relatifs au canevas. */
function measureGlassIslands(canvas: Element, stroking: boolean) {
  const frame = canvas.getBoundingClientRect(),
    picked: Element[] = [],
    islands: GlassIsland[] = [];
  for (const element of document.querySelectorAll(GLASS_ISLAND_SELECTORS.join())) {
    const rect = element.getBoundingClientRect(),
      style = getComputedStyle(element);
    if (
      islands.length < STUDIO_GLASS.maxShapes &&
      !picked.some(parent => parent.contains(element)) &&
      element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) &&
      rect.width > 4 &&
      rect.height > 4 &&
      !style.backgroundColor.endsWith(', 0)')
    ) {
      const radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, rect.width / 2, rect.height / 2),
        capsule = element.classList.contains('tool-capsule');
      picked.push(element);
      islands.push({
        x: rect.left - frame.left,
        y: rect.top - frame.top,
        width: rect.width,
        height: rect.height,
        radius,
        kind: radius >= Math.min(rect.width, rect.height) / 2 - 0.5 ? 1 : 0,
        opacity: stroking && !capsule ? STUDIO_GLASS.strokeOpacity : 1,
        press: 0,
      });
    }
  }
  return islands;
}

/**
 * Lot 40c : pose le verre sur le studio. Les îlots sont mesurés hors des gestes (mutation de classe, ouverture d'un
 * tiroir, fin de transition, redimensionnement) ; le crochet du studio décide de l'affichage à chaque image (option,
 * WebGPU, niveau graphique, jamais d'activation pendant un appui) et marque la racine `data-studio-glass` pour que les
 * îlots quittent leur flou CSS. La pression de la capsule (`press`) reste à 0 sur le web. Rend la fonction de retrait.
 */
export function attachStudioGlass(studio: Studio, host: RefObject<HTMLElement | null>, root: HTMLElement) {
  let frame = 0,
    islands: GlassIsland[] = [],
    key = '',
    pass: StudioGlassPass | null = null,
    shown = false;
  const hook: GlassFrame = (pressing, options, backend) => {
    const wanted =
      options.studioGlass === STUDIO_GLASS.model &&
      options.graphics !== 'low' &&
      backend === 'WebGPU' &&
      islands.length > 0;
    // Ni compilation ni changement de chemin de rendu pendant un appui.
    const next = pressing ? shown && wanted : wanted;
    if (next) {
      const canvas = renderer.domElement;
      (pass ??= new StudioGlassPass(renderer)).update(islands, canvas.width / Math.max(1, canvas.clientWidth));
    }
    if (next !== shown) root.toggleAttribute('data-studio-glass', (shown = next));
    return next ? pass : null;
  };
  const renderer = studio.setGlass(hook);
  const measure = () => {
    frame = 0;
    const canvas = host.current?.querySelector('canvas');
    if (!canvas) return;
    const next = measureGlassIslands(canvas, root.classList.contains('is-stroking')),
      nextKey = JSON.stringify(next);
    if (nextKey !== key) {
      key = nextKey;
      islands = next;
      studio.setGlass(hook);
    }
  };
  const schedule = () => {
    frame ||= requestAnimationFrame(measure);
  };
  const mutations = new MutationObserver(schedule);
  mutations.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'hidden', 'open', 'data-sheet'],
  });
  root.addEventListener('transitionend', schedule);
  addEventListener('resize', schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    mutations.disconnect();
    root.removeEventListener('transitionend', schedule);
    removeEventListener('resize', schedule);
    studio.setGlass(null);
    pass?.dispose();
    root.removeAttribute('data-studio-glass');
  };
}

/** Distance signée (négative à l'intérieur) d'une forme, en pixels (`glass_sdf`). */
const glassSdf = Fn(([p, rect, shape]: [Vec2, Vec4, Vec4]) => {
  const halfSize = rect.zw.max(vec2(0.5));
  const local = p.sub(rect.xy);
  const kind = shape.y;
  const pill = kind.greaterThan(0.5).and(kind.lessThan(1.5));
  const short = halfSize.x.min(halfSize.y);
  const r = select(pill, short, shape.x).clamp(0, short);
  const q = local.abs().sub(halfSize).add(r);
  const outside = q.max(vec2(0));
  // Norme L4 : coins en squircle (continuité de courbure) au lieu d'arcs de cercle.
  const a = outside.mul(outside);
  const l4 = a.x.mul(a.x).add(a.y.mul(a.y)).sqrt().sqrt();
  const corner = select(kind.greaterThan(1.5), l4, outside.length());
  return corner.add(q.x.max(q.y).min(0)).sub(r);
}).setLayout({
  name: 'studio_glass_sdf',
  type: 'float',
  inputs: [
    { name: 'p', type: 'vec2' },
    { name: 'rect', type: 'vec4' },
    { name: 'shape', type: 'vec4' },
  ],
});

/** Normale de bord sortante, par différences centrées (`glass_normal`), développée sur place (4 appels de `glassSdf`). */
const glassNormal = (p: Vec2, rect: Vec4, shape: Vec4) => {
  const e = 0.75;
  const dx = glassSdf(p.add(vec2(e, 0)), rect, shape).sub(glassSdf(p.sub(vec2(e, 0)), rect, shape));
  const dy = glassSdf(p.add(vec2(0, e)), rect, shape).sub(glassSdf(p.sub(vec2(0, e)), rect, shape));
  const g = vec2(dx, dy);
  const len = g.length();
  return select(len.lessThan(1e-5), vec2(0), g.div(len.max(1e-5)));
};

function glassNode(scene: THREE.Texture, slots: THREE.Node[]) {
  const [header, light] = slots as [Vec4, Vec4];
  const sceneAt = (p: Vec2) => {
    const clamped = p.clamp(vec2(0.5), header.xy.sub(vec2(0.5)));
    return texture(scene, clamped.div(header.xy)).level(float(0)).rgb;
  };
  // Flou de fond : disque de Vogel fixe à 8 échantillons bilinéaires (angle d'or), poids uniformes.
  const sceneBlurred = (p: Vec2, radius: Float) => {
    let acc: THREE.Node<'vec3'> = vec3(0);
    for (let k = 0; k < 8; k++) {
      const rr = radius.mul(Math.sqrt((k + 0.5) / 8)),
        angle = k * 2.39996323;
      acc = acc.add(sceneAt(p.add(vec2(Math.cos(angle), Math.sin(angle)).mul(rr))));
    }
    return select(radius.lessThan(0.5), sceneAt(p), acc.div(8));
  };

  const shade = (p: Vec2, rect: Vec4, shape: Vec4, optics: Vec4, lens: Vec4, sd: Float) => {
    const depth = sd.negate().max(0);
    const bevel = optics.y.max(1);
    const press = shape.w.clamp(0, 1);
    // Profil convexe : 1 au bord, 0 au-delà du biseau, raccord C1 (smoothstep).
    const t = float(1).sub(depth.div(bevel)).clamp(0, 1);
    const edge = t.mul(t).mul(float(3).sub(t.mul(2)));
    // La normale ne sert que dans le biseau et sur le liseré : cœur de l'îlot sans dérivées.
    const n = vec2(0).toVar();
    If(depth.lessThan(bevel.max(lens.w).add(1)), () => {
      n.assign(glassNormal(p, rect, shape));
    });
    // Grossissement léger vers le centre de la forme, accentué par la pression.
    const magnify = optics.z.max(1).add(press.mul(0.025));
    const amplitude = optics.x.mul(press.mul(0.3).add(1));
    // Réfraction de bord : la lentille convexe ramène la scène vers l'intérieur.
    const q = rect.xy.add(p.sub(rect.xy).div(magnify)).sub(n.mul(amplitude).mul(edge)).toVar();
    const col = sceneBlurred(q, lens.x).toVar();
    // Aberration chromatique faible, uniquement dans le biseau.
    const ca = optics.w.mul(amplitude).mul(edge);
    If(ca.greaterThan(0.05), () => {
      const red = sceneAt(q.add(n.mul(ca))).r;
      const blue = sceneAt(q.sub(n.mul(ca))).b;
      col.assign(vec3(mix(col.r, red, edge), col.g, mix(col.b, blue, edge)));
    });
    // Teinte du verre, un peu plus présente au cœur pour la lisibilité du contenu.
    // Teinte du natif omise : le web la règle à 0 (couleur portée par le papier CSS), le mélange serait l'identité.
    // Spéculaire de bord orienté par la lumière.
    const toLight = light.xy.add(vec2(1e-6, 0)).normalize();
    const facing = n.dot(toLight).max(0);
    const back = n.negate().dot(toLight).max(0);
    const rim = float(1).sub(depth.smoothstep(0, lens.w.max(0.5)));
    const spec = lens.y.mul(press.mul(0.6).add(1));
    // Le reflet interne doux du natif (0,06 × spéculaire × biseau) est omis : invisible sous le papier CSS.
    const lit = col.add(vec3(spec.mul(rim).mul(facing.add(back.mul(0.35)))));
    return lit.clamp(vec3(0), vec3(1));
  };

  return Fn(() => {
    const ip = ivec2(screenCoordinate.xy);
    const base = textureLoad(scene, ip, int(0));
    const count = header.z.clamp(0, STUDIO_GLASS.maxShapes);
    const p = screenCoordinate.xy;
    const col = base.rgb.toVar();
    const touched = float(0).toVar();
    If(header.w.greaterThanEqual(0.5).and(count.greaterThanEqual(1)), () => {
      // Formes déroulées à la construction : un seul shader, quel que soit le nombre d'îlots.
      for (let i = 0; i < STUDIO_GLASS.maxShapes; i++) {
        const rect = slots[3 + i * 4]! as Vec4,
          shape = slots[4 + i * 4]! as Vec4,
          optics = slots[5 + i * 4]! as Vec4,
          lens = slots[6 + i * 4]! as Vec4;
        const opacity = shape.z.clamp(0, 1);
        // Rejet rapide par boîte englobante (1 px d'antialiasing).
        const box = p.sub(rect.xy).abs().sub(rect.zw);
        If(
          count
            .greaterThan(i + 0.5)
            .and(opacity.greaterThan(0))
            .and(box.x.max(box.y).lessThanEqual(1)),
          () => {
            const sd = glassSdf(p, rect, shape).toVar();
            // Pas d'ombre portée (`lens.z`) : les îlots CSS gardent leur `box-shadow`, la passe la doublerait.
            // Corps du verre avec antialiasing d'un pixel sur la silhouette.
            const coverage = float(0.5).sub(sd).clamp(0, 1).mul(opacity);
            If(coverage.greaterThan(0), () => {
              col.assign(mix(col, shade(p, rect, shape, optics, lens, sd), coverage));
              touched.assign(1);
            });
          },
        );
      }
    });
    return select(touched.greaterThan(0.5), vec4(col, 1), base);
  })();
}
