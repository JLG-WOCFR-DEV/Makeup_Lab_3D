import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landmarkUV, parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';

// Contrôle des recettes de styles par les règles de métier (knowledge/maquillage/regles.json). Géométrie seule, en
// coordonnées canoniques sur le masque des nouvelles études : c'est une condition nécessaire, pas une preuve du rendu.
// MAKEUP_RULES_REPORT=<fichier.json> écrit le détail.
type UV = [number, number];
interface Zone {
  mirror?: boolean;
  pose?: string;
  paths: UV[][];
  regions?: string[];
  pathRadii?: number[];
}
interface Step {
  product: string;
  zones: string[];
  radius: number;
  coats: number;
  tool: string;
}
interface Template {
  id: string;
  label: string;
  steps: Step[];
}
interface Rule {
  id: string;
  check: string;
  severity: 'obligatoire' | 'conseil';
  kinds?: string[];
  styles?: string[];
  [key: string]: unknown;
}

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v8');
const recipes = JSON.parse(readFileSync('apps/web-studio/src/data/look-templates.json', 'utf8')) as {
  zones: Record<string, Zone>;
  templates: Template[];
};
const knowledge = JSON.parse(readFileSync('knowledge/maquillage/regles.json', 'utf8')) as {
  effectiveRadius: Record<string, number>;
  rules: Rule[];
};
const catalog = JSON.parse(readFileSync('packages/domain/catalog/makeup-catalog.v2.json', 'utf8')) as {
  entries: { kind: string; product: { id: string; family: string } }[];
};
const entry = new Map(catalog.entries.map(item => [item.product.id, item]));
const rule = (id: string) => knowledge.rules.find(item => item.id === id)!;
const lm = (index: number): UV => {
  const p = landmarkUV(face, index);
  return [p.u, p.v];
};

const kindOf = (step: Step) => entry.get(step.product)?.kind ?? '?';
const pathsOf = (name: string) => {
  const zone = recipes.zones[name]!;
  return zone.mirror ? [...zone.paths, ...zone.paths.map(path => path.map(([u, v]) => [1 - u, v] as UV))] : zone.paths;
};
/** Points along each polyline, about every 0.002 UV. */
function samples(paths: UV[][]): UV[] {
  const out: UV[] = [];
  for (const path of paths) {
    if (path.length === 1) out.push(path[0]!);
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i]!, path[i + 1]!],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.002));
      for (let k = 0; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  }
  return out;
}
const stepSamples = (step: Step) => samples(step.zones.flatMap(pathsOf));
const segmentDistance = ([u, v]: UV, [a, b]: [UV, UV]) => {
  const du = b[0] - a[0],
    dv = b[1] - a[1],
    t = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1)));
  return Math.hypot(u - a[0] - t * du, v - a[1] - t * dv);
};

// Cellules des lèvres, pas de 0,001 UV.
const lipCells: UV[] = [];
for (let u = 0.36; u < 0.64; u += 0.001)
  for (let v = 0.24; v < 0.37; v += 0.001) {
    const region = classify({ u, v });
    if (region === 'upperLip' || region === 'lowerLip') lipCells.push([u, v]);
  }
const [commissureR, commissureL] = [lm(61), lm(291)];
const eyeOuter = lm(33),
  lowerLash = lm(7),
  browTail = lm(46),
  alar = lm(129),
  pupilU = (lm(33)[0] + lm(133)[0]) / 2;
const angle = (from: UV, to: UV) => (Math.atan2(to[1] - from[1], -(to[0] - from[0])) * 180) / Math.PI; // vers l'extérieur de l'œil droit

interface Finding {
  rule: string;
  severity: string;
  style: string;
  ok: boolean;
  detail: string;
}
const findings: Finding[] = [];
const record = (id: string, style: string, ok: boolean, detail: string) =>
  findings.push({ rule: id, severity: rule(id).severity, style, ok, detail });
const index = (template: Template, kinds: string[]) =>
  template.steps.flatMap((step, i) => (kinds.includes(kindOf(step)) ? [i] : []));

