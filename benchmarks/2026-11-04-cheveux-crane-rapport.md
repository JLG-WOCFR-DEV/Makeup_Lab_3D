# Coiffures adaptées au crâne et reflets plus doux — 4 novembre 2026

Les seize coiffures s'adaptent maintenant au crâne réel de l'avatar et à ses déformations locales, notamment aux tempes et à la largeur du visage. Le nouveau matériau par défaut « Fibres · reflets doux » atténue les pics brillants. Les assets existants et les modèles de rendu précédents restent disponibles.

## Changement

Le suivi antérieur appliquait les ajustements entre avatars et les trois proportions globales de tête. Il ne suivait pas les déformations locales de la peau. `hair-skull-fit-v1` ajoute une cage de 1 200 points attachés à la géométrie neutre ; les cartes suivent les positions de ces mêmes triangles après modification morphologique. Les fibres fines suivent leurs cartes. Les déplacements partent toujours du repos, y compris lors du retour à une coupe en cache.

Le chargement d'une nouvelle coupe actualise sa matrice monde avec le parent avatar avant la liaison. Sans cette étape, les coupes chargées après la première étaient liées dans un mauvais espace ; le contrôle explicite de racines suivies et de changement géométrique couvre cette régression.

L'implantation rapproche légèrement les sommets ancrés proches du cuir chevelu et corrige les pénétrations dans l'enveloppe radiale. Sur Vivian, le déplacement de base maximal observé est **2,33 mm**. Sous les profils extrêmes du banc, le déplacement local total maximal atteint **9,92 mm**, en plus de la transformation globale de tête. Le volume radial des boucles est conservé par prolongement du déplacement du crâne, avec une atténuation sous la tête.

Les normales et tangentes suivent la déformation ; les tangentes Int16 normalisées des fibres sont décodées avant rotation. Les quatre morph targets, les UV et les indices restent inchangés. Les bornes de picking incluent l'adaptation et les contacts avec les bijoux. Les cartes de couverture et volumes d'éclairage sont recalculés en worker avec une révision ; une réponse périmée ne remplace pas la dernière géométrie.

`hair-shading-v12` élargit les lobes normalisés de v11 d'un facteur **1,18**. Il conserve ses variations par mèche et sa lumière volumique. La préférence passe à `makeup-lab.hair-shading.v8`, avec conservation des anciennes clés et respect des comparaisons explicitement choisies. Lire [le modèle](../HAIR_SKULL_FIT_MODEL.md) pour les bornes et l'ordre d'application.

## Validation

| Vérification | Résultat |
|---|---|
| Build TypeScript + Vite | Réussi ; avertissement existant sur la taille du bundle |
| Tests ciblés | **251 tests réussis, 14 fichiers** |
| Neuf avatars locaux | Cage complète, suivi des déformations, retour exact, UV/indices/morphs conservés |
| Seize coiffures sur Vivian | Racines suivies, géométrie modifiée aux deux extrêmes, retour au neutre bit pour bit |
| Picking des seize coupes | **640 rayons** comparés au raycast natif déformé |
| WebGPU compute | Réussi, seize coupes puis parcours final avec captures vérifiées |
| Peinture CPU sur WebGPU | Réussi, long lisse / carré bouclé / chignon |
| WebGL2 + CPU | Réussi, mêmes trois coupes et captures vérifiées |
| Chargement tardif / cache / annuler-rétablir | Géométrie restaurée exactement |
| Changement Vivian → Asha → Vivian | Liaison présente, captures de profil et arrière |
| Look et champs de maquillage | Identiques avant/après dans les trois moteurs, sur vingt gestes synthétiques |
| Erreurs navigateur / GPU | Aucune dans les parcours retenus |
| React Doctor 0.9.22 local | 0 erreur, 14 avertissements sur les emplacements existants ; aucun dans le nouveau module |

Ce n'est pas un croisement exhaustif seize coiffures × neuf avatars. Les neuf avatars sont contrôlés géométriquement avec le long lisse ; les seize coiffures sont contrôlées dans le navigateur sur Vivian, avec un changement vers Asha dans les parcours d'intégration. Les tests du modèle global de tête font également partie des 251 tests.

