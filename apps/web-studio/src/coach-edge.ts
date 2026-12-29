import type { BrushStroke, CanonicalUV, MakeupLook } from '../../../packages/domain/src';
import { subzoneAt } from '../../../packages/domain/src/face-subzones';
import { brushOffset } from '../../../packages/domain/src/skin-width';
import { contactWeight } from '../../../packages/domain/src/brush-contact';

/** Neuf points équidistants le long du glisser : le résultat est indépendant du débit du pointeur. */
function pathPoints(stroke: BrushStroke) {
  const { samples } = stroke;
  const lengths = [0];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!.uv,
      b = samples[i]!.uv;
    lengths.push(lengths[i - 1]! + Math.hypot(a.u - b.u, a.v - b.v));
  }
  const total = lengths.at(-1)!;
  if (total < Math.max(0.001, stroke.radiusUV * 0.15)) return [];
  let i = 1;
  return Array.from({ length: 9 }, (_, n) => {
    const distance = (total * n) / 8;
    while (i < lengths.length - 1 && lengths[i]! < distance) i++;
    const a = samples[i - 1]!.uv,
      b = samples[i]!.uv;
    const t = (distance - lengths[i - 1]!) / (lengths[i]! - lengths[i - 1]! || 1);
    return { u: a.u + t * (b.u - a.u), v: a.v + t * (b.v - a.v) };
  });
}

/** Enveloppe du contact balayé en UV, avant le passage de l’estompeur. */
function sweptWeight(stroke: BrushStroke, point: CanonicalUV) {
  const { samples, radiusUV, contact } = stroke;
  if (contact && !subzoneAt(point, contact.target)) return 0;
  let weight = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 1)]!,
      b = samples[i]!;
    const du = b.uv.u - a.uv.u,
      dv = b.uv.v - a.uv.v;
    const t = Math.max(0, Math.min(1, ((point.u - a.uv.u) * du + (point.v - a.uv.v) * dv) / (du * du + dv * dv || 1)));
    if (a.pressure + t * (b.pressure - a.pressure) <= 0) continue;
    const [dx, dy] = brushOffset(b, radiusUV, point.u - a.uv.u - t * du, point.v - a.uv.v - t * dv);
    if (dx * dx + dy * dy >= 1) continue;
    const w = contact ? contactWeight(contact.brush, dx, dy, b.angleRad, contact.model) : 1 - dx * dx - dy * dy;
    weight = Math.max(weight, w);
  }
  return weight;
}

export function followsDepositEdge(look: MakeupLook, index: number, existing?: ReadonlySet<string>) {
  const blend = look.strokes[index]!,
    points = pathPoints(blend);
  const layer = look.layers.find(item => item.id === blend.layerId);
  if (!points.length || !layer || layer.visible === false || layer.opacity === 0) return false;
  const weights = points.map(() => 0);
  for (let i = 0; i < index; i++) {
    const source = look.strokes[i]!;
    if (source.mode === 'smudge' || existing?.has(source.id)) continue;
    if (source.layerId !== blend.layerId && !('surface' in source && source.surface?.layerIds.includes(blend.layerId)))
      continue;
    for (const [j, point] of points.entries()) {
      const w = sweptWeight(source, point);
      weights[j] = source.mode === 'erase' ? weights[j]! * (1 - w) : Math.max(weights[j]!, w);
    }
  }
  // Le trajet doit longer le flanc du dépôt ; traverser le cœur ou rester au large ne suffit pas.
  return weights.every(w => w < 0.72) && weights.filter(w => w >= 0.025 && w <= 0.55).length >= 6;
}
