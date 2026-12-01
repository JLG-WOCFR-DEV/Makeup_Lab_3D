import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('évalue le dépôt localisé et signale les témoins diffus, faibles ou incomparables', () => {
  const dir = mkdtempSync(join(tmpdir(), 'enlumineur-'));
  const site = (l: number, key: string) => ({ lab: [l, 0, 0], sites: 1, visibleSites: [key] });
  const sample = (relief: number, creux: number, key = 'pommette') => ({
    relief: site(relief, key),
    creux: site(creux, 'creux'),
  });
  const before = sample(45, 42);
  const cases = [sample(47, 42), sample(47, 44), sample(45.2, 42), sample(47, 42, 'autre'), null];
  const templates = cases.map((after, i) => ({
    id: String(i),
    steps: [{ product: 'highlighter-dore', tool: 'deposit', zones: 'haut_pommette', highlighter: { before, after } }],
  }));
  try {
    const input = join(dir, 'rapport.json'),
      output = join(dir, 'regles.json');
    writeFileSync(input, JSON.stringify({ face: 'neutre', templates }));
    execFileSync(process.execPath, ['scripts/makeup-color-rules.mjs', input, '--json', output]);
    const { results } = JSON.parse(readFileSync(output, 'utf8'));
    expect(results.map((r: { ok: boolean }) => r.ok)).toEqual([true, false, false, false, false]);
    expect(results[3].detail).toContain('non comparable');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
