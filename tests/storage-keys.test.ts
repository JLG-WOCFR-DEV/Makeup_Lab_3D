import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STORAGE_KEYS } from '../apps/web-studio/src/storage-keys';

const root = 'apps/web-studio/src';
// Littéraux de clé : `makeup-lab.` ou `makeup-lab-`, hors noms de fichiers téléchargés.
const literal = /['"`](makeup-lab[.-][A-Za-z0-9._-]+)['"`]/g;
const files = readdirSync(root).filter(name => /\.(ts|tsx)$/.test(name) && name !== 'storage-keys.ts');

describe('registre des clés de stockage local', () => {
  const found = new Map<string, Set<string>>();
  for (const name of files)
    for (const match of readFileSync(join(root, name), 'utf8').matchAll(literal)) {
      const key = match[1]!;
      if (/\.(png|json|makeup|webm)$/.test(key)) continue;
      if (!found.has(key)) found.set(key, new Set());
      found.get(key)!.add(name);
    }
  it('chaque clé des sources est inscrite, avec son module', () => {
    for (const [key, owners] of found) {
      expect(STORAGE_KEYS, key).toHaveProperty([key]);
      expect([...owners], key).toContain(STORAGE_KEYS[key as keyof typeof STORAGE_KEYS].owner);
    }
  });
  it('chaque clé inscrite est encore utilisée', () => {
    for (const key of Object.keys(STORAGE_KEYS)) expect(found.has(key), key).toBe(true);
  });
});
