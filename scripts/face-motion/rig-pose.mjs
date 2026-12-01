// Évaluation hors ligne de RigLogic (LOD0) : contrôles bruts → PSD → articulations → peau.
// Sémantique d’après RigLogicLib et RigUnit_RigLogic.cpp : translation neutre + delta,
// rotation neutre × delta (Euler XYZ en degrés), échelle 1 + delta.

const rad = Math.PI / 180;
const multiply = (a, b) => {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      out[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
  return out;
};
const invert = m => {
  // Transformation affine : inverse par cofacteurs du bloc 3×3.
  const [a, b, c, , d, e, f, , g, h, i, , tx, ty, tz] = m;
  const A = e * i - f * h,
    B = c * h - b * i,
    C = b * f - c * e,
    D = f * g - d * i,
    E = a * i - c * g,
    F = c * d - a * f,
    G = d * h - e * g,
    H = b * g - a * h,
    I = a * e - b * d;
  const det = a * A + d * B + g * C;
  const out = new Float64Array(16);
  out[0] = A / det;
  out[1] = B / det;
  out[2] = C / det;
  out[4] = D / det;
  out[5] = E / det;
  out[6] = F / det;
  out[8] = G / det;
  out[9] = H / det;
  out[10] = I / det;
  out[12] = -(out[0] * tx + out[4] * ty + out[8] * tz);
  out[13] = -(out[1] * tx + out[5] * ty + out[9] * tz);
  out[14] = -(out[2] * tx + out[6] * ty + out[10] * tz);
  out[15] = 1;
  return out;
};
const rotation = (x, y, z) => {
  // Rotation XYZ de Maya à vecteurs lignes : v · Rx · Ry · Rz, soit Rz · Ry · Rx en colonnes.
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  return new Float64Array([
    cy * cz,
    cy * sz,
    -sy,
    0,
    sx * sy * cz - cx * sz,
    sx * sy * sz + cx * cz,
    sx * cy,
    0,
    cx * sy * cz + sx * sz,
    cx * sy * sz - sx * cz,
    cx * cy,
    0,
    0,
    0,
    0,
    1,
  ]);
};

export class RigPose {
  constructor(dna) {
    this.dna = dna;
    const { definition: d } = dna;
    this.rawCount = d.raw.length;
    this.jointCount = d.joints.length;
    this.rawIndex = new Map(d.raw.map((name, i) => [name, i]));
    this.order = [];
    const seen = new Uint8Array(this.jointCount);
    const visit = j => {
      if (seen[j]) return;
      seen[j] = 1;
      const parent = d.hierarchy[j];
      if (parent !== j) visit(parent);
      this.order.push(j);
    };
    for (let j = 0; j < this.jointCount; j++) visit(j);
    this.neutralWorld = this.world(new Float32Array(this.jointCount * 9));
    this.neutralInverse = this.neutralWorld.map(invert);
  }
  /** Valeurs brutes nommées → sorties d’articulation LOD0. Les quaternions de cou restent à l’identité. */
  joints(controls) {
    const { behavior: b } = this.dna,
      inputs = new Float32Array(b.colCount);
    for (const [name, index] of this.rawIndex) if (name.endsWith('.qw')) inputs[index] = 1;
    for (const [name, value] of Object.entries(controls)) {
      const index = this.rawIndex.get(name.startsWith('CTRL_') ? name : `CTRL_expressions.${name}`);
      if (index === undefined) throw new Error(`Contrôle inconnu : ${name}`);
      inputs[index] = value;
    }
    const psd = new Float32Array(b.psdCount).fill(1);
    for (let i = 0; i < b.psds.rows.length; i++)
      psd[b.psds.rows[i] - this.rawCount] *= (inputs[b.psds.columns[i]] ?? 0) * b.psds.values[i];
    for (let i = 0; i < psd.length; i++) inputs[this.rawCount + i] = Math.max(0, Math.min(1, psd[i]));
    const out = new Float32Array(this.jointCount * 9);
    for (const group of b.groups) {
      const rows = group.lods[0],
        columns = group.inputs.length,
        width = group.outputs.length;
      for (let row = 0; row < rows; row++) {
        let sum = 0;
        for (let column = 0; column < columns; column++)
          sum += group.values[row * columns + column] * (inputs[group.inputs[column]] ?? 0); // entrées RBF du cou : nulles au repos
        out[group.outputs[row]] += sum;
      }
      if (width < rows) throw new Error('Groupe d’articulations incohérent.');
    }
    return out;
  }
  world(delta) {
    const { definition: d } = this.dna,
      world = new Array(this.jointCount);
    for (const j of this.order) {
      const base = j * 9;
      const neutral = rotation(d.rotations.x[j] * rad, d.rotations.y[j] * rad, d.rotations.z[j] * rad);
      const local = multiply(neutral, rotation(delta[base + 3] * rad, delta[base + 4] * rad, delta[base + 5] * rad));
      const [sx, sy, sz] = [1 + delta[base + 6], 1 + delta[base + 7], 1 + delta[base + 8]];
      for (let i = 0; i < 3; i++) {
        local[i] *= sx;
        local[i + 4] *= sy;
        local[i + 8] *= sz;
      }
      local[12] = d.translations.x[j] + delta[base];
      local[13] = d.translations.y[j] + delta[base + 1];
      local[14] = d.translations.z[j] + delta[base + 2];
      const parent = d.hierarchy[j];
      world[j] = parent === j ? local : multiply(world[parent], local);
    }
    return world;
  }
  /** Skinning linéaire d’un maillage LOD0 ; renvoie les positions posées. */
  skin(mesh, delta) {
    const world = this.world(delta),
      palette = world.map((matrix, j) => multiply(matrix, this.neutralInverse[j]));
    const count = mesh.positions.x.length,
      out = new Float32Array(count * 3);
    for (let v = 0; v < count; v++) {
      const x = mesh.positions.x[v],
        y = mesh.positions.y[v],
        z = mesh.positions.z[v],
        { weights, joints } = mesh.skin[v];
      let px = 0,
        py = 0,
        pz = 0;
      for (let i = 0; i < weights.length; i++) {
        const m = palette[joints[i]],
          w = weights[i];
        px += w * (m[0] * x + m[4] * y + m[8] * z + m[12]);
        py += w * (m[1] * x + m[5] * y + m[9] * z + m[13]);
        pz += w * (m[2] * x + m[6] * y + m[10] * z + m[14]);
      }
      out[v * 3] = px;
      out[v * 3 + 1] = py;
      out[v * 3 + 2] = pz;
    }
    return out;
  }
}
