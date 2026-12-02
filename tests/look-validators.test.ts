import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { expect, it } from 'vitest';
import { lookValidators } from '../packages/domain/src/look-validators.generated.mjs';
import { createLook } from '../packages/domain/src';

const ajv = new Ajv2020({ allErrors: true });
ajv.addFormat('date-time', (value: string) => /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value)));
const example = JSON.parse(readFileSync('apps/web-studio/src/assets/style-examples/soft-glam.look.json', 'utf8'));

it.each(Object.keys(lookValidators))('préserve la validation et les messages publics du schéma %s', version => {
  const file =
    version === '0.1.0'
      ? '02_DOSSIER_TECHNIQUE/contracts/makeup-look.schema.json'
      : `packages/domain/schemas/makeup-look.v${version.slice(0, -2)}.schema.json`;
  const original = ajv.compile(JSON.parse(readFileSync(file, 'utf8')));
  const generated = lookValidators[version]!;
  const empty = { ...createLook(), schemaVersion: version };
  const full = { ...example, schemaVersion: version };
  for (const data of [
    null,
    {},
    empty,
    full,
    { ...full, createdAt: '2026-99-99T99:99', title: '💄'.repeat(141) },
    { ...full, layers: [{ id: 'a/b', opacity: 2 }], strokes: [{ samples: [{ u: -1 }] }] },
    JSON.parse('{"__proto__":{},"constructor":{},"schemaVersion":"0.1.0"}'),
  ]) {
    expect(generated(data)).toBe(original(data));
    expect(ajv.errorsText(generated.errors)).toBe(ajv.errorsText(original.errors));
  }
});
