// Intègre le modèle de fibre de Chiang et al. 2016 (formes de PBRT) pour hair-dual-scattering-v1 :
// fractions d'énergie vers l'avant (a_f) et l'arrière (a_b) d'une fibre selon son absorption σa.
// Déterministe (générateur à graine). Usage : node scripts/hair-dual-scattering-fit.mjs [échantillons]
const ETA = 1.55,
  BETA_N = 0.3,
  P_MAX = 3,
  SAMPLES = Number(process.argv[2] ?? 400000);
const noiseScale = 0.626657069 * (0.265 * BETA_N + 1.194 * BETA_N ** 2 + 5.372 * BETA_N ** 22);
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function fresnel(cosI, eta) {
  cosI = Math.min(1, Math.max(0, cosI));
  const sinT2 = (1 - cosI * cosI) / (eta * eta);
  if (sinT2 >= 1) return 1;
  const cosT = Math.sqrt(1 - sinT2);
  const rp = (eta * cosI - cosT) / (eta * cosI + cosT),
    rs = (cosI - eta * cosT) / (cosI + eta * cosT);
  return 0.5 * (rp * rp + rs * rs);
}
function albedos(sigma, samples = SAMPLES) {
  const next = random(0x51ed270b + Math.round(sigma * 1e4));
  let forward = 0,
    back = 0;
  for (let i = 0; i < samples; i++) {
    const h = ((i + next()) / samples) * 2 - 1,
      sinTheta = next(),
      cosTheta = Math.sqrt(1 - sinTheta * sinTheta);
    const gammaO = Math.asin(h),
      etaP = Math.sqrt(ETA * ETA - sinTheta * sinTheta) / cosTheta;
    const sinGammaT = h / etaP,
      cosGammaT = Math.sqrt(1 - sinGammaT * sinGammaT),
      gammaT = Math.asin(sinGammaT);
    const cosThetaT = Math.sqrt(1 - (sinTheta / ETA) ** 2),
      T = Math.exp(-sigma * ((2 * cosGammaT) / cosThetaT));
    const f = fresnel(cosTheta * Math.cos(gammaO), ETA);
    const A = [f, (1 - f) ** 2 * T];
    A[2] = A[1] * T * f;
    A[3] = (A[2] * T * f) / Math.max(1e-6, 1 - T * f);
    for (let p = 0; p <= P_MAX; p++) {
      const u = next() * 0.999998 + 0.000001,
        logistic = noiseScale * Math.log(u / (1 - u));
      const phi = p === P_MAX ? next() * 2 * Math.PI : 2 * p * gammaT - 2 * gammaO + p * Math.PI + logistic;
      if (Math.cos(phi) > 0) back += A[p];
      else forward += A[p];
    }
  }
  return { forward: forward / samples, back: back / samples };
}
const sigmas = [0, 0.005, 0.01, 0.02, 0.04, 0.07, 0.1, 0.15, 0.2, 0.3, 0.4, 0.55, 0.75, 1, 1.4, 2, 3, 4.5, 7];
const table = sigmas.map(sigma => ({ sigma, ...albedos(sigma) }));
for (const row of table)
  console.log(
    row.sigma.toFixed(3).padStart(6),
    row.forward.toFixed(4),
    row.back.toFixed(4),
    'total',
    (row.forward + row.back).toFixed(4),
  );
// Forme réduite du shader : a = a∞ + (a0 − a∞) · exp(−k σ^q), ajustée par grille fine.
function fit(values, floor) {
  const a0 = values[0];
  let best = { error: Infinity };
  for (let k = 0.2; k < 8; k += 0.02)
    for (let q = 0.5; q <= 1.3; q += 0.01) {
      let error = 0;
      for (let i = 0; i < sigmas.length; i++)
        error += (floor + (a0 - floor) * Math.exp(-k * sigmas[i] ** q) - values[i]) ** 2;
      if (error < best.error) best = { error, k, q };
    }
  return { a0, floor, k: +best.k.toFixed(3), q: +best.q.toFixed(3), rms: Math.sqrt(best.error / sigmas.length) };
}
const forward = table.map(r => r.forward),
  back = table.map(r => r.back);
const result = {
  model: 'hair-dual-scattering-v1',
  eta: ETA,
  betaN: BETA_N,
  pMax: P_MAX,
  samples: SAMPLES,
  table,
  forward: fit(forward, forward.at(-1)),
  back: fit(back, back.at(-1)),
};
console.log(JSON.stringify({ forward: result.forward, back: result.back }));
if (process.argv[3]) (await import('node:fs')).writeFileSync(process.argv[3], JSON.stringify(result, null, 1) + '\n');
