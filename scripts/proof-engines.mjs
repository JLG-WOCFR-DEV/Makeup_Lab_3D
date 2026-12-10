// Moteurs des preuves navigateur, décision du 10 décembre 2026 (benchmarks/2026-12-10-webgl2-hors-preuves-rapport.md) :
// WebGL2 ne fait plus partie des preuves obligatoires. Par défaut, seuls WebGPU compute et le repli CPU sur WebGPU
// sont parcourus ; WITH_WEBGL=1, ou un profil WebGL2 nommé explicitement (PROOF_PROFILE, ENGINES, argument), le remet.

/** Vrai quand l'appelant a demandé WebGL2 en plus des moteurs obligatoires. */
export const withWebGL = process.env.WITH_WEBGL === '1';

/** Un nom de moteur WebGL2, quel que soit le pilote (`webgl`, `webgl2`, `WebGL2`). */
export const isWebGL = name => /^webgl2?$/i.test(name);

/**
 * Profils à parcourir : ceux que `requested` nomme s'il est donné (liste séparée par des virgules), sinon tous sauf
 * WebGL2, à moins de `WITH_WEBGL=1`.
 */
export function selectEngines(profiles, requested, name = profile => profile.name) {
  if (requested) {
    const wanted = requested.split(',');
    return profiles.filter(profile => wanted.includes(name(profile)));
  }
  return profiles.filter(profile => withWebGL || !isWebGL(name(profile)));
}
