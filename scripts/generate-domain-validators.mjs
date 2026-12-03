import { readFile, readdir, writeFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';
import { _Code } from 'ajv/dist/compile/codegen/code.js';

const schemas = new URL('../packages/domain/schemas/', import.meta.url);
const files = (await readdir(schemas)).filter(name => /^makeup-look\.v0\.\d+\.schema\.json$/.test(name)).sort();
const legacy = new URL('../02_DOSSIER_TECHNIQUE/contracts/makeup-look.schema.json', import.meta.url);
const formatDate = value => /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value));
const ajv = new Ajv2020({
  allErrors: true,
  inlineRefs: false,
  code: { source: true, esm: true, lines: true, formats: new _Code(`({ "date-time": ${formatDate.toString()} })`) },
});
ajv.addFormat('date-time', formatDate);

const shared = new Map();
// Les formats historiques partagent une grande partie de leurs contraintes. Le compilateur voit
// une seule définition par contenu et par ensemble de dépendances, même si son nom a été réutilisé.
function share(schema) {
  const key = JSON.stringify(schema);
  if (!shared.has(key)) {
    const id = 'https://makeuplab.local/validators/' + shared.size;
    shared.set(key, id);
    ajv.addSchema(schema, id);
  }
  return { $ref: shared.get(key) };
}
// Les sous-schémas volumineux (objets imbriqués d’un produit, d’un geste…) deviennent eux aussi des définitions
// partagées par contenu : un nouveau format qui ne change qu’une propriété d’un geste ne recopie plus tout le geste
// (lot 30). Ajv les valide à l’identique ; seuls les chemins de schéma internes changent, pas `instancePath`.
const SCHEMA_MAPS = ['properties', 'patternProperties', 'dependentSchemas'];
const SCHEMA_LISTS = ['allOf', 'anyOf', 'oneOf', 'prefixItems'];
const SCHEMA_VALUES = ['items', 'additionalProperties', 'not', 'if', 'then', 'else', 'contains', 'propertyNames'];
function hoist(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema;
  const out = { ...schema };
  const sub = value => {
    const inner = hoist(value);
    return inner &&
      typeof inner === 'object' &&
      !Array.isArray(inner) &&
      !inner.$ref &&
      JSON.stringify(inner).length > 40
      ? share(inner)
      : inner;
  };
  for (const key of SCHEMA_MAPS)
    if (out[key]) out[key] = Object.fromEntries(Object.entries(out[key]).map(([name, value]) => [name, sub(value)]));
  for (const key of SCHEMA_LISTS) if (Array.isArray(out[key])) out[key] = out[key].map(sub);
  for (const key of SCHEMA_VALUES) if (out[key] && typeof out[key] === 'object') out[key] = sub(out[key]);
  return out;
}
async function add(url) {
  const { $defs: definitions, ...root } = JSON.parse(await readFile(url, 'utf8'));
  const resolved = new Map();
  const resolving = new Set();
  function rewrite(value) {
    if (Array.isArray(value)) return value.map(rewrite);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => {
        if (key !== '$ref') return [key, rewrite(entry)];
        const name = /^#\/\$defs\/([\w-]+)$/.exec(entry)?.[1];
        if (!name || !Object.hasOwn(definitions ?? {}, name) || resolving.has(name))
          throw new Error('Référence non prise en charge : ' + entry);
        if (!resolved.has(name)) {
          resolving.add(name);
          resolved.set(name, share(hoist(rewrite(definitions[name]))).$ref);
          resolving.delete(name);
        }
        return [key, resolved.get(name)];
      }),
    );
  }
  const normalized = rewrite(root);
  for (const [name, property] of Object.entries(normalized.properties)) {
    if (Object.hasOwn(property, '$ref') || name === 'schemaVersion') continue;
    normalized.properties[name] = share(hoist(property));
  }
  ajv.addSchema(normalized);
  return normalized.$id;
}

const entries = { look1: await add(legacy) };
for (const name of files) entries['look' + name.split('.')[2]] = await add(new URL(name, schemas));
const metadata = {
  catalog: await add(new URL('makeup-catalog.v2.schema.json', schemas)),
  routine: await add(new URL('makeup-routine.v1.schema.json', schemas)),
};
const dispatch = Object.keys(entries)
  .map(name => `  '0.${name.slice(4)}.0': ${name},\n`)
  .join('');
await emit('look', entries, '\nreturn { lookValidators: Object.freeze({\n' + dispatch + '}) };\n');
await emit('catalog', metadata);
// makeup-catalog-fx-v1 (lot 30) : catalogue créatif de l’Atelier FX, dans son propre fichier pour rester hors du
// chunk de démarrage (le catalogue principal est validé à l’ouverture du studio).
await emit('creative', { creative: await add(new URL('makeup-catalog-fx.v1.schema.json', schemas)) });

async function emit(group, from, exports = '') {
  const target = new URL(`../packages/domain/src/${group}-validators.generated.mjs`, import.meta.url);
  const imports = new Map();
  const code = standaloneCode(ajv, from).replace(/require\("(ajv\/dist\/runtime\/[^"]+)"\)\.default/g, (_, name) => {
    if (!imports.has(name)) imports.set(name, 'runtime' + imports.size);
    return imports.get(name) + '.default ?? ' + imports.get(name);
  });
  if (/\brequire\(/.test(code)) throw new Error('Dépendance CommonJS inattendue dans les validateurs.');
  const header = '// Généré par scripts/generate-domain-validators.mjs. Modifier les schémas sources.\n';
  const dependencies = Array.from(imports, ([file, name]) => `import ${name} from '${file}.js';\n`).join('');
  // La table et l’état interne des fonctions générées sont privés. Vite peut laisser le
  // groupe look dans un chunk asynchrone quand le point d’entrée ne l’utilise pas.
  const body = exports
    ? 'export const { lookValidators } = /* @__PURE__ */ (() => {\n' +
      code.replaceAll('export const look', 'const look') +
      exports +
      '})();\n'
    : code;
  const output = header + dependencies + body;
  if (process.argv.includes('--check')) {
    if ((await readFile(target, 'utf8')) !== output) throw new Error('Relancer npm run generate:validators.');
  } else await writeFile(target, output);
}
