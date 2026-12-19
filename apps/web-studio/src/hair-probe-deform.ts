import * as THREE from 'three/webgpu';

/**
 * hair-probe-deform-v1 : écartement local des cartes et des fibres autour de la sphère de test (hair-probe-v1).
 *
 * Chaque sommet visible (repos + flexions courantes) entré dans la sphère en est repoussé selon la normale,
 * en proportion de sa mobilité : l'amplitude de ses flexions de hair-motion, nulle aux racines ancrées.
 * Les mèches glissent donc autour de la sphère et s'en écartent d'autant plus qu'on va vers les pointes,
 * tandis que la flexion globale (hair-physics-v1) continue de s'appliquer. Seuls les sommets écrits sont
 * restaurés au repos ; tout est rendu à l'identique quand la sphère disparaît. Outil d'essai, hors look et projet.
 */
export const HAIR_PROBE_DEFORM = {
  model: 'hair-probe-deform-v1',
  /** Marge autour de la sphère, en fraction de son rayon. */
  clearance: 0.06,
  /** Mobilité normalisée (0 racine → 1 pointe) en deçà de laquelle un sommet reste fixe, puis pleine au-delà. */
  mobilityFrom: 0.04,
  mobilityTo: 0.45,
  /** Rayon d'adoucissement au-delà de la sphère (fraction du rayon) : évite une arête nette sur les cartes. */
  falloff: 0.35,
} as const;

interface State {
  geometry: THREE.BufferGeometry;
  position: THREE.BufferAttribute;
  rest: Float32Array;
  mobility: Float32Array;
  touched: Uint8Array;
  list: number[];
}

const CENTER = new THREE.Vector3();
const SCALE = new THREE.Vector3();
const INVERSE = new THREE.Matrix4();

export class HairProbeDeform {
  private states = new Map<THREE.Mesh, State>();
  /** Plus grand déplacement appliqué à la dernière résolution, en unités du monde. */
  maximum = 0;
  moved = 0;

  private state(mesh: THREE.Mesh): State | null {
    const known = this.states.get(mesh);
    const geometry = mesh.geometry,
      position = geometry.getAttribute('position');
    if (known && known.geometry === geometry && known.position === position) return known;
    if (known) this.release(known);
    if (!(position instanceof THREE.BufferAttribute) || position.itemSize !== 3) return null;
    const count = position.count,
      rest = new Float32Array(position.array as ArrayLike<number>),
      bends = geometry.morphAttributes.position ?? [],
      mobility = new Float32Array(count);
    let top = 0;
    for (let i = 0; i < count; i++) {
      let m = 0;
      for (const b of bends) m = Math.max(m, Math.hypot(b.getX(i), b.getY(i), b.getZ(i)));
      mobility[i] = m;
      if (m > top) top = m;
    }
    const { mobilityFrom: a, mobilityTo: b } = HAIR_PROBE_DEFORM;
    for (let i = 0; i < count; i++) mobility[i] = top > 0 ? THREE.MathUtils.smoothstep(mobility[i]! / top, a, b) : 0;
    const state = { geometry, position, rest, mobility, touched: new Uint8Array(count), list: [] };
    this.states.set(mesh, state);
    return state;
  }

  private release(state: State) {
    if (!state.list.length) return false;
    const array = state.position.array as Float32Array;
    for (const i of state.list) {
      array[i * 3] = state.rest[i * 3]!;
      array[i * 3 + 1] = state.rest[i * 3 + 1]!;
      array[i * 3 + 2] = state.rest[i * 3 + 2]!;
      state.touched[i] = 0;
    }
    state.list.length = 0;
    state.position.needsUpdate = true;
    return true;
  }