Les preuves ne lisent ni n'écrivent l'étude IndexedDB courante. Elles chargent une étude synthétique en mémoire. Les fichiers GLB, les atlas et les exports Epic ne sont pas modifiés.

## Coût mesuré

Mac M4, Chrome for Testing 156.0.8078.4, WebGPU, 1920 × 1080, ratio de pixels 1, long lisse sur Vivian, fibres complètes, vingt gestes synthétiques et cheveux animés. Après huit images d'échauffement, quarante images donnent **14,45 ms de médiane** et **15,30 ms de p95** pour soumission du rendu et attente de la file GPU. Ce ne sont ni des timestamps GPU isolés ni une mesure de présentation écran. Les conditions diffèrent du comparatif de plugins ; ces chiffres ne prouvent pas un gain de vitesse par rapport à celui-ci.

La liaison ne se recalcule pas à chaque image. Dans le parcours des seize coiffures, les modifications de forme prennent **105,7 ms de médiane** après le premier réglage, dont **43,1 ms** pour l'adaptation des cartes et fibres. Le premier réglage prend **956,6 ms**, préparation de la morphologie existante comprise. La fluidité du rendu animé est conservée ; les curseurs morphologiques ne sont pas qualifiés à 60 Hz. Les travailleurs d'ombre terminent leur mise à jour après l'édition.

## Inspection et limites

Les captures comparant crâne étroit / neutre / large confirment le suivi des mèches sur les coupes lisse, bouclée et attachée. Les comparaisons brun/blond v11/v12 montrent des reflets moins concentrés. Les nappes de cartes restent discernables sous certains angles, notamment en lumière rasante sur Asha. Cette amélioration ne constitue pas une intégration du groom Unreal ni une simulation individuelle des cheveux.

L'ajustement radial est borné et limité au crâne. Il ne garantit pas l'absence de toute intersection entre les mèches, avec le visage inférieur, les épaules ou les vêtements. Les contacts de bijoux conservent leur solveur local existant.

Une première série de captures WebGL2 était vide : son drawing buffer était lu après la fin de la frame. Le banc a été corrigé pour appeler `studio.screenshot()` dans la même tâche et refuser une capture sans premier plan. Les trois parcours ont été rejoués avec ce contrôle ; seules les séries `*-verified` sont retenues pour la comparaison visuelle. La série `gpu-final-all` reste la preuve géométrique des seize coupes et ses captures WebGPU ont été inspectées.

## Reproduction et preuves

- Sources : `scripts/build-hair-skull-proof.mjs`, `scripts/hair-skull-proof.ts`, `scripts/hair-skull-proof-drive.mjs`.
- Build isolé : `node scripts/build-hair-skull-proof.mjs`, via `portly temp`.
- Serveur temporaire Portly : `python3 -m http.server 5284 --bind 127.0.0.1 --directory output/hair-skull-proof/site`.
- Parcours : `node scripts/hair-skull-proof-drive.mjs all gpu-final-all`, puis `paint=cpu gpu-cpu-verified`, `backend=webgl webgl-verified`, `timing gpu-verified`.
- Le serveur de preuve est arrêté à la fin ; le serveur principal n'est pas redémarré.
- [Mesures, résultats et hashes des sources](2026-11-04-cheveux-crane-mesures.json).
- Captures locales : `output/hair-skull-proof/gpu-verified/`, `gpu-cpu-verified/`, `webgl-verified/` et `gpu-final-all/`.
- Logs de build/tests/React Doctor : `output/hair-skull-build.log`, `output/hair-skull-tests-final.log`, `output/hair-skull-react-doctor.json`.

![Crânes étroit, neutre et large](/Volumes/Dev/Code/Makeup_Lab_3D/output/hair-skull-proof/gpu-verified/bob-curly-cranes.png)

![Reflets brun et blond, v11 puis v12](/Volumes/Dev/Code/Makeup_Lab_3D/output/hair-skull-proof/gpu-verified/reflets.png)
