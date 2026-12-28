/**
 * hair-card-motion-v1 : les coupes en cartes suivent les mêmes guides que les vraies mèches (hair-dynamics-v1). Une carte
 * est une mèche : sa ligne moyenne, de la racine à la pointe, s'attache à deux guides ; chacun de ses sommets, et les
 * fibres qu'elle porte, lisent leur déplacement dans le shader. Leur contact avec les bijoux et la sphère de test reste
 * celui des cartes (hair-jewelry-contact, hair-probe-deform). Chargé avec la première coupe ; ni look, ni projet.
 */
import * as THREE from 'three/webgpu';
import { Fn, positionLocal, uniform, vec3 } from 'three/tsl';
import { hairMotionAmplitude } from './hair-motion';
import { cardMotionSlope } from './hair-shading';
import { HairMotionBuffer, HairStrandMotion, type HairMotionTarget } from './hair-strand-motion';
import type { HairRig } from './hair-dynamics';
import type { AvatarHair } from './avatar-hair';
import { HAIR_FIBRES } from './hair-fibres';

/** Rangées gardées par carte. */
const ROWS = 12;
/** Attache d'un sommet : guides, poids du premier, mobilité, position le long du guide ; 16 bits chacun. */
const VALUES = 4;

export class CardMotion implements HairMotionTarget {
  readonly buffer = new HairMotionBuffer();
  readonly motion: HairStrandMotion;
  /** Repère des guides (mètres) vers celui du maillage dessiné. */
  private readonly toCard = uniform(new THREE.Matrix3()).onObjectUpdate(
    ({ object }) => object?.userData.hairToCard as THREE.Matrix3,
  );
  readonly node = Fn(() => {
    const position = positionLocal.toVar(),
      slope = vec3(0).toVar();
    this.buffer.displaceCard(
      position as unknown as THREE.Node<'vec3'>,
      this.toCard as unknown as THREE.Node<'mat3'>,
      slope as unknown as THREE.Node<'vec3'>,
    );
    cardMotionSlope.assign(slope);
    return position;
  })() as unknown as THREE.Node<'vec3'>;
  /** Par maillage de cartes : mèche de chaque sommet et rang fractionnaire dans cette mèche. */
  private places: { chain: Int32Array; at: Float32Array }[] = [];
  private starts = new Uint32Array(1);
  constructor(private readonly hair: AvatarHair) {
    this.motion = new HairStrandMotion(this.buffer, this, hair, hairMotionAmplitude(hair.style) / 0.0017, true);
  }
  /** Tout maillage au matériau déplacé porte l'attribut, nul tant que les guides ne sont pas prêts : il ne bouge pas. */
  adopt(mesh: THREE.Mesh) {
    const { geometry } = mesh,
      { root } = this.hair;
    mesh.updateWorldMatrix(true, false);
    mesh.userData.hairToCard = new THREE.Matrix3().setFromMatrix4(
      mesh.matrixWorld.clone().invert().multiply(root.matrixWorld),
    );
    if (!geometry.hasAttribute('hairGuide'))
      geometry.setAttribute(
        'hairGuide',
        new THREE.Uint16BufferAttribute(
          new Uint16Array(geometry.getAttribute('position').count * VALUES),
          VALUES,
          true,
        ),
      );
  }
  chains() {
    const { hair } = this,
      points: number[] = [],
      starts = [0],
      lead: number[] = [],
      p = new THREE.Vector3(),
      toHair = new THREE.Matrix4();
    hair.root.updateWorldMatrix(true, true);
    const inverse = hair.root.matrixWorld.clone().invert();
    this.places = hair.cards.map((mesh, m) => {
      const { geometry } = mesh,
        position = geometry.getAttribute('position'),
        seeds = geometry.getAttribute('hairCoverageSeed'),
        distance = hair.rootDistances[m]!,
        cards = new Map<number, number[]>(),
        chain = new Int32Array(position.count).fill(-1),
        at = new Float32Array(position.count);
      toHair.multiplyMatrices(inverse, mesh.matrixWorld);
      for (let i = 0; i < position.count; i++) {
        const seed = seeds.getX(i),
          list = cards.get(seed);
        if (list) list.push(i);
        else cards.set(seed, [i]);
      }
      for (const list of cards.values()) {
        let low = Infinity,
          high = 0;
        for (const i of list) {
          low = Math.min(low, distance[i]!);
          high = Math.max(high, distance[i]!);
        }
        const span = high - low;
        if (!(span > 1e-4)) continue;
        // Moyenne de chaque rangée : la carte garde sa largeur, seule sa ligne médiane est simulée.
        const sums = new Float64Array(ROWS * 5);
        for (const i of list) {
          const t = ((distance[i]! - low) / span) * (ROWS - 1),
            o = Math.round(t) * 5;
          p.fromBufferAttribute(position, i).applyMatrix4(toHair);
          sums[o]! += p.x;
          sums[o + 1]! += p.y;
          sums[o + 2]! += p.z;
          sums[o + 3]! += t;
          sums[o + 4]!++;
        }
        const rows: number[] = [];
        for (let r = 0; r < ROWS; r++) {
          const n = sums[r * 5 + 4]!;
          if (!n) continue;
          points.push(sums[r * 5]! / n, sums[r * 5 + 1]! / n, sums[r * 5 + 2]! / n);
          rows.push(sums[r * 5 + 3]! / n);
        }
        const s = starts.length - 1;
        starts.push(starts[s]! + rows.length);
        lead.push(low);
        for (const i of list) {
          const t = ((distance[i]! - low) / span) * (ROWS - 1);
          let r = 0;
          while (r < rows.length - 2 && rows[r + 1]! < t) r++;
          chain[i] = s;
          at[i] = r + Math.min(1, Math.max(0, (t - rows[r]!) / (rows[r + 1]! - rows[r]! || 1)));
        }
      }
      return { chain, at };
    });
    this.starts = Uint32Array.from(starts);
    return {
      points: Float32Array.from(points),
      starts: this.starts.slice(),
      count: starts.length - 1,
      lead: Float32Array.from(lead),
    };
  }
  bind({ bind }: HairRig) {
    const guides = (mesh: THREE.Mesh) => mesh.geometry.getAttribute('hairGuide') as THREE.BufferAttribute;
    this.hair.cards.forEach((mesh, m) => {
      const { chain, at } = this.places[m]!,
        out = guides(mesh).array as Uint16Array;
      out.fill(0);
      for (let i = 0; i < chain.length; i++) {
        if (chain[i]! < 0) continue;
        const r = Math.floor(at[i]!),
          t = at[i]! - r,
          a = (this.starts[chain[i]!]! + r) * VALUES,
          b = Math.min(a + VALUES, (this.starts[chain[i]! + 1]! - 1) * VALUES);
        out[i * VALUES] = bind[a]!;
        for (let k = 1; k < VALUES; k++) out[i * VALUES + k] = Math.round(bind[a + k]! * (1 - t) + bind[b + k]! * t);
      }
      guides(mesh).needsUpdate = true;
    });
    // Une fibre est tenue par trois sommets d'une même carte à chaque section.
    for (const { mesh, data, source } of this.hair.cardFibres) {
      const from = guides(source).array,
        out = guides(mesh).array as Uint16Array,
        { indices, weights } = data.binding;
      for (let i = 0; i < out.length / VALUES; i++) {
        const o = Math.floor(i / HAIR_FIBRES.sides) * 3;
        out[i * VALUES] = from[indices[o]! * VALUES]!;
        for (let k = 1; k < VALUES; k++) {
          let sum = 0;
          for (let c = 0; c < 3; c++) sum += from[indices[o + c]! * VALUES + k]! * weights[o + c]!;
          out[i * VALUES + k] = Math.min(65535, Math.max(0, Math.round(sum)));
        }
      }
      guides(mesh).needsUpdate = true;
    }
  }
  dispose() {
    this.motion.dispose();
    this.buffer.dispose();
  }
}
