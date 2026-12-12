// Moteurs des preuves navigateur. Depuis le 10 décembre 2026, le studio exige WebGPU
// (benchmarks/2026-12-10-webgl2-retire-rapport.md) : les pilotes parcourent WebGPU compute et le repli CPU sur WebGPU
// (`?paint=cpu`, la référence GPU = CPU), plus parfois une mise en page mobile.

/**
 * Profils à parcourir : ceux que `requested` nomme s'il est donné (liste séparée par des virgules), sinon tous.
 * Un nom inconnu (ancien profil `webgl` compris) ou une sélection vide lève une erreur : une preuve ne doit
 * jamais réussir sans avoir parcouru un seul scénario.
 */
export function selectEngines(profiles, requested, name = profile => profile.name) {
  if (profiles.length === 0) throw new Error('Aucun profil de preuve déclaré.');
  if (!requested) return profiles;
  const known = profiles.map(name);
  const wanted = requested.split(',').map(entry => entry.trim());
  const unknown = wanted.filter(entry => !known.includes(entry));
  if (unknown.length)
    throw new Error(
      `Profil de preuve inconnu : ${unknown.map(entry => `« ${entry} »`).join(', ')} (attendus : ${known.join(', ')}).`,
    );
  return profiles.filter(profile => wanted.includes(name(profile)));
}
