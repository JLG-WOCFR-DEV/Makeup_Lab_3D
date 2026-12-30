import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SOURCES = 'apps/web-studio/src/',
  /** Libellés qui entourent une valeur puis un curseur : ils nomment la valeur (`output`), pas le curseur. */
  nameless = (code: string) =>
    [...code.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/g)]
      .map(([block]) => block)
      .filter(block => {
        const value = block.indexOf('<output'),
          field = block.search(/<(input|select)\b/);
        if (value < 0 || field < value || /^<label\b[^>]*htmlFor/.test(block)) return false;
        return !block.slice(field).includes('aria-label');
      });

describe('nom des curseurs', () => {
  it('repère un curseur que son libellé ne nomme pas', () => {
    expect(nameless('<label><span>Force <output>3</output></span><input type="range" /></label>')).toHaveLength(1);
    expect(nameless('<label><output>3</output><input aria-label="Force" type="range" /></label>')).toHaveLength(0);
    expect(nameless('<label>Force <input type="range" /><output>3</output></label>')).toHaveLength(0);
  });
  it('chaque curseur de l’interface a un nom', () => {
    const wrong = readdirSync(SOURCES)
      .filter(file => file.endsWith('.tsx'))
      .flatMap(file => nameless(readFileSync(SOURCES + file, 'utf8')).map(block => `${file} : ${block.slice(0, 90)}`));
    expect(wrong).toEqual([]);
  });
});