for (const template of recipes.templates) {
  const style = template.id;
  // Rouge plein : l'union des chemins d'un même produit couvre les lèvres et les commissures.
  {
    const r = rule('levres.rouge-plein'),
      kinds = r.kinds!;
    const byProduct = new Map<string, Step[]>();
    for (const step of template.steps)
      if (kinds.includes(kindOf(step)) && step.tool === 'deposit')
        byProduct.set(step.product, [...(byProduct.get(step.product) ?? []), step]);
    for (const [product, steps] of byProduct) {
      const disks = steps.flatMap(step =>
        stepSamples(step).map(point => [point, step.radius * knowledge.effectiveRadius.lip!] as const),
      );
      const covered = (cell: UV) => disks.some(([[u, v], radius]) => Math.hypot(cell[0] - u, cell[1] - v) <= radius);
      const coverage = lipCells.filter(covered).length / lipCells.length;
      const corners = lipCells.filter(
        cell =>
          Math.min(
            Math.hypot(cell[0] - commissureR[0], cell[1] - commissureR[1]),
            Math.hypot(cell[0] - commissureL[0], cell[1] - commissureL[1]),
          ) <= (r.commissureRadius as number),
      );
      const cornerCoverage = corners.filter(covered).length / corners.length;
      record(
        r.id,
        style,
        coverage >= (r.minCoverage as number) && cornerCoverage >= (r.minCommissureCoverage as number),
        `${product} : lèvres ${(coverage * 100).toFixed(1)} %, commissures ${(cornerCoverage * 100).toFixed(1)} %`,
      );
    }
  }
  // Gloss au centre et en dernier.
  for (const i of index(template, rule('levres.gloss-centre').kinds!)) {
    const step = template.steps[i]!,
      spread = Math.max(...stepSamples(step).map(([u]) => Math.abs(u - 0.5)));
    record(
      'levres.gloss-centre',
      style,
      spread <= (rule('levres.gloss-centre').maxHalfWidth as number),
      `${step.zones.join(',')} : demi-largeur ${spread.toFixed(3)}`,
    );
    const later = template.steps
      .slice(i + 1)
      .filter(
        other =>
          other.zones.some(name => (recipes.zones[name]?.regions ?? []).some(region => region.endsWith('Lip'))) &&
          kindOf(other) !== kindOf(step),
      );
    record(
      'levres.gloss-dernier',
      style,
      later.length === 0,
      later.length ? `après : ${later.map(other => other.product).join(', ')}` : 'dernier produit de lèvres',
    );
  }
  // Crayon avant le rouge.
  for (const i of index(template, rule('levres.crayon-avant').kinds!)) {
    const before = index(template, rule('levres.rouge-plein').kinds!).filter(j => j < i);
    record(
      'levres.crayon-avant',
      style,
      before.length === 0,
      before.length ? 'rouge posé avant le crayon' : 'crayon avant le rouge',
    );
  }
  // Douyin : dégradé sans crayon.
  if (rule('levres.degrade-douyin').styles!.includes(style)) {
    const liner = index(template, rule('levres.crayon-avant').kinds!).length,
      smudged = template.steps.some(
        step =>
          step.tool === 'smudge' &&
          step.zones.some(name => (recipes.zones[name]?.regions ?? []).some(region => region.endsWith('Lip'))),
      );
    record('levres.degrade-douyin', style, !liner && smudged, `crayon : ${liner}, estompe des lèvres : ${smudged}`);
  }
  // Sourcils.
  for (const step of template.steps.filter(step => kindOf(step) === 'Crayon sourcils')) {
    for (const path of step.zones.flatMap(name => recipes.zones[name]!.paths)) {
      const inner = path.reduce((a, b) => (b[0] > a[0] ? b : a)),
        tail = path.reduce((a, b) => (b[0] < a[0] ? b : a));
      const [lo, hi] = rule('sourcils.depart').range as [number, number];
      record('sourcils.depart', style, inner[0] >= lo && inner[0] <= hi, `départ u = ${inner[0].toFixed(3)}`);
      // Ligne aile du nez → coin externe, prolongée jusqu'à la hauteur de la queue.
      const t = (tail[1] - alar[1]) / (eyeOuter[1] - alar[1]),
        target = alar[0] + (eyeOuter[0] - alar[0]) * t;
      // Hauteur : la queue (son centre) ne descend pas sous le bas du départ, à une demi-épaisseur (0,02) sous son centre.
      record(
        'sourcils.queue',
        style,
        tail[0] <= target + (rule('sourcils.queue').tolerance as number) && tail[1] >= inner[1] - 0.02,
        `queue u = ${tail[0].toFixed(3)} (ligne aile–coin externe : ${target.toFixed(3)}), v queue ${tail[1].toFixed(3)} / départ ${inner[1].toFixed(3)}`,
      );
    }
  }
  // Liner : aile œil ouvert, direction entre le ras inférieur prolongé et la queue du sourcil.
  for (const step of template.steps.filter(step => rule('yeux.aile-direction').kinds!.includes(kindOf(step)))) {
    for (const name of step.zones.filter(name => name.includes('aile'))) {
      const zone = recipes.zones[name]!;
      record('yeux.aile-oeil-ouvert', style, zone.pose === 'open', `${name} : pose ${zone.pose ?? 'open'}`);
      const low = angle(lowerLash, eyeOuter),
        high = angle(eyeOuter, browTail),
        tol = rule('yeux.aile-direction').toleranceDeg as number;
      // Le trait principal part du coin externe ; les autres chemins remplissent l'aile ou la raccordent au ras supérieur.
      for (const path of zone.paths.filter(
        path => Math.hypot(path[0]![0] - eyeOuter[0], path[0]![1] - eyeOuter[1]) <= 0.006,
      )) {
        const [start, end] = [path[0]!, path.at(-1)!],
          [a, b] = start[0] > end[0] ? [start, end] : [end, start],
          wing = angle(a, b);
        record(
          'yeux.aile-direction',
          style,
          wing >= Math.min(low, high) - tol && wing <= Math.max(low, high) + tol,
          `${name} : ${wing.toFixed(0)}° (ras inférieur ${low.toFixed(0)}°, queue du sourcil ${high.toFixed(0)}°)`,
        );
      }
    }
  }
  // Mascara après fards et liner.
  for (const i of index(template, rule('yeux.mascara-dernier').kinds!)) {
    const after = template.steps
      .slice(i + 1)
      .filter(step => ['Fard à paupières', 'Eyeliner crème', 'Crayon khôl'].includes(kindOf(step)));
    record(
      'yeux.mascara-dernier',
      style,
      after.length === 0,
      after.length ? `après : ${after.map(step => step.product).join(', ')}` : 'après les yeux',
    );
  }
  // mascara-v2 : zigzag déclaré au ras des racines (tracé à l'écran par le pilote), puis tiré vers les pointes.
  for (const step of template.steps.filter(step => rule('yeux.mascara-zigzag').kinds!.includes(kindOf(step)))) {
    for (const name of step.zones) {
      const zone = recipes.zones[name]! as Zone & { zigzag?: { turns?: number; amplitudePx?: number; reach?: number } },
        zigzag = zone.zigzag;
      const declared =
        !!zigzag &&
        (zigzag.turns ?? 0) >= 3 &&
        (zigzag.amplitudePx ?? 0) > 0 &&
        (zigzag.reach ?? 0) > 0 &&
        zigzag.reach! <= 0.5;
      for (const path of zone.paths) {
        const along = (p: UV) => Math.hypot(p[0] - path[0]![0], p[1] - path[0]![1]);
        const pulled = path.length > 1 && path.slice(0, -1).every(point => along(point) < along(path.at(-1)!));
        record(
          'yeux.mascara-zigzag',
          style,
          declared && pulled,
          `${name} : zigzag ${declared ? `${zigzag!.turns} allers-retours sur ${Math.round(zigzag!.reach! * 100)} %` : 'absent'}, tiré ${pulled ? 'vers les pointes' : 'absent'}`,
        );
      }
    }
  }
  // Contour des joues.
  for (const step of template.steps.filter(step => rule('teint.contour-joue').kinds!.includes(kindOf(step)))) {
    const right = stepSamples(step).filter(([u]) => u < 0.5);
    const bad = right.filter(([u, v]) => v < commissureR[1] || v > lm(116)[1] || u > pupilU);
    record(
      'teint.contour-joue',
      style,
      bad.length === 0,
      `${step.zones.join(',')} : ${bad.length} points hors zone (u max ${Math.max(...right.map(([u]) => u)).toFixed(3)}, pupille ${pupilU.toFixed(3)})`,
    );
  }
  // Blush au-dessus de l'aile du nez, sur les joues.
  for (const step of template.steps.filter(step => rule('teint.blush-haut').kinds!.includes(kindOf(step)))) {
    const cheek = stepSamples(step).filter(([u, v]) => (classify({ u, v }) ?? '').endsWith('Cheek'));
    const low = cheek.filter(([, v]) => v < alar[1]);
    record(
      'teint.blush-haut',
      style,
      low.length === 0,
      `${step.zones.join(',')} : ${low.length} / ${cheek.length} points de joue sous l'aile du nez`,
    );
  }
  // Bronzer hors du centre du front.
  for (const step of template.steps.filter(step =>
    rule('teint.bronzer-pas-centre-front').kinds!.includes(kindOf(step)),
  )) {
    const center = stepSamples(step).filter(([u, v]) => Math.abs(u - 0.5) < 0.08 && v > 0.75);
    record(
      'teint.bronzer-pas-centre-front',
      style,
      center.length === 0,
      `${step.zones.join(',')} : ${center.length} points au centre du front`,
    );
  }
  // Ordre du teint.
  {
    const foundation = index(template, ['Fond de teint']),
      sculpt = index(template, [
        'Blush crème',
        'Blush poudre',
        'Bronzer crème',
        'Bronzer poudre',
        'Contouring crème',
        'Highlighter',
      ]);
    if (foundation.length && sculpt.length)
      record(
        'teint.fond-avant',
        style,
        Math.min(...foundation) < Math.min(...sculpt),
        `fond de teint ${Math.min(...foundation)}, premier produit de sculpture ${Math.min(...sculpt)}`,
      );
    const highlight = index(template, ['Highlighter']),
      shaping = index(template, ['Blush crème', 'Blush poudre', 'Bronzer crème', 'Bronzer poudre', 'Contouring crème']);
    if (highlight.length && shaping.length)
      record(
        'teint.enlumineur-apres-sculpture',
        style,
        Math.min(...highlight) > Math.max(...shaping),
        `enlumineur ${Math.min(...highlight)}, dernier produit de sculpture ${Math.max(...shaping)}`,
      );
  }
  // Latte : ni blush ni rose.
  if (rule('latte.sans-blush').styles!.includes(style)) {
    const bad = template.steps.filter(step => /Blush/.test(kindOf(step)) || /rose|prune|baie|mauve/.test(step.product));
    record(
      'latte.sans-blush',
      style,
      bad.length === 0,
      bad.length ? bad.map(step => step.product).join(', ') : 'aucun blush ni rose',
    );
  }
}
// Symétrie des chemins de lèvres non miroirs.
for (const [name, zone] of Object.entries(recipes.zones)) {
  if (zone.mirror || !(zone.regions ?? []).some(region => region.endsWith('Lip'))) continue;
  const segments = zone.paths.flatMap(path => path.slice(1).map((point, i) => [path[i]!, point] as [UV, UV]));
  const worst = Math.max(
    ...zone.paths.flat().map(([u, v]) => Math.min(...segments.map(segment => segmentDistance([1 - u, v], segment)))),
  );
  record(
    'levres.symetrie',
    name,
    worst <= (rule('levres.symetrie').tolerance as number),
    `${name} : écart ${worst.toFixed(4)}`,
  );
}

