#!/usr/bin/env node
// Règles de couleur de knowledge/maquillage/regles.json (« rendu »), évaluées sur les mesures CIELAB que
// look-templates-drive.mjs écrit dans report.json : peau nue avant le style, puis après, aux mêmes sites.
// Usage : node scripts/makeup-color-rules.mjs <report.json>... [--json sortie.json]
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { edgeSharpness } from './makeup-edges.mjs';

const args = process.argv.slice(2),
  jsonAt = args.indexOf('--json');
const output = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null;
const T = { transition: 2, lighter: 2, greyChroma: 15, chromaDrop: 5, plateau: 2, minDarkening: 3 };
const PROFILE = ['profil0', 'profil1', 'profil2', 'profil3', 'profil4', 'profil5'];
// Sites où une teinte plus claire que la peau est voulue (point lumineux du coin interne).
const LIGHT_ALLOWED = new Set(['interne']);
const calibrationAt = args.indexOf('--calibration'),
  calibration = calibrationAt >= 0 && args.splice(calibrationAt, 1);
if (calibration) {
  // Étalonnage (knowledge/maquillage/calibration-recettes.json) : écart de clarté et saturation de chaque teinte
  // posée seule, par visage, aux sites de sa zone.
  const SITES = {
    'calib-fond': [['cheeks', 'open', ['pommette', 'creux']]],
    'calib-fard': [['eyes', 'closed', ['profil2', 'profil3', 'profil4']]],
    'calib-contour': [['cheeks', 'open', ['creux']]],
    'calib-bronzer': [['cheeks', 'open', ['creux']]],
  };
  const table = {};
  for (const file of args) {
    const report = JSON.parse(await readFile(file, 'utf8'));
    for (const entry of report.templates) {
      const sites = SITES[Object.keys(SITES).find(prefix => entry.id.startsWith(prefix))];
      if (!sites) continue;
      const pairs = sites
        .flatMap(([detail, pose, groups]) =>
          groups.map(group => [
            entry.details?.before?.[detail]?.[pose]?.[group],
            entry.details?.after?.[detail]?.[pose]?.[group],
          ]),
        )
        .filter(([a, b]) => a?.lab && b?.lab);
      if (!pairs.length) continue;
      const mean = pick => pairs.reduce((sum, pair) => sum + pick(pair), 0) / pairs.length;
      (table[entry.id.replace('calib-', '')] ??= {})[report.face] = {
        dL: +mean(([a, b]) => b.lab[0] - a.lab[0]).toFixed(1),
        C: +mean(([, b]) => b.chroma).toFixed(1),
        Cnu: +mean(([a]) => a.chroma).toFixed(1),
      };
    }
  }
  const faces = [...new Set(Object.values(table).flatMap(Object.keys))];
  console.log(['produit', ...faces.map(face => `${face} ΔL* / C*`)].join(' | '));
  for (const [product, values] of Object.entries(table))
    console.log(
      [
        product,
        ...faces.map(face =>
          values[face]
            ? `${values[face].dL > 0 ? '+' : ''}${values[face].dL} / ${values[face].C} (nu ${values[face].Cnu})`
            : '–',
        ),
      ].join(' | '),
    );
  if (output) await writeFile(output, JSON.stringify(table, null, 1) + '\n');
  process.exit(0);
}
const rules = JSON.parse(await readFile(new URL('../knowledge/maquillage/regles.json', import.meta.url), 'utf8')).rules;
const MIN_CONTOUR = rules.find(rule => rule.id === 'teint.contour-visible').minDarkening;
const LUMINOUS_LID = new Set(rules.find(rule => rule.id === 'yeux.degrade-monotone').luminousLid);
const EDGES = rules.find(rule => rule.id === 'nettete.bords-fondus'),
  BLUSH = rules.find(rule => rule.id === 'joues.blush-perceptible'),
  LIPS = rules.find(rule => rule.id === 'levres.couleur-perceptible');
