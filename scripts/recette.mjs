// Recette du studio, à lancer dans un travail Portly :
//   portly temp 'node scripts/recette.mjs' --path <dossier> --timeout 30m
// Sans option : contrôle rapide, moins de cinq minutes. --complete : tout. --liste : ce qui serait lancé.
// ONLY=a11y,salon : seulement les contrôles dont le nom contient un de ces mots.
// Un échec connu ne fait pas échouer la recette, mais il est affiché avec sa cause et son lot ; s'il repasse au vert,
// la recette demande de le retirer de la liste.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { stripVTControlCharacters } from 'node:util';
import { STUDIO_URL } from './studio-ui.mjs';

const complete = process.argv.includes('--complete'),
  only = process.env.ONLY?.split(','),
  out = 'output/recette';
/** Échecs connus : nom du contrôle → cause et lot qui la traitera. Vide : tout doit être vert. */
const KNOWN = {};

/** studios : nombre de studios ouverts en même temps par le contrôle (deux au plus au total, sinon la carte graphique sature). */
const cpu = (name, command, full = false) => ({ name, command, full, studios: 0 }),
  gpu = (name, script, env = {}, { full = true, studios = 1 } = {}) => ({
    name,
    command: `node scripts/${script}`,
    env,
    full,
    studios,
  });
/**
 * Tests unitaires : sur un Mac très chargé, des tests dépassent leurs 5 s sans rien d'autre à redire. Les seuls fichiers en
 * échec sont relancés avec des délais longs (PATIENT) ; une vraie erreur y échoue encore.
 */