describe('teintes par carnation', () => {
  const table = (
    recipes as unknown as {
      carnations: { faces: Record<string, string>; substitutes: Record<string, Record<string, string>> };
    }
  ).carnations;
  it('classe chacun des neuf visages', async () => {
    const { METAHUMAN_FACES } = await import('../apps/web-studio/src/metahuman-faces');
    expect(METAHUMAN_FACES.map(face => face.id).filter(id => !table.faces[id])).toEqual([]);
  });
  it('remplace par un produit du catalogue autorisé sur les mêmes régions', () => {
    const bad = Object.values(table.substitutes)
      .flatMap(map => Object.entries(map))
      .filter(([from, to]) => {
        const a = entry.get(from),
          b = entry.get(to) as (typeof a & { product: { allowedRegions?: string[] } }) | undefined;
        return (
          !a ||
          !b ||
          String((a.product as { allowedRegions?: string[] }).allowedRegions) !== String(b.product.allowedRegions)
        );
      });
    expect(bad).toEqual([]);
  });
});

describe('règles de métier des recettes', () => {
  it('écrit le rapport', () => {
    if (process.env.MAKEUP_RULES_REPORT)
      writeFileSync(
        process.env.MAKEUP_RULES_REPORT,
        JSON.stringify({ date: new Date().toISOString(), findings }, null, 1) + '\n',
      );
    expect(findings.length).toBeGreaterThan(20);
  });
  it('respecte les règles obligatoires', () => {
    const failures = findings
      .filter(item => !item.ok && item.severity === 'obligatoire')
      .map(item => `${item.style} · ${item.rule} · ${item.detail}`);
    expect(failures).toEqual([]);
  });
});
