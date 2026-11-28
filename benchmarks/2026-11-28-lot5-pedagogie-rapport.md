# Lot 5.1 — Rejeu pas à pas des styles, conseiller carnation et coaching — 28 novembre 2026

Demande : `ROADMAP_2026-11-28.md`, L5.1. Ce lot ajoute trois guides d'interface. Aucun ne modifie le MakeupLook, le format `.makeup`, les solveurs, les shaders ni les recettes (`look-templates.json` est inchangé).

## Rejeu pas à pas d'un exemple (`style-replay-v1`)

- `style-replay.ts` : `replayChapters(look)` regroupe les gestes consécutifs d'une même étape du parcours (`makeupStepOf` du produit du calque). `lookPrefix(look, n)` réduit le journal à ses `n` premiers gestes : les nettoyages restent ancrés sur un geste conservé, les événements d'étalement sont tronqués et l'horloge du look est ramenée à l'instant où le geste suivant commence. On obtient l'état que traverse le rejeu complet à cet endroit. Le résultat passe par `parseLook()`. Les points de contrôle sont retirés : le rejeu les reconstruit.
- `StyleReplay.tsx` (chargé à la demande) : carte non modale dans l'onglet d'un exemple (`?example=`). On y trouve les étapes du style en pastilles, « Recommencer », « Précédente », « Suivante » et l'explication de l'étape tirée du tutoriel correspondant. Chaque position recharge le préfixe par le chemin d'ouverture habituel (`withProjectIO` + `loadProject`), puis ouvre l'étape du parcours concernée. Le panneau de droite montre alors les produits de cette étape.
- Rien n'est ajouté au journal. Si l'on retouche au milieu du rejeu, la position suivante repart de l'exemple, comme l'annonce la carte.

Vérifié :

- `tests/carnation-advice.test.ts` : sur les six exemples, les chapitres sont contigus et couvrent tout le journal, deux chapitres voisins ont des étapes différentes, et chaque préfixe garde les gestes et les calques attendus. Le préfixe complet est égal au look ; le préfixe vide n'a aucun geste.
- `scripts/lot5-guidance-drive.mjs` (bundle figé, Chrome for Testing, profil jetable) : soft glam, cinq chapitres (Teint, Sculpter, Yeux, Mascara, Lèvres). Recommencer donne 0 geste, puis Suivante donne 35, 48 et 125 gestes, puis Précédente revient à 48. Aucune erreur de console. Capture : `output/lot5-guidance/rejeu-etape-3.png`.

## Conseiller carnation (`carnation-advice-v1`)

- `carnation-advice.ts` : copie légère (2 Ko) de la table `carnations` des recettes. Le panneau de collections fait partie du démarrage et ne doit pas charger `look-templates.json` (71 Ko). Le test vérifie l'égalité exacte avec la table des recettes.
- `shadeFit(id, carnation)` : une teinte est « adaptée » si la table la propose pour cette carnation, ou si elle n'est remplacée que pour d'autres. Elle est « prévue pour une autre carnation » si la table la remplace ici, ou si elle n'est proposée qu'à d'autres. Les teintes absentes de la table n'ont pas d'avis.
- Nuancier (`ProductCollections.tsx`) : badge « adapté » ou « autre peau » sous le nom de la teinte, avec un texte complet pour les lecteurs d'écran. Le choix détaillé indique aussi « Adapté à ce visage (peau …) » ou « Prévu pour une autre carnation … : préférez … ». Les cibles restent à 44 px.
- Bilan optionnel dans Styles (« Bilan des teintes de ma trousse ») : il liste les produits de l'étude prévus pour une autre carnation, avec la teinte suggérée. La carte rappelle qu'il s'agit d'un repère d'étalonnage du rendu, pas d'une mesure de la peau.

Vérifié : sur Asha (peau foncée), une teinte est adaptée et trois sont signalées « autre peau » sur la première page des fonds de teint, avec le conseil « préférez Fond de teint · cacao ». Sur Zuri, le bilan signale « Blush · rose boisé → préférez Blush · prune profonde ».

Limite : le bilan juge le **choix des teintes**, pas le rendu. Une règle CIELAB mesurée dans le navigateur (relecture des pixels de la pommette maquillée) reste à faire : les règles mesurées tournent aujourd'hui dans `scripts/makeup-color-rules.mjs`, hors de l'application.

## Coaching guidé (`coach-goals-v1`)

- `coach-goals.ts` : un objectif par étape de maquillage (Teint, Sculpter, Crayon & gel, Yeux, Mascara, Lèvres), avec une vue, des régions et un conseil tiré de `knowledge/maquillage/`. `strokeMeetsGoal()` valide un nouveau geste qui n'efface pas, fait avec un produit de l'étape et posé dans une des régions.
- `CoachCard.tsx` (chargé à la demande) : un bouton non modal en bas à gauche de la scène, présent seulement à une étape de maquillage avec un produit prêt. L'ouverture cadre la zone et affiche les pointillés du produit **sans réécrire la préférence** : ils reviennent à leur état précédent à la fermeture ou au changement d'étape. Le premier geste réussi affiche « Geste réussi ». Le coaching ne dépose jamais rien lui-même.

Vérifié : à l'étape Teint, les pointillés passent de `off` à `product` à l'ouverture. Un vrai glisser sur la joue donne 2 gestes et le statut « Geste réussi » ; à la fermeture, les pointillés reviennent à `off`. Capture : `output/lot5-guidance/coaching.png`.

## Constat annexe

Dans le bundle figé de `perf-qualification.vite.config.mjs`, le rail d'étapes s'affiche sans mise en page à 1 440 px, sur la référence `7b56093` comme sur ce lot (`output/lot5-guidance/ref-ex.png`). Ce défaut est antérieur à ce lot et n'a pas été corrigé ici.

## Laissé ouvert

- Règles de bilan mesurées sur le rendu, dans le navigateur.
- Coaching à plusieurs objectifs par étape (contour puis estompe, par exemple) et contrôle de la direction du geste.
- Le rejeu recharge tout le préfixe à chaque position. Le cache de checkpoints ne sert pas entre deux positions, car chaque chargement efface l'historique. Sur le smoky (208 gestes), un saut vers la fin rejoue tout.
