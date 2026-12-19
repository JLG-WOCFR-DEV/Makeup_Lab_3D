import { createStudyLook, parseLook, type BrushStroke, type CanonicalUV, type MakeupLook } from '../../packages/domain/src';
import { CATALOG, kitFrom } from '../../packages/domain/src/catalog';
import { parseCanonicalOBJ } from '../../packages/face-canonical/src/model';

/** Look de comparaison, en vrais gestes du moteur placés sur les repères canoniques (rien n'est figé dans la texture). */
export async function studyLook(lipProduct = 'rouge-nude', lipLayout = 'crisp', lipPressure = 1, faceOBJ?: string, lipBands?: number[][]): Promise<MakeupLook> {
  const face = parseCanonicalOBJ(faceOBJ ?? await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  const mark = (i: number): CanonicalUV => ({ u: face.uv[i * 2]!, v: face.uv[i * 2 + 1]! });
  const look = createStudyLook(kitFrom(CATALOG, ['bronzer-poudre-terre', 'fard-chocolat', 'eyeliner-creme-noir', lipProduct, 'gloss-clear']));
  let id = 0;
  const line = (product: string, regions: string[], points: CanonicalUV[], radiusUV: number, pressure: number) => {
    const samples: BrushStroke['samples'] = [];
    for (let i = 0; i + 1 < points.length; i++) for (let k = 0; k < 3; k++) {
      const a = points[i]!, b = points[i + 1]!, t = k / 3;
      samples.push({ uv: { u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t }, pressure, tMs: samples.length * 16, angleRad: 0 });
    }
    for (const region of regions) {
      const layer = look.layers.find(l => l.productId === product && l.region === region), item = look.products.find(p => p.id === product)!;
      if (layer) look.strokes.push({ id: `etude-${id++}`, layerId: layer.id, radiusUV, load: .65, mode: 'deposit', seed: item.parameters.seed, applicator: item.family === 'powder' ? 'soft-brush' : 'precision-tip', samples } as BrushStroke);
    }
  };
  const lids = ['leftEyelid', 'rightEyelid'];
  for (const crease of [[226, 225, 224, 223, 222, 221], [446, 445, 444, 443, 442, 441], [130, 247, 30, 29, 27, 28, 56, 190], [359, 467, 260, 259, 257, 258, 286, 414]]) line('fard-chocolat', lids, crease.map(mark), .012, .6);
  const wing = (a: number, b: number) => { const p = mark(a), q = mark(b); return { u: p.u + (p.u - q.u) * .22, v: p.v + (p.v - q.v) * .22 - .004 }; };
  for (const [tail, lash] of [[wing(33, 133), [33, 246, 161, 160, 159, 158, 157, 173, 133]], [wing(263, 362), [263, 466, 388, 387, 386, 385, 384, 398, 362]]] as const) line('eyeliner-creme-noir', [...lids, 'faceSkin'], [tail, ...lash.map(mark)], .0065, .9);
  for (const lower of [[33, 7, 163, 144, 145, 153], [263, 249, 390, 373, 374, 380]]) line('eyeliner-creme-noir', [...lids, 'faceSkin'], lower.map(mark), .0045, .6);
  if (lipLayout === 'v1') {
    for (const lip of [[61, 40, 37, 0, 267, 270, 291], [61, 185, 39, 37, 0, 267, 269, 409, 291], [78, 81, 13, 311, 308]]) line(lipProduct, ['upperLip', 'lowerLip'], lip.map(mark), .019, .85);
    for (const lip of [[61, 91, 84, 17, 314, 321, 291], [78, 88, 14, 318, 308], [61, 146, 181, 17, 405, 375, 291]]) line(lipProduct, ['upperLip', 'lowerLip'], lip.map(mark), .019, .85);
  } else {
    // Bord fondu (soft) : tracés lissés entre contour intérieur (f = 0) et contour extérieur (f = 1), découpés en tronçons dont le rayon suit
    // l'épaisseur locale. La pression décroît vers le contour : le dépôt s'éteint avant la limite du masque, qui n'apparaît plus.
    const smooth = (ids: number[], n: number) => {
      const p = ids.map(mark), out: CanonicalUV[] = [];
      for (let k = 0; k < n; k++) {
        const s = k / (n - 1) * (p.length - 1), i = Math.min(Math.floor(s), p.length - 2), t = s - i;
        const [a, b, c, d] = [p[Math.max(i - 1, 0)]!, p[i]!, p[i + 1]!, p[Math.min(i + 2, p.length - 1)]!];
        const cr = (x0: number, x1: number, x2: number, x3: number) => .5 * (2 * x1 + (x2 - x0) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t * t + (3 * x1 - x0 - 3 * x2 + x3) * t * t * t);
        out.push({ u: cr(a.u, b.u, c.u, d.u), v: cr(a.v, b.v, c.v, d.v) });
      }
      return out;
    };
    // Contour net (crisp) : les mêmes tracés de remplissage, puis une bordure fine à pleine pression dont le rayon
    // s'arrête juste à l'intérieur du contour. Le profil (1 − d²)^0,7 du pinceau crème donne alors un bord court.
    const SOFT = [[.45, .34, .62], [.2, .24, .5], [.66, .22, .44], [.82, .13, .24], [.93, .075, .11]];
    const CRISP = [[.42, .36, .62], [.18, .24, .52], [.64, .24, .52], [.8, .16, .55], [1.05, .08, .55], [1.05, .04, .5]];
    const N = 49, SEGMENT = 6, bands = (lipBands ?? (lipLayout === 'soft' ? SOFT : CRISP)).map(([f, k, p]) => ({ f: f!, k: k!, p: p! * lipPressure }));
    // Le masque relie les repères par des segments droits : sur une partie convexe la courbe lissée sort de ces segments.
    // En mode net, chaque contour est ramené vers l'autre au plus proche des deux tracés, pour ne jamais être recoupé.
    const poly = (ids: number[], n: number) => Array.from({ length: n }, (_, k) => {
      const s = k / (n - 1) * (ids.length - 1), i = Math.min(Math.floor(s), ids.length - 2), t = s - i, a = mark(ids[i]!), b = mark(ids[i + 1]!);
      return { u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t };
    });
    const inside = (curve: CanonicalUV[], chord: CanonicalUV[], other: CanonicalUV[]) => lipLayout === 'soft' ? curve
      : curve.map((c, k) => Math.hypot(c.u - other[k]!.u, c.v - other[k]!.v) <= Math.hypot(chord[k]!.u - other[k]!.u, chord[k]!.v - other[k]!.v) ? c : chord[k]!);
    const lips = [
      { region: 'upperLip', outer: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291], inner: [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308] },
      { region: 'lowerLip', outer: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291], inner: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308] },
    ];
    for (const { region, outer, inner } of lips) {
      const so = smooth(outer, N), si = smooth(inner, N), o = inside(so, poly(outer, N), si), i = inside(si, poly(inner, N), so);
      const w = o.map((p, k) => Math.hypot(p.u - i[k]!.u, p.v - i[k]!.v));
      for (const band of bands) for (let start = 0; start < N - 1; start += SEGMENT) {
        const end = Math.min(N - 1, start + SEGMENT), path: CanonicalUV[] = [];
        const width = w.slice(start, end + 1).reduce((a, b) => a + b, 0) / (end - start + 1), radius = Math.max(.0025, band.k * width);
        // f ≥ 1 : bordure posée à un rayon (× f) en retrait du contour, pour que l'empreinte s'arrête sur lui quelle que soit l'épaisseur.
        for (let k = start; k <= end; k++) {
          const f = band.f >= 1 ? Math.max(0, 1 - radius * band.f / w[k]!) : band.f;
          path.push({ u: i[k]!.u + (o[k]!.u - i[k]!.u) * f, v: i[k]!.v + (o[k]!.v - i[k]!.v) * f });
        }
        line(lipProduct, [region], path, radius, band.p);
      }
    }
  }
  line('gloss-clear', ['lowerLip', 'upperLip'], [84, 17, 314].map(mark), .014, .5);
  return parseLook(JSON.stringify(look));
}
