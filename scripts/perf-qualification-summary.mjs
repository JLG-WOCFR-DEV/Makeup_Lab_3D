// Résumé des séries de qualification : médiane des tours par variante, taille et phase.
// Usage : node scripts/perf-qualification-summary.mjs <dossier-variante> [<dossier-variante> …]
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const median = values => {
  const s = values.filter(v => v != null).sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};
const range = values => {
  const s = values.filter(v => v != null);
  return s.length > 1 ? `${Math.min(...s)}–${Math.max(...s)}` : `${s[0] ?? '—'}`;
};
const rows = [];
for (const dir of process.argv.slice(2)) {
  const runs = readdirSync(dir)
    .filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  const sizes = [...new Set(runs.map(r => `${r.viewport}@${r.deviceScaleFactor}`))];
  for (const size of sizes) {
    const group = runs.filter(r => `${r.viewport}@${r.deviceScaleFactor}` === size);
    const base = {
      variante: basename(dir),
      taille: size,
      tours: group.length,
      charge: range(group.map(r => r.loadAverageStart[0])),
    };
    rows.push({
      ...base,
      phase: 'chargement',
      interactif_s: range(group.map(r => +(r.interactiveMs / 1000).toFixed(1))),
      taches_longues_ms: range(group.map(r => r.load.longTaskMs)),
      plus_longue_ms: range(group.map(r => r.load.longestTaskMs)),
      transfert_Mio: range(group.map(r => r.load.totalMiB)),
      tas_Mio: range(group.map(r => r.memory?.heapUsedMiB)),
      gpu_three_Mio: range(group.map(r => r.memory?.three?.totalMiB)),
    });
    for (const phase of ['repos', 'rotation', 'peinture']) {
      const p = group.map(r => r.phases[phase]).filter(Boolean);
      rows.push({
        ...base,
        phase,
        img_s_mediane: median(p.map(x => x.frameInterval?.fpsMedian)),
        img_s_moyenne: median(p.map(x => x.frameInterval?.fpsMean)),
        un_pourcent_bas: median(p.map(x => x.frameInterval?.onePercentLowFps)),
        p99_ms: median(p.map(x => x.frameInterval?.p99Ms)),
        cpu_frame_p95_ms: median(p.map(x => x.cpuFrameMs?.p95)),
        gpu_apres_soumission_med_ms: median(p.map(x => x.submitToGpuDoneMs?.median)),
        appels_dessin: median(p.map(x => x.drawCalls?.median)),
        passes: median(p.map(x => x.renderCalls?.median)),
        taches_longues_ms: median(p.map(x => x.longTaskMs)),
        pinceau_gpu_p50_ms: median(p.map(x => x.input?.eventToGpuDoneMs?.median)),
        pinceau_gpu_p95_ms: median(p.map(x => x.input?.eventToGpuDoneMs?.p95)),
        pinceau_image_p95_ms: median(p.map(x => x.input?.eventToFrameStartMs?.p95)),
        echantillons: median(p.map(x => x.input?.samples)),
      });
    }
  }
}
const keys = [...new Set(rows.flatMap(Object.keys))];
console.log(JSON.stringify(rows, null, 1));
for (const phase of ['chargement', 'repos', 'rotation', 'peinture']) {
  const subset = rows.filter(r => r.phase === phase),
    cols = keys.filter(k => subset.some(r => r[k] != null) && k !== 'phase');
  console.log(`\n### ${phase}\n\n| ${cols.join(' | ')} |\n| ${cols.map(() => '---').join(' | ')} |`);
  for (const r of subset) console.log(`| ${cols.map(k => r[k] ?? '—').join(' | ')} |`);
}