const tests = (name, command, full = false) => ({ ...cpu(name, command, full), again: true });
const hair = (name, env) => gpu(name, 'hair-strands-studio-drive.mjs', env);
// Une coupe par cas : qui pend, courte, lobe dégagé, lobe frôlé, attachée.
const HAIR = 'long-straight,atelier-bob-micro,atelier-pixie,atelier-bixie,atelier-ponytail,atelier-low-bun';
const CHECKS = [
  cpu('types', 'npm run -s typecheck'),
  cpu('lint', 'npm run -s lint'),
  cpu('format', 'npm run -s format:check'),
  cpu('validateurs', 'npm run -s check:validators'),
  tests('tests rapides', 'npm run -s test:fast'),
  gpu('démarrage bureau', 'lot6-startup-drive.mjs', { PROFILE: 'desktop' }, { full: false }),
  gpu('démarrage mobile', 'lot6-startup-drive.mjs', { PROFILE: 'mobile' }, { full: false }),
  gpu('accueil', 'lot6-welcome-drive.mjs', { PROFILE: 'desktop' }, { full: false }),
  gpu('galerie et brouillon', 'lot4-library-drive.mjs', {}, { full: false }),
  gpu('accessibilité bureau', 'lot6-a11y-drive.mjs', { PROFILE: 'desktop' }, { full: false }),
  gpu('accessibilité mobile', 'lot6-a11y-drive.mjs', { PROFILE: 'mobile' }, { full: false }),
  // Suite complète.
  tests('tests lents', 'npm run -s test:slow', true),
  cpu('budget', 'npm run -s check:performance', true),
  cpu('parité Rust', 'node scripts/verify-makeup-core-parity.mjs', true),
  gpu('accueil mobile', 'lot6-welcome-drive.mjs', { PROFILE: 'mobile' }),
  gpu('galerie mobile', 'lot4-library-drive.mjs', { MOBILE: '1' }),
  gpu('réglages bureau', 'lot6-render-detail-drive.mjs', { PROFILE: 'desktop' }),
  gpu('réglages mobile', 'lot6-render-detail-drive.mjs', { PROFILE: 'mobile' }),
  gpu('mise en page bureau', 'lot40-layout-drive.mjs', { PART: 'desktop', LOT40_OUT: 'output/lot40/bureau' }),
  gpu('mise en page portrait', 'lot40-layout-drive.mjs', {
    PART: 'mobile',
    FORMAT: 'portrait',
    LOT40_OUT: 'output/lot40/portrait',
  }),
  gpu('mise en page paysage', 'lot40-layout-drive.mjs', {
    PART: 'mobile',
    FORMAT: 'paysage',
    LOT40_OUT: 'output/lot40/paysage',
  }),
  gpu('traits au démarrage', 'startup-press-drive.mjs'),
  gpu('peindre avant la coiffure', 'early-brush-drive.mjs'),
  gpu('peindre avant la coiffure, mobile à froid', 'early-brush-drive.mjs', { PROFILE: 'mobile', CACHE: 'cold' }),
  gpu('peau réduite puis définitive', 'skin-preview-drive.mjs', { FACES: 'makeup-neutral,tuya' }),
  gpu('lumière déplacée, noir et blanc', 'light-rig-drive.mjs', { PART: 'presets,values,previews' }),
  gpu('ombres du visage, douceur, sources', 'face-shadow-drive.mjs', { PART: 'place,touch,sources,start' }),
  gpu('ombres du visage, peaux foncées', 'face-shadow-drive.mjs', { PART: 'place', FACE: 'zuri' }),
  gpu('paillettes dans l’ombre', 'glint-shadow-drive.mjs', { PART: 'effect,start', LIGHTS: 'sun' }),
  gpu('paillettes dans l’ombre, peaux foncées', 'glint-shadow-drive.mjs', {
    FACES: 'zuri',
    LIGHTS: 'rembrandt',
    ONLY: '^paillettes$|fard',
  }),
  gpu('paillettes dans l’ombre, processeur', 'glint-shadow-drive.mjs', { PAINT: 'cpu', LIGHTS: 'butterfly' }),
  gpu('contact visuel', 'eye-contact-drive.mjs', { FACES: 'makeup-neutral,ada' }),
  gpu('tête et regard', 'head-follow-drive.mjs', { FACES: 'makeup-neutral,zuri' }),
  gpu('paupières dépliées', 'lid-fold-drive.mjs', { FACES: 'makeup-neutral,ada,zuri' }),
  gpu('gros plan, retour exact', 'skin-closeup-drive.mjs', { PART: 'effect', FACES: 'makeup-neutral,zuri' }),
  gpu('gros plan, poudre et gloss', 'skin-closeup-drive.mjs', { PART: 'looks' }),
  gpu('gros plan, duvet', 'skin-closeup-drive.mjs', { PART: 'vellus', FACES: 'makeup-neutral,zuri' }),
  gpu('gros plan, plis et rougeurs', 'skin-closeup-drive.mjs', { PART: 'wrinkles', FACES: 'makeup-neutral,zuri' }),
  gpu('gros plan, caustiques cornée', 'skin-closeup-drive.mjs', { PART: 'caustics', FACES: 'makeup-neutral,zuri' }),
  gpu('pupilles, tailles et regard de côté', 'eye-pupil-drive.mjs', { PART: 'size', FACES: 'makeup-neutral,zuri' }),
  gpu('pupilles, aller-retour', 'eye-pupil-drive.mjs', { PART: 'turn' }),
  gpu('pupilles, processeur', 'eye-pupil-drive.mjs', { PART: 'size', PAINT: 'cpu' }),
  gpu('courant d’air dans les cheveux', 'hair-breeze-drive.mjs'),
  gpu('creux entre les mèches, images', 'hair-depth-drive.mjs', { PART: 'image' }),
  gpu('creux entre les mèches, studio', 'hair-depth-drive.mjs', { PART: 'app' }),
  gpu('nuque, rien sous la peau', 'hair-strands-studio-drive.mjs', {
    PART: 'nape',
    FACES: 'aoi,lani',
    STYLES:
      'atelier-hollywood,atelier-long-layers,atelier-butterfly,atelier-hime,atelier-lob,atelier-shag,atelier-wolf-cut,atelier-rachel,atelier-mullet,atelier-ponytail,atelier-low-bun,atelier-pixie',
  }),
  gpu('oreilles à contre-jour', 'ear-light-drive.mjs', { FACES: 'makeup-neutral,zuri' }),
  gpu('oreilles à contre-jour, cheveux et visage', 'ear-light-drive.mjs', { PART: 'hair,shape' }),
  gpu('oreilles à contre-jour, processeur', 'ear-light-drive.mjs', { PAINT: 'cpu' }),
  gpu('perles nacrées', 'pearl-luster-drive.mjs', { FACES: 'makeup-neutral,zuri' }),
  gpu('poudre sur le grain', 'powder-grain-drive.mjs', { FACES: 'makeup-neutral,zuri' }),
  gpu('poudre sur le grain, processeur', 'powder-grain-drive.mjs', { PAINT: 'cpu' }),
  gpu('profil beauté, bureau', 'beauty-profile-drive.mjs', { PART: 'ui', PROFILE: 'desktop' }),
  gpu('profil beauté, mobile', 'beauty-profile-drive.mjs', { PART: 'ui', PROFILE: 'mobile' }),
  gpu('profil beauté, emplacements', 'beauty-profile-drive.mjs', { PART: 'faces', FACES: 'makeup-neutral,asha,zuri' }),
  gpu('stabilisateur et brouillon', 'stabilizer-drive.mjs'),
  gpu('outils pendant le brouillon, bureau', 'draft-tools-drive.mjs', { PROFILE: 'desktop' }),
  gpu('outils pendant le brouillon, mobile', 'draft-tools-drive.mjs', { PROFILE: 'mobile' }),
  gpu('stabilisateur au doigt', 'stabilizer-drive.mjs', { PROFILE: 'mobile' }),
  gpu('symétrie et zones', 'mirror-zone-drive.mjs'),
  gpu('largeur de trait, carte graphique', 'stroke-width-drive.mjs', { PART: 'gpu,app' }),
  gpu('largeur de trait, visages', 'stroke-width-drive.mjs', { PART: 'faces', FACES: 'makeup-neutral,zuri' }),
  gpu('guide de liner', 'op15-guide-ui-drive.mjs'),
  gpu('guide de liner, mobile', 'op15-guide-ui-drive.mjs', { PROFILE: 'mobile', FACE: 'zuri' }),
  gpu('guide du creux, bureau', 'crease-guide-ui-drive.mjs'),
  gpu('guide du creux, mobile', 'crease-guide-ui-drive.mjs', { PROFILE: 'mobile' }),
  gpu('guide du creux, mobile, sourcil bas', 'crease-guide-ui-drive.mjs', { PROFILE: 'mobile', FACE: 'zuri' }),
  gpu('guide du creux, teinte', 'crease-shade-drive.mjs', { FACES: 'zuri,ada' }),
  gpu('guide du creux, dépôt', 'crease-guide-drive.mjs', { FACES: 'makeup-neutral,aera' }),
  gpu('guide du blush, bureau', 'blush-guide-ui-drive.mjs'),
  gpu('guide du blush, mobile', 'blush-guide-ui-drive.mjs', { PROFILE: 'mobile' }),
  gpu('guide du blush, dépôt', 'blush-guide-drive.mjs', { FACES: 'makeup-neutral,vivian' }),
  gpu('guide du blush, bornes', 'blush-guide-drive.mjs', { FACES: 'asha', EXTREME: '1' }),
  gpu('guide des lèvres, bureau', 'lip-guide-ui-drive.mjs'),
  gpu('guide des lèvres, mobile', 'lip-guide-ui-drive.mjs', { PROFILE: 'mobile' }),
  gpu('guide des lèvres, dépôt', 'lip-guide-drive.mjs', { FACES: 'makeup-neutral,asha' }),
  gpu('reprendre en un geste, bureau', 'quick-resume-drive.mjs', { PROFILE: 'desktop' }),
  gpu('reprendre en un geste, mobile', 'quick-resume-drive.mjs', { PROFILE: 'mobile' }),
  gpu('réinitialiser par défaut, bureau', 'reset-defaults-drive.mjs', { PROFILE: 'desktop' }),
  gpu('réinitialiser par défaut, mobile', 'reset-defaults-drive.mjs', { PROFILE: 'mobile' }),
  gpu('scènes et pose tenue, bureau', 'face-scenes-drive.mjs', { PROFILE: 'desktop', FACES: 'makeup-neutral,zuri' }),
  gpu('scènes et pose tenue, mobile', 'face-scenes-drive.mjs', { PROFILE: 'mobile' }),
  gpu('sourire à dents visibles', 'open-smile-drive.mjs', { PART: 'face', FACES: 'makeup-neutral,lani' }),
  gpu('sourire à dents visibles, bureau', 'open-smile-drive.mjs', { PART: 'ui' }),
  gpu('sourire à dents visibles, mobile', 'open-smile-drive.mjs', { PART: 'ui', PROFILE: 'mobile' }),
  gpu('émail des dents', 'tooth-enamel-drive.mjs', { FACES: 'makeup-neutral,zuri' }),
  gpu('émail des dents, rouge et gloss', 'tooth-enamel-drive.mjs', { PART: 'lips' }),
  gpu('émail des dents, interrupteur', 'tooth-enamel-drive.mjs', { PART: 'ui' }),
  gpu('émail des dents, processeur', 'tooth-enamel-drive.mjs', { PAINT: 'cpu' }),
  gpu('essai de dix minutes, bureau', 'device-trial-drive.mjs', { PROFILE: 'desktop' }),
  gpu('essai de dix minutes, mobile', 'device-trial-drive.mjs', { PROFILE: 'mobile' }),
  gpu('annuler à deux doigts', 'touch-history-drive.mjs'),
  gpu('salon, coupe longue', 'hair-salon-drive.mjs', { PART: 'tools,store' }),
  gpu('salon, carré', 'hair-salon-drive.mjs', { PART: 'tools,store', STYLE: 'atelier-bob' }),
  hair('cheveux et bijoux', { PART: 'jewels', STYLES: HAIR }),
  hair('cheveux en mouvement', { PART: 'motion', MODES: 'strands', STYLES: HAIR }),
  gpu('exemples de styles', 'style-examples-drive.mjs', {}, { studios: 2 }),
  gpu('exemples sur mobile', 'style-examples-drive.mjs', { MOBILE: '1', ONLY: 'clean-girl' }, { studios: 2 }),
].filter(check => (complete || !check.full || only) && (!only || only.some(word => check.name.includes(word))));

