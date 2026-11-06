# Morphologie fluide, suivi du crâne conservé — 5 novembre 2026

Les changements de morphologie passent d'une médiane de **79,4 ms à 14,9 ms**, soit environ **5,3 fois plus vite**, dans le même banc isolé. Le premier réglage passe de **924,5 ms à 22,8 ms**, après préparation pendant le chargement. La géométrie et les trois images de référence sont identiques au bit/pixel près.

## Diagnostic et correction

Le banc `?perf` reproduisait la pause avec 25 réglages successifs : p95 à 82,5 ms, échec du seuil de 33,4 ms. L'instrumentation séparait peau, cheveux, cils, paupières et bijoux. À chaud, les cheveux coûtaient environ 38 ms, la peau 29 ms et les cils 12 ms. Le premier réglage construisait aussi tous les champs de déformation.

Trois coûts ont été corrigés :

- Les boucles numériques écrivent directement les buffers compatibles. Elles gardent l'ordre d'accumulation, les calculs de Jacobienne, les rotations des normales et les tangentes Int16 normalisées. Les attributs entrelacés ou non compatibles avec le kernel de visage gardent le chemin général.
- Les limites de géométrie ne reparcourent plus tous les morphs à chaque réglage. `morph-bounds.ts` conserve leur enveloppe, relit seulement les positions courantes et réserve les poids réels du rig. Intensité du visage, gains des paupières et poids signés sont couverts. Remplacement ou changement de version d'un attribut de morph invalident ce cache.
- `FaceShape.warmup()` prépare les champs avant présentation du MetaHuman, avec un budget visé de 3 ms entre deux rendus. Un générateur commun conserve le chemin synchrone pour les anciens appelants. La préparation peut être terminée par une édition synchrone sans capturer une seconde référence neutre.

Les snapshots scalp/volume attendent également **32 ms de stabilité** avant les copies et les envois aux workers. Les réponses intermédiaires étaient déjà écartées ; cette attente évite leur coût pendant un glisser. Les dernières cartes sont calculées avec les mêmes paramètres et les mêmes contrôles de révision. Les cheveux et le visage bougent ensemble immédiatement ; les textures d'ombre restent disponibles pendant leur recalcul.

Les modèles `local-face-shape-v3` et `hair-skull-fit-v1`, leurs coefficients, les shaders, la densité, les fibres et leurs niveaux de détail ne changent pas. Aucun attribut n'est ajouté à la peau. Les champs du look, l'historique et le format de projet restent indépendants de cette optimisation.

## Mesures

Mac mini M4, 24 Go, Chrome for Testing **156.0.8078.4**. Vivian, long lisse complet, vingt gestes synthétiques. Profil combinant largeur de tête, largeur du visage et tempes, 25 changements au rythme des frames. Les durées couvrent le chemin réel `Studio.setFaceProfile(profile, true)` ; les phases internes sont instrumentées de la même façon avant/après.

| Mesure du changement | Avant | Après |
|---|---:|---:|
| Premier réglage | 924,5 ms | 22,8 ms |
| Médiane des 24 suivants | 79,4 ms | 14,9 ms |
| p95 des 24 suivants | 82,5 ms | 15,8 ms |

Le parcours avec le **rendu réel actif à 1920 × 1080**, ratio de pixels 1, mesure 16,1 ms de médiane et 17,7 ms de p95 pour les réglages. L'intervalle entre frames est de **33,4 ms au p95**, soit environ **30 images/s pendant le glisser**. Il s'agit de mesures de navigation/frame, pas de timestamps GPU isolés. Le banc ne qualifie pas les réglages à 60 Hz.

Les parcours CPU sur WebGPU et WebGL2 passent aussi : médianes respectives de 15,8 ms et 11,1 ms pour les réglages. Les seize coupes sur Vivian restent toutes sous 50 ms par édition dans le parcours de contrôle ; le maximum observé est 43,4 ms sur Long flou relevé. Les différences de charge de la machine peuvent modifier ces valeurs.

La préparation est déplacée vers le chargement du personnage : elle peut prolonger ce chargement et alloue plus tôt les champs qui étaient auparavant créés au premier réglage. Elle n'ajoute pas une préparation complète à chaque déplacement du curseur.

## Qualité et validation

- **Géométrie identique** à la référence pour trois poses : positions, normales et tangentes de la peau, des cartes et de toutes les fibres, comparées par SHA-256.
- **Images identiques pixel par pixel** pour ces trois poses à 960 × 800 : écart moyen et maximal nuls, 2 304 000 pixels comparés au total.
- **495 tests réussis dans dix fichiers**, dont les neuf avatars, les modèles morphologiques, les coiffures, le mouvement du visage, les cils, les contacts avec les bijoux et les portraits. Après la dernière correction d'invalidation du cache, ses tests et ceux du mouvement du visage ont été revérifiés : 30 tests réussis.
- Les nouveaux tests comparent le kernel de visage à la formulation vectorielle Three avec les 26 champs actifs et une transformation non uniforme, vérifient les enveloppes de morphs signés et amplifiés, leurs invalidations, et une édition pendant la préparation asynchrone.
- Les **seize coupes** passent le suivi des racines, le retour exact au neutre, les raycasts, les chargements tardifs, le cache et l'historique. Vivian → Asha → Vivian est contrôlé.
- Les trois modes de rendu/peinture passent, avec champs de maquillage identiques avant/après. Aucun accès à l'étude IndexedDB courante.
- Build TypeScript/Vite réussi. Avertissement existant sur la taille du bundle. React Doctor local : **0 erreur, 14 avertissements**, comme avant l'optimisation.

La vérification des champs avec rendu actif a d'abord détecté l'avancement de la simulation dans le banc ; celle-ci est maintenant explicitement figée dans l'étude synthétique avant mesure. Les séries finales conservent bien les champs. Cela ne modifie pas le comportement de simulation du Studio.

## Reproduction

Utiliser Portly pour toutes les commandes bornées et le serveur de preuve :

1. `node scripts/build-hair-skull-proof.mjs`.
2. Serveur temporaire : `python3 -m http.server 5284 --bind 127.0.0.1 --directory output/hair-skull-proof/site`.
3. `node scripts/hair-skull-proof-drive.mjs perf perf-release output/hair-skull-proof/perf-before` pour comparer les images locales de référence.
4. `node scripts/hair-skull-proof-drive.mjs 'perf&render' perf-live-release` pour mesurer avec rendu 1080p.
5. `all`, `perf&paint=cpu` et `perf&backend=webgl` couvrent bibliothèque et moteurs de repli.

Le script renvoie un échec si les réglages chauds dépassent 33,4 ms au p95, si le premier dépasse 50 ms, si les champs changent ou si le navigateur signale une erreur. La comparaison optionnelle des captures est enregistrée dans le JSON. Les références avant optimisation et les captures restent locales et ignorées par git.

[Mesures détaillées et hashes des sources](2026-11-05-morphologie-fluide-mesures.json). Artifacts : `output/hair-skull-proof/perf-release/`, `perf-live-release/`, `library-final/`, `perf-gpu-cpu-final/`, `perf-webgl-final/`. Logs : `output/morph-build.log`, `morph-tests.log`, `morph-cache-tests.log`, `morph-react-doctor.json`.

Le serveur de preuve est arrêté à la fin. Aucun serveur principal n'est redémarré, aucun asset Epic n'est modifié et aucun commit/push n'est réalisé.