const HIGHLIGHT = rules.find(rule => rule.id === 'joues.enlumineur-localise');
const FRENCH = { eyes: 'yeux', cheeks: 'joues', lips: 'levres' };
/** Captures du pilote au même cadrage : `<style>…-<détail>-<pose>.png` et sa peau nue `<style>…-etapes/00-nu-<détail>-<pose>.png`. */
function captures(dir, style, detail, pose) {
  const suffix = `-${FRENCH[detail]}-${pose}.png`;
  const after = readdirSync(dir).find(
    name =>
      name.startsWith(style) &&
      name.endsWith(suffix) &&
      !name.slice(style.length, -suffix.length).includes('/') &&
      (name === style + suffix || name.startsWith(style + '-')) &&
      existsSync(join(dir, name.slice(0, -suffix.length) + '-etapes', `00-nu${suffix}`)),
  );
  return after
    ? { after: join(dir, after), before: join(dir, after.slice(0, -suffix.length) + '-etapes', `00-nu${suffix}`) }
    : null;
}
const results = [];
const add = (face, style, rule, ok, detail, severity = 'obligatoire') =>
  results.push({ face, style, rule, severity, ok, detail });
const f1 = value => value.toFixed(1);

for (const file of args) {
  const report = JSON.parse(await readFile(file, 'utf8')),
    face = report.face;
  for (const entry of report.templates) {
    const style = entry.id,
      before = entry.details?.before ?? {},
      after = entry.details?.after ?? {};
    const eyeShadow = (entry.steps ?? []).some(step => step.product.startsWith('fard-'));
    for (const [detail, poses] of Object.entries(after)) {
      if (detail === 'lips' || detail === 'brows') continue;
      for (const [pose, groups] of Object.entries(poses ?? {})) {
        for (const [group, value] of Object.entries(groups ?? {})) {
          const bare = before[detail]?.[pose]?.[group];
          if (!value?.lab || !bare?.lab || LIGHT_ALLOWED.has(group)) continue;
          const lighter = value.lab[0] - bare.lab[0],
            grey = value.chroma < T.greyChroma || value.chroma < bare.chroma - T.chromaDrop;
          add(
            face,
            style,
            'couleur.anti-cendre',
            !(lighter > T.lighter && grey),
            `${detail}/${pose}/${group} : L* ${f1(bare.lab[0])} → ${f1(value.lab[0])}, C* ${f1(bare.chroma)} → ${f1(value.chroma)}`,
          );
        }
      }
    }
    if (eyeShadow && after.eyes) {
      for (const [pose, groups] of Object.entries(after.eyes)) {
        const bare = before.eyes?.[pose];
        if (!groups || !bare) continue;
        const sites = ['profil3', 'profil4'].filter(name => groups[name]?.lab && bare[name]?.lab);
        if (sites.length) {
          const mean = source => sites.reduce((sum, name) => sum + source[name].lab[0], 0) / sites.length;
          add(
            face,
            style,
            'couleur.transition-plus-foncee',
            mean(groups) <= mean(bare) + T.transition,
            `${pose} : transition L* ${f1(mean(bare))} nu → ${f1(mean(groups))}`,
          );
        }
        if (pose !== 'closed') continue;
        const darkening = PROFILE.map(name =>
          groups[name]?.lab && bare[name]?.lab ? bare[name].lab[0] - groups[name].lab[0] : null,
        );
        const known = darkening.filter(value => value !== null);
        if (known.length >= 4 && Math.max(...known) > T.minDarkening) {
          // L'assombrissement décroît vers le sourcil : aucune remontée de plus de 2 L* d'un site au suivant. Une paupière
          // lumineuse (nacre au centre) peut être plus claire à la racine : on part alors du site le plus foncé.
          const peak = darkening.indexOf(Math.max(...known)),
            from = LUMINOUS_LID.has(style) ? peak : 0;
          const jumps = darkening.flatMap((value, i) =>
            i > from && value !== null && darkening[i - 1] !== null && value > darkening[i - 1] + T.plateau
              ? [`${PROFILE[i - 1]}→${PROFILE[i]}`]
              : [],
          );
          add(
            face,
            style,
            'yeux.degrade-monotone',
            jumps.length === 0,
            `assombrissement racine → sourcil : ${darkening.map(value => (value === null ? '–' : f1(value))).join(' / ')}${jumps.length ? ` ; remonte en ${jumps.join(', ')}` : ''}`,
          );
        }
      }
    }
    // makeup-edges-v1 : netteté des transitions et intensité perçue, mesurées sur les captures (pas sur les sites).
    const steps = entry.steps ?? [];
    for (const step of steps.filter(
      step =>
        step.product.startsWith('highlighter-') &&
        step.tool === 'deposit' &&
        String(step.zones).includes('haut_pommette'),
    )) {
      const sample = step.highlighter;
      const delta = group => {
        const a = sample?.before?.[group],
          b = sample?.after?.[group];
        if (!a?.sites || a.sites !== b?.sites) return null;
        if (!Array.isArray(a.visibleSites) || !Array.isArray(b.visibleSites)) return null;
        if (a.visibleSites.length !== a.sites || b.visibleSites.length !== b.sites) return null;
        if (a.visibleSites.some((site, i) => site !== b.visibleSites[i])) return null;
        if (!Number.isFinite(a.lab?.[0]) || !Number.isFinite(b.lab?.[0])) return null;
        return b.lab[0] - a.lab[0];
      };
      const relief = delta('relief'),
        creux = delta('creux');
      const measured = relief !== null && creux !== null;
      add(
        face,
        style,
        HIGHLIGHT.id,
        measured && relief >= HIGHLIGHT.minLightening && relief > creux,
        measured
          ? `${step.product} : haut de pommette ΔL* ${f1(relief)}, creux ΔL* ${f1(creux)}`
          : `${step.product} : mesure avant/après dépôt absente ou non comparable`,
        HIGHLIGHT.severity,
      );
    }
    for (const detail of Object.keys(FRENCH))
      for (const pose of ['open', 'closed']) {
        const files = captures(dirname(file), style, detail, pose);
        if (!files) continue;
        const edge = edgeSharpness(files.before, files.after, { hardPx: EDGES.hardPx });
        const text = `${detail}/${pose} : ΔE99 ${f1(edge.amplitude)}, transition médiane ${edge.widthPx ?? '–'} px, bords durs ${(edge.hard * 100).toFixed(1)} %`;
        if (detail !== 'lips' && !EDGES.graphic.includes(style) && edge.band)
          add(face, style, EDGES.id, edge.hard <= EDGES.maxHard, text, EDGES.severity);
        if (detail === 'cheeks' && pose === 'open' && steps.some(step => step.product.startsWith('blush-')))
          add(face, style, BLUSH.id, edge.amplitude >= BLUSH.minDeltaE, text, BLUSH.severity);
        if (detail === 'lips' && pose === 'open' && steps.some(step => /^(rouge|lipstick)-/.test(step.product)))
          add(face, style, LIPS.id, edge.amplitude >= LIPS.minDeltaE, text, LIPS.severity);
      }
    const site = after.cheeks?.open?.creux ? 'creux' : 'contour',
      contour = after.cheeks?.open?.[site],
      bareContour = before.cheeks?.open?.[site];
    if (
      contour?.lab &&
      bareContour?.lab &&
      (entry.steps ?? []).some(
        step => /^(contour|bronzer)-/.test(step.product) && /creux_joue/.test(String(step.zones)),
      )
    ) {
      const detail = `creux de joue L* ${f1(bareContour.lab[0])} → ${f1(contour.lab[0])}, C* ${f1(bareContour.chroma)} → ${f1(contour.chroma)}`;
      add(face, style, 'teint.contour-plus-fonce', contour.lab[0] <= bareContour.lab[0], detail, 'conseil');
      // Un vrai contour (pas le bronzer du latte, qui réchauffe) doit se voir.
      if ((entry.steps ?? []).some(step => step.product.startsWith('contour-')))
        add(face, style, 'teint.contour-visible', contour.lab[0] <= bareContour.lab[0] - MIN_CONTOUR, detail);
    }
  }
}

const failures = results.filter(item => !item.ok);
for (const item of results)
  if (!item.ok || /transition|degrade|contour|nettete|perceptible|enlumineur/.test(item.rule))
    console.log(`${item.ok ? 'ok ' : 'NON'} ${item.face} · ${item.style} · ${item.rule} · ${item.detail}`);
console.log(
  `${results.length} contrôles, ${failures.length} écarts (${failures.filter(item => item.severity === 'obligatoire').length} obligatoires)`,
);
if (output) await writeFile(output, JSON.stringify({ thresholds: T, results }, null, 1) + '\n');
