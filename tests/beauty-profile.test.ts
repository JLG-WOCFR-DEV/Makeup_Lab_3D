import { describe, expect, it } from 'vitest';
import {
  adviceFor,
  bandOutline,
  BEAUTY_ADVICE,
  BEAUTY_PROFILE,
  BEAUTY_QUESTIONS,
  canPractise,
  normalizeBeautyProfile,
  practiceFace,
} from '../apps/web-studio/src/beauty-profile';
import { neutralFaceProfile, parseFaceProfile } from '../packages/domain/src/face-profile';

describe('beauty-profile-v1', () => {
  it('ne garde que les réponses connues', () => {
    const answers = { face: 'round', lid: 'inconnue', autre: 'x', lips: 3 };
    expect(normalizeBeautyProfile({ model: BEAUTY_PROFILE, answers })).toEqual({ face: 'round' });
    for (const broken of [null, 4, {}, { model: 'autre', answers }, { model: BEAUTY_PROFILE, answers: null }])
      expect(normalizeBeautyProfile(broken)).toEqual({});
  });
  it('chaque conseil répond à une question, a une source et un emplacement du côté droit', () => {
    expect(new Set(BEAUTY_ADVICE.map(({ id }) => id)).size).toBe(BEAUTY_ADVICE.length);
    for (const { id, question, choice, source, bands, blend, fold, step, where, how, why } of BEAUTY_ADVICE) {
      const entry = BEAUTY_QUESTIONS.find(item => item.id === question)!;
      expect(entry.choices.map(item => item.id) as string[], id).toContain(choice);
      expect(source.url, id).toMatch(/^https:\/\//);
      for (const text of [where, how, why]) expect(text, id).toMatch(/^[A-ZÀÉÊ].*\.$/);
      expect(bands.length, id).toBeGreaterThan(0);
      // Près de l'œil, la ligne de l'atlas est fausse de 7 à 10 mm : tout part du repli mesuré.
      expect(!!fold, id).toBe(step === 'eyes');
      for (const { path, radius } of bands) {
        expect(path.length, id).toBeGreaterThan(1);
        if (fold) {
          // Rien ne descend dans le repli : ce serait caché œil ouvert.
          for (const [share, rise, out = 0] of path)
            expect(share >= 0.1 && share <= 1 && rise >= radius && rise + radius <= 10 && out <= 8, id).toBe(true);
          continue;
        }
        // La bande ne franchit pas le milieu du visage : son reflet ne la recouvre pas.
        for (const [u, v] of path) expect(u + radius < 0.51 && u - radius > 0.1 && v > 0.09 && v < 0.9, id).toBe(true);
      }
      if (blend) expect(blend, id).toHaveLength(2);
    }
  });
  it('chaque forme de visage a son contour et son blush ; les traits équilibrés n’ont rien à corriger', () => {
    for (const { id } of BEAUTY_QUESTIONS[0].choices)
      expect(
        adviceFor({ face: id }, 'sculpt').map(({ title }) => title),
        id,
      ).toEqual(['Contour', 'Blush']);
    expect(adviceFor({ lid: 'open', spacing: 'even', eye: 'almond', lips: 'even' })).toEqual([]);
    expect(adviceFor({ face: 'round', lips: 'thin' }, 'lips').map(({ id }) => id)).toEqual(['lips-thin']);
  });
  it('le contour d’une bande reste à son rayon, et se reflète exactement', () => {
    for (const { id, bands } of BEAUTY_ADVICE.filter(({ fold }) => !fold))
      for (const band of bands) {
        const right = bandOutline(band, false),
          left = bandOutline(band, true),
          near = right.map(({ u, v }) =>
            Math.min(
              ...band.path.slice(1).map(([bu, bv], i) => {
                const [au, av] = band.path[i]!,
                  [du, dv] = [bu - au, bv - av],
                  t = Math.min(1, Math.max(0, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv)));
                return Math.hypot(u - au - t * du, v - av - t * dv);
              }),
            ),
          );
        expect(Math.max(...near), id).toBeLessThanOrEqual(band.radius + 1e-9);
        expect(Math.min(...near), id).toBeGreaterThan(band.radius * 0.6);
        left.forEach(({ u, v }, i) => {
          expect(u + right[i]!.u).toBeCloseTo(1, 12);
          expect(v).toBe(right[i]!.v);
        });
      }
  });
  it('le visage d’exercice est valide pour toutes les réponses, et ne change rien sans trait imitable', () => {
    const neutral = neutralFaceProfile();
    for (const { id, choices } of BEAUTY_QUESTIONS)
      for (const choice of choices) {
        const answers = { [id]: choice.id },
          face = practiceFace(neutral, answers);
        expect(() => parseFaceProfile(face)).not.toThrow();
        if (!canPractise(answers)) expect(face).toEqual(neutral);
      }
    expect(canPractise({ lid: 'mono', lips: 'down' })).toBe(false);
    expect(practiceFace(neutral, { spacing: 'wide' })).not.toEqual(neutral);
  });
});
