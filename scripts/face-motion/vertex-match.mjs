// Appariement GLB → DNA par plus proche voisin : l’export glTF dédouble et réordonne les
// sommets mais conserve le repère et les positions du rig. Grille uniforme de 1 mm.
export function vertexMatcher(xs, ys, zs, cell = 0.1) {
  const grid = new Map(),
    key = (x, y, z) => `${x},${y},${z}`;
  for (let i = 0; i < xs.length; i++) {
    const k = key(Math.floor(xs[i] / cell), Math.floor(ys[i] / cell), Math.floor(zs[i] / cell));
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  }
  return (x, y, z) => {
    const [cx, cy, cz] = [Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)];
    let best = -1,
      distance = Infinity;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          for (const i of grid.get(key(cx + dx, cy + dy, cz + dz)) ?? []) {
            const d = Math.hypot(xs[i] - x, ys[i] - y, zs[i] - z);
            if (d < distance) {
              distance = d;
              best = i;
            }
          }
        }
    return { index: best, distance };
  };
}
