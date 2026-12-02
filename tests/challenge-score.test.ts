import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ATLAS, type MakeupLook } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { parseCanonicalOBJ, REGION_IDS } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import {
  CHALLENGE_SCORE,
  challengeAdvice,
  challengeGrid,
  deltaE2000,
  heatmapCounts,
  linearToLab,
  scoreChallenge,
  type ChallengeComposite,
} from '../packages/paint-engine/src/challenge-score';
import { heatmapPixels } from '../apps/web-studio/src/challenge-heatmap';
import {
  CHALLENGE_RECORD_LIMIT,
  addChallengeAttempt,
  normalizeChallengeRecords,
  readChallengeRecords,
  rememberChallengeRecords,
} from '../apps/web-studio/src/challenge-records';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { lookPrefix } from '../apps/web-studio/src/style-replay';
import { STORAGE_KEYS } from '../apps/web-studio/src/storage-keys';

// Visage synthétique symétrique (u ↔ 1 − u) : teint central, deux joues, deux paupières, une bouche.
const N = 256;
const code = (region: string) => REGION_IDS.indexOf(region as never) + 1;
function syntheticMask() {
  const mask = new Uint8Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const mirror = x >= N / 2,
        u = mirror ? N - 1 - x : x;
      let region = '';
      if (y > 20 && y < 236 && u > 20) region = 'faceSkin';
      if (y > 90 && y < 150 && u > 30 && u < 90) region = mirror ? 'leftCheek' : 'rightCheek';
      if (y > 50 && y < 80 && u > 50 && u < 110) region = mirror ? 'leftEyelid' : 'rightEyelid';
      if (y > 180 && y < 200 && u > 90) region = 'upperLip';
      if (y >= 200 && y < 215 && u > 95) region = 'lowerLip';
      mask[y * N + x] = region ? code(region) : 0;
    }
  return mask;
}
const MASK = syntheticMask();
type Paint = (x: number, y: number, region: number) => { alpha: number; tint: readonly number[] } | null;
/** Composition en calque : film R ≈ teinte·α, transmittance (1 − α)², couverture α. */
function composite(paint: Paint): ChallengeComposite {
  const color = new Uint8Array(N * N * 4),
    transmit = new Uint8Array(N * N * 4).fill(255),
    surface = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        layer = MASK[i] ? paint(x, y, MASK[i]!) : null;
      if (!layer || layer.alpha <= 0) continue;
      for (let c = 0; c < 3; c++) {
        color[i * 4 + c] = Math.round(layer.tint[c]! * layer.alpha * 255);
        transmit[i * 4 + c] = Math.round((1 - layer.alpha) ** 2 * 255);
      }
      color[i * 4 + 3] = Math.round(layer.alpha * 255);
    }
  return { size: N, mask: MASK, color, transmit, surface };
}
const ROSE = [0.62, 0.22, 0.25] as const,
  RED = [0.45, 0.03, 0.05] as const,
  PLUM = [0.25, 0.08, 0.12] as const;
const cheekCentre = (x: number) => (x < N / 2 ? 60 : N - 1 - 60);
/** Blush fondu (gaussienne) sur les deux joues, rouge net sur les lèvres, fard prune sur les paupières. */
const reference: Paint = (x, y, region) => {
  if (region === code('rightCheek') || region === code('leftCheek')) {
    const d = Math.hypot(x - cheekCentre(x), y - 120);
    return { alpha: 0.7 * Math.exp(-((d / 16) ** 2)), tint: ROSE };
  }
  if (region === code('upperLip') || region === code('lowerLip')) return { alpha: 0.9, tint: RED };
  if (region === code('rightEyelid') || region === code('leftEyelid')) return { alpha: 0.5, tint: PLUM };
  return null;
};
const grid = (paint: Paint) => challengeGrid(composite(paint));
const TARGET = grid(reference);

