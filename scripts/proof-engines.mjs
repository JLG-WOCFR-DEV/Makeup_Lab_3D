// Moteurs des preuves navigateur. Depuis le 10 décembre 2026, le studio exige WebGPU
// (benchmarks/2026-12-10-webgl2-retire-rapport.md) : les pilotes parcourent WebGPU compute et le repli CPU sur WebGPU
// (`?paint=cpu`, la référence GPU = CPU), plus parfois une mise en page mobile.

/** Profils à parcourir : ceux que `requested` nomme s'il est donné (liste séparée par des virgules), sinon tous. */
export function selectEngines(profiles, requested, name = profile => profile.name) {
  if (!requested) return profiles;
  const wanted = requested.split(',');
  return profiles.filter(profile => wanted.includes(name(profile)));
}