  /** Rend `true` si une géométrie a changé. */
  apply(meshes: readonly THREE.Mesh[], center: THREE.Vector3, radius: number): boolean {
    let changed = false;
    this.maximum = 0;
    this.moved = 0;
    const seen = new Set<THREE.Mesh>();
    for (const mesh of meshes) {
      if (!mesh.visible) continue;
      const state = this.state(mesh);
      if (!state) continue;
      seen.add(mesh);
      if (this.solve(mesh, state, center, radius)) changed = true;
    }
    for (const [mesh, state] of this.states)
      if (!seen.has(mesh)) {
        if (this.release(state)) changed = true;
        this.states.delete(mesh);
      }
    return changed;
  }

  private solve(mesh: THREE.Mesh, state: State, center: THREE.Vector3, radius: number) {
    mesh.updateWorldMatrix(true, false);
    INVERSE.copy(mesh.matrixWorld).invert();
    const c = CENTER.copy(center).applyMatrix4(INVERSE);
    SCALE.setFromMatrixScale(mesh.matrixWorld);
    const unit = (Math.abs(SCALE.x) + Math.abs(SCALE.y) + Math.abs(SCALE.z)) / 3 || 1;
    const r = (radius / unit) * (1 + HAIR_PROBE_DEFORM.clearance),
      outer = r * (1 + HAIR_PROBE_DEFORM.falloff),
      outer2 = outer * outer;
    const geometry = state.geometry,
      bends = geometry.morphAttributes.position ?? [],
      influences = mesh.morphTargetInfluences ?? [],
      relative = geometry.morphTargetsRelative;
    const active: { array: ArrayLike<number>; w: number }[] = [];
    let sum = 0;
    for (let k = 0; k < bends.length; k++) {
      const w = influences[k] ?? 0;
      sum += w;
      if (w !== 0) active.push({ array: bends[k]!.array, w });
    }
    const rest = state.rest,
      mobility = state.mobility,
      array = state.position.array as Float32Array,
      touched = state.touched,
      next: number[] = [];
    let changed = false;
    for (let i = 0, n = mobility.length; i < n; i++) {
      const m = mobility[i]!;
      if (m <= 0) continue;
      const o = i * 3;
      let x = rest[o]!,
        y = rest[o + 1]!,
        z = rest[o + 2]!;
      if (active.length) {
        if (!relative) {
          x *= 1 - sum;
          y *= 1 - sum;
          z *= 1 - sum;
        }
        for (const { array: b, w } of active) {
          x += b[o]! * w;
          y += b[o + 1]! * w;
          z += b[o + 2]! * w;
        }
      }
      const dx = x - c.x,
        dy = y - c.y,
        dz = z - c.z,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= outer2) continue;
      const d = Math.sqrt(d2) || 1e-9;
      // Pleine sortie de la sphère à l'intérieur, raccord doux jusqu'au rayon extérieur.
      const skin = (outer - r) * 0.18;
      const push = d < r ? r - d + skin : skin * (1 - THREE.MathUtils.smoothstep(d, r, outer));
      const s = (push * m) / d;
      if (s <= 0) continue;
      array[o] = rest[o]! + dx * s;
      array[o + 1] = rest[o + 1]! + dy * s;
      array[o + 2] = rest[o + 2]! + dz * s;
      touched[i] = 2;
      next.push(i);
      changed = true;
      const moved = push * m * unit;
      if (moved > this.maximum) this.maximum = moved;
    }
    // Sommets écartés à l'image précédente et libres maintenant : retour exact au repos.
    for (const i of state.list)
      if (touched[i] === 1) {
        const o = i * 3;
        array[o] = rest[o]!;
        array[o + 1] = rest[o + 1]!;
        array[o + 2] = rest[o + 2]!;
        touched[i] = 0;
        changed = true;
      }
    for (const i of next) touched[i] = 1;
    state.list = next;
    this.moved += next.length;
    if (changed) state.position.needsUpdate = true;
    return changed;
  }

  /** Retour exact au repos de tout ce qui a été écarté. */
  restore(): boolean {
    let changed = false;
    for (const state of this.states.values()) if (this.release(state)) changed = true;
    this.states.clear();
    this.maximum = 0;
    this.moved = 0;
    return changed;
  }
}