describe('challenge-score-v1 : CIEDE2000', () => {
  it('reproduit les paires de référence de Sharma, Wu et Dalal', () => {
    const pairs: [number[], number[], number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
      [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
      [[50, 2.5, 0], [50, 0, -2.5], 4.3065],
      [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
      [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
    ];
    for (const [a, b, expected] of pairs)
      expect(deltaE2000(a as [number, number, number], b as [number, number, number])).toBeCloseTo(expected, 3);
    expect(linearToLab(1, 1, 1)[0]).toBeCloseTo(100, 3);
  });
});

describe('challenge-score-v1 : axes', () => {
  it('un look identique obtient 100 et une carte entièrement verte', () => {
    const score = scoreChallenge(grid(reference), TARGET);
    expect(score.total).toBeGreaterThanOrEqual(98);
    expect(score.total).toBe(100);
    const counts = heatmapCounts(score.heatmap);
    expect(counts.light + counts.heavy).toBe(0);
    expect(counts.good).toBeGreaterThan(0);
  });
  it('un visage nu obtient au plus 15, sans aucune case verte', () => {
    const score = scoreChallenge(
      grid(() => null),
      TARGET,
    );
    expect(score.total).toBeLessThanOrEqual(15);
    expect(score.total).toBe(0);
    expect(heatmapCounts(score.heatmap).good).toBe(0);
    expect(challengeAdvice(score).color).toMatch(/pas encore de maquillage/);
  });
  it('la symétrie sanctionne une seule joue et nomme le côté oublié', () => {
    const oneCheek: Paint = (x, y, region) => (region === code('leftCheek') ? null : reference(x, y, region));
    const score = scoreChallenge(grid(oneCheek), TARGET);
    const cheeks = score.axes.symmetry.groups.find(entry => entry.group === 'joues')!;
    expect(cheeks.ratio).toBeLessThan(0.05);
    expect(cheeks.weakerSide).toBe('gauche');
    expect(score.axes.symmetry.ratio).toBeLessThan(0.75);
    expect(challengeAdvice(score).symmetry).toMatch(/joue gauche/);
    expect(score.total).toBeLessThan(scoreChallenge(grid(reference), TARGET).total);
  });
  it('le fondu repère un blush posé en disque net là où la cible est estompée', () => {
    // Même teinte et masse comparable, bord dur.
    const hard: Paint = (x, y, region) => {
      if (region !== code('rightCheek') && region !== code('leftCheek')) return reference(x, y, region);
      return Math.hypot(x - cheekCentre(x), y - 120) < 13 ? { alpha: 0.7, tint: ROSE } : null;
    };
    const score = scoreChallenge(grid(hard), TARGET);
    const cheeks = score.axes.blend.groups.find(entry => entry.group === 'joues')!;
    expect(cheeks.hardness).toBeGreaterThan(1.3);
    expect(cheeks.ratio).toBeLessThan(0.85);
    expect(score.axes.symmetry.ratio).toBe(1);
    expect(challengeAdvice(score).blend).toMatch(/estompez/);
    expect(heatmapCounts(score.heatmap).heavy).toBeGreaterThan(0);
  });
  it('les couleurs suivent ΔE2000 et indiquent le sens de l’écart', () => {
    const darker: Paint = (x, y, region) =>
      region === code('upperLip') || region === code('lowerLip')
        ? { alpha: 0.9, tint: [0.12, 0.01, 0.02] }
        : reference(x, y, region);
    const score = scoreChallenge(grid(darker), TARGET);
    const lips = score.axes.color.groups.find(entry => entry.group === 'levres')!;
    expect(lips.deltaE).toBeGreaterThan(5);
    expect(lips.lightness).toBeLessThan(0);
    expect(score.axes.color.ratio).toBeLessThan(1);
    expect(score.axes.placement.ratio).toBeCloseTo(1, 5);
    expect(challengeAdvice(score).color).toMatch(/lèvres.*trop foncée/i);
  });
  it('un débordement baisse le placement et colore la carte en rouge', () => {
    const smudge: Paint = (x, y, region) =>
      region === code('faceSkin') && y > 160 && y < 175 ? { alpha: 0.6, tint: RED } : reference(x, y, region);
    const score = scoreChallenge(grid(smudge), TARGET);
    expect(score.axes.placement.groups.find(entry => entry.group === 'teint')?.ratio).toBe(0);
    expect(challengeAdvice(score).placement).toMatch(/déborde/);
    expect(heatmapCounts(score.heatmap).heavy).toBeGreaterThan(0);
  });
  it('le score est déterministe et la carte suit la convention de lignes du masque', () => {
    const a = scoreChallenge(grid(reference), TARGET),
      b = scoreChallenge(grid(reference), TARGET);
    expect(a.total).toBe(b.total);
    expect(Buffer.from(a.heatmap.values.buffer).equals(Buffer.from(b.heatmap.values.buffer))).toBe(true);
    expect(a.heatmap.size).toBe(CHALLENGE_SCORE.grid);
    const pixels = heatmapPixels(a.heatmap),
      size = a.heatmap.size;
    // Ligne 0 de la grille (haut, v = 1) écrite en dernière ligne de la texture (flipY = false).
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const active = a.heatmap.active[y * size + x]!,
          alpha = pixels[((size - 1 - y) * size + x) * 4 + 3]!;
        expect(alpha > 0).toBe(active === 1);
      }
  });
  it('un visage nu obtient 0 même face à une cible très légère sous le seuil nominal', () => {
    // Deux cellules de joue à 59 % de couverture : masse ≈ 1,18 < present (2).
    const lightTarget: Paint = (x, y, region) =>
      region === code('rightCheek') && y >= 118 && y < 120 && x >= 58 && x < 62 ? { alpha: 0.59, tint: ROSE } : null;
    const goal = grid(lightTarget);
    const bare = scoreChallenge(
      grid(() => null),
      goal,
    );
    expect(bare.total).toBe(0);
    expect(heatmapCounts(bare.heatmap).good).toBe(0);
    expect(scoreChallenge(grid(lightTarget), goal).total).toBe(100);
  });
  it('le placement et la carte ne confondent jamais deux régions distinctes entre masques différents', () => {
    const patch = (regionId: string) => {
      const mask = new Uint8Array(N * N);
      const color = new Uint8Array(N * N * 4),
        transmit = new Uint8Array(N * N * 4).fill(255),
        surface = new Uint8Array(N * N * 4);
      const r = code(regionId);
      for (let y = 100; y < 120; y++)
        for (let x = 50; x < 70; x++) {
          const i = y * N + x;
          mask[i] = r;
          for (let c = 0; c < 3; c++) {
            color[i * 4 + c] = Math.round(ROSE[c]! * 0.8 * 255);
            transmit[i * 4 + c] = Math.round(0.2 ** 2 * 255);
          }
          color[i * 4 + 3] = Math.round(0.8 * 255);
        }
      return challengeGrid({ size: N, mask, color, transmit, surface });
    };
    const score = scoreChallenge(patch('rightCheek'), patch('upperLip'));
    expect(score.axes.placement.ratio).toBe(0);
    expect(heatmapCounts(score.heatmap).good).toBe(0);
  });
  it('le fondu détecte les bandes alternées d’une cellule de large', () => {
    // Grille 128² : 2 texels de N=256 par cellule, donc alternance tous les 2 texels = 1 cellule sur 2.
    const stripes: Paint = (x, y, region) => {
      if (region !== code('rightCheek') && region !== code('leftCheek')) return reference(x, y, region);
      if (Math.hypot(x - cheekCentre(x), y - 120) >= 16) return null;
      return Math.floor(x / 2) % 2 === 0 ? { alpha: 0.7, tint: ROSE } : null;
    };
    const score = scoreChallenge(grid(stripes), TARGET);
    const cheeks = score.axes.blend.groups.find(entry => entry.group === 'joues')!;
    expect(cheeks.hardness).toBeGreaterThan(2);
    expect(cheeks.ratio).toBeLessThan(0.6);
  });
  it('une asymétrie de placement à charge égale donne un conseil d’alignement sans accuser un côté', () => {
    const shifted: Paint = (x, y, region) => {
      if (region === code('rightCheek')) {
        const d = Math.hypot(x - cheekCentre(x), y - 108);
        return { alpha: 0.7 * Math.exp(-((d / 12) ** 2)), tint: ROSE };
      }
      if (region === code('leftCheek')) {
        const d = Math.hypot(x - cheekCentre(x), y - 134);
        return { alpha: 0.7 * Math.exp(-((d / 12) ** 2)), tint: ROSE };
      }
      return reference(x, y, region);
    };
    const score = scoreChallenge(grid(shifted), TARGET);
    const cheeks = score.axes.symmetry.groups.find(entry => entry.group === 'joues')!;
    expect(cheeks.ratio).toBeLessThan(0.4);
    expect(cheeks.weakerSide).toBeUndefined();
    expect(challengeAdvice(score).symmetry).toMatch(/placement décalé/i);
  });
});

describe('challenge-score-v1 : exemple rejouable', () => {
  const regions = new RegionMasks(
    parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8')),
  );
  const sample = (look: MakeupLook) => {
    const mask = regions.mask(look),
      atlas = new PaintAtlas(ATLAS.width, mask, regions.gridsFor(look));
    atlas.replay(look);
    const { color, transmit, surface } = atlas.compose(look, undefined, undefined, true, 'pigment-km-v1');
    return challengeGrid({ size: ATLAS.width, mask, color, transmit, surface });
  };
  it('Clean girl : identique 100, visage nu 0, moitié des gestes entre les deux', () => {
    const look = parseLook(readFileSync('apps/web-studio/src/assets/style-examples/clean-girl.look.json', 'utf8'));
    const target = sample(look);
    expect(scoreChallenge(sample(look), target).total).toBe(100);
    expect(scoreChallenge(sample(lookPrefix(look, 0)), target).total).toBeLessThanOrEqual(15);
    const half = scoreChallenge(sample(lookPrefix(look, Math.floor(look.strokes.length / 2))), target).total;
    expect(half).toBeGreaterThan(30);
    expect(half).toBeLessThan(90);
  }, 120_000);
});

describe('records locaux du défi', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('la clé est inscrite au registre, hors look et projet', () => {
    expect(STORAGE_KEYS['makeup-lab.challenges.v1']).toEqual({ owner: 'challenge-records.ts', kind: 'preference' });
  });
  it('garde le meilleur score, le temps du record et le nombre d’essais', () => {
    let records = {};
    const first = addChallengeAttempt(records, 'style:latte:moyenne', 'Latte', 62.5, null, '2026-12-02T10:00:00Z');
    expect(first.first).toBe(true);
    expect(first.record).toBe(false);
    records = first.records;
    const worse = addChallengeAttempt(records, 'style:latte:moyenne', 'Latte', 40, 30_000, '2026-12-02T10:05:00Z');
    expect(worse.record).toBe(false);
    expect(worse.records['style:latte:moyenne']).toMatchObject({ best: 62.5, last: 40, attempts: 2 });
    expect(worse.records['style:latte:moyenne']!.bestTimeMs).toBeUndefined();
    const better = addChallengeAttempt(worse.records, 'style:latte:moyenne', 'Latte', 81, 90_000, '2026-12-02T10:09Z');
    expect(better.record).toBe(true);
    expect(better.records['style:latte:moyenne']).toMatchObject({ best: 81, bestTimeMs: 90_000, attempts: 3 });
    const faster = addChallengeAttempt(better.records, 'style:latte:moyenne', 'Latte', 81, 60_000, '2026-12-02T10:12Z');
    expect(faster.record).toBe(true);
    expect(faster.records['style:latte:moyenne']!.bestTimeMs).toBe(60_000);
  });
  it('borne le nombre de cibles et ignore les entrées invalides', () => {
    let records = {};
    for (let i = 0; i < CHALLENGE_RECORD_LIMIT + 5; i++)
      records = addChallengeAttempt(
        records,
        `file:${i}`,
        `F${i}`,
        50,
        null,
        new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      ).records;
    expect(Object.keys(records)).toHaveLength(CHALLENGE_RECORD_LIMIT);
    expect(records).not.toHaveProperty('file:0');
    expect(
      normalizeChallengeRecords({
        ok: { label: 'A', best: 70, last: 60, attempts: 2, at: '2026-12-02' },
        bad: { label: 'B', best: 170, last: 60, attempts: 2, at: '2026-12-02' },
        worse: 'x',
      }),
    ).toEqual({ ok: { label: 'A', best: 70, last: 60, attempts: 2, at: '2026-12-02' } });
    expect(normalizeChallengeRecords([1, 2])).toEqual({});
  });
  it('lit et écrit `makeup-lab.challenges.v1`, et tolère un stockage absent', () => {
    expect(readChallengeRecords()).toEqual({});
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
    const { records } = addChallengeAttempt({}, 'style:smoky:claire', 'Smoky', 74.2, 120_000, '2026-12-02T11:00Z');
    rememberChallengeRecords(records);
    expect([...store.keys()]).toEqual(['makeup-lab.challenges.v1']);
    expect(readChallengeRecords()).toEqual(records);
    store.set('makeup-lab.challenges.v1', '{pas du json');
    expect(readChallengeRecords()).toEqual({});
  });
});