if (process.argv.includes('--liste')) {
  for (const { name, command, env } of CHECKS)
    console.log(
      name.padEnd(28),
      Object.entries(env ?? {})
        .map(([k, v]) => `${k}=${v}`)
        .join(' '),
      command,
    );
  process.exit();
}
if (CHECKS.some(check => check.studios))
  await fetch(STUDIO_URL, { signal: AbortSignal.timeout(5000) }).catch(() => {
    console.error(`Studio injoignable sur ${STUDIO_URL} : démarrer le serveur « Makeup Lab/studio » dans Portly.`);
    process.exit(2);
  });
await mkdir(out, { recursive: true });

const results = [],
  started = Date.now();
/** Fichiers de tests en échec d'un journal Vitest ; aucun si l'échec vient d'ailleurs (erreur hors test). */
const failing = log => {
  const lines = stripVTControlCharacters(log).split('\n');
  if (lines.some(line => /Unhandled (Errors|Rejection)/.test(line))) return [];
  return [
    ...new Set(lines.filter(line => line.includes('FAIL')).flatMap(line => line.match(/tests\/\S+\.test\.tsx?/) ?? [])),
  ];
};
const execute = (command, env = {}, minutes = 15) =>
  new Promise(done => {
    const child = spawn('sh', ['-c', command], { env: { ...process.env, ONLY: undefined, ...env }, detached: true });
    let log = '';
    child.stdout.on('data', data => (log += data));
    child.stderr.on('data', data => (log += data));
    // Un pilote bloqué ne doit pas retenir la recette.
    let late = false;
    const limit = setTimeout(() => {
      late = true;
      // Tout le groupe : le navigateur ou Vitest survivrait à son shell.
      process.kill(-child.pid, 'SIGKILL');
    }, minutes * 60_000);
    child.on('close', code => {
      clearTimeout(limit);
      if (late) log += `\nArrêté après ${minutes} minutes.`;
      done({ ok: code === 0, late, log });
    });
  });
const run = async check => {
  const at = Date.now();
  let { ok, late, log } = await execute(check.command, check.env, check.again ? 90 : 15),
    again = check.again && !ok && !late ? failing(log) : [];
  if (again.length) {
    const second = await execute(`npx vitest run ${again.join(' ')} --maxWorkers=3`, { PATIENT: '1' }, 90);
    ok = second.ok;
    log += `\n\n=== Reprise de ${again.length} fichiers, délais longs ===\n${second.log}`;
  }
  const known = KNOWN[check.name],
    seconds = Math.round((Date.now() - at) / 1000),
    file = `${out}/${check.name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')}.log`;
  await writeFile(file, log);
  results.push({ name: check.name, ok, seconds, known, file, again });
  const word = ok
    ? known
      ? 'ok, à retirer des échecs connus'
      : again.length
        ? `ok (${again.length} fichiers repris, Mac chargé)`
        : 'ok'
    : known
      ? `échec connu : ${known}`
      : 'ÉCHEC';
  console.log(`${check.name.padEnd(28)} ${String(seconds).padStart(4)} s  ${word}`);
  if (!ok && !known) console.log(log.trim().split('\n').slice(-12).join('\n').slice(-1500), `\n→ ${file}`);
};
/** Une file pour le processeur, une pour la carte graphique ; les tests d'abord, pour ne pas gêner les gestes minutés. */
const queue = async (list, room, weight) => {
  const waiting = [...list],
    active = new Set();
  let used = 0;
  while (waiting.length || active.size) {
    while (waiting.length && used + weight(waiting[0]) <= room) {
      const check = waiting.shift();
      used += weight(check);
      const job = run(check).then(() => {
        used -= weight(check);
        active.delete(job);
      });
      active.add(job);
    }
    await Promise.race(active);
  }
};
await queue(
  CHECKS.filter(check => !check.studios),
  3,
  () => 1,
);
await queue(
  CHECKS.filter(check => check.studios),
  2,
  check => check.studios,
);
const bad = results.filter(result => !result.ok && !result.known),
  known = results.filter(result => !result.ok && result.known);
await writeFile(`${out}/recette.json`, JSON.stringify({ complete, results }, null, 2));
console.log(
  `\n${results.length - bad.length - known.length} verts, ${bad.length} en échec, ${known.length} échecs connus, en ${Math.round((Date.now() - started) / 1000)} s`,
);
process.exitCode = bad.length ? 1 : 0;
