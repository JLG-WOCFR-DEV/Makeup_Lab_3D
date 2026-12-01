# Lot 6 — Exemples rejouables régénérés sur les recettes draft17 — 1er décembre 2026

Demande : vérifier si les exemples rejouables des styles (`apps/web-studio/src/assets/style-examples/*.look.json`, ouverts par `?step=styles&example=<id>`) sont antérieurs aux recettes actuelles, les régénérer si c'est le cas, puis contrôler les règles, le rejeu par chapitres et la cohérence `STYLE_EXAMPLES` ↔ `LOOK_STYLES`.

## Constat

Les six journaux dataient du 16 au 22 novembre, soit des recettes draft6 à draft9. Le dernier commit qui les touchait est `8f40506` (draft14, 24 novembre), et il ne modifiait que le smoky. Les recettes sont en `look-templates-draft-17` (`c6b320d`, 28 novembre). Entre-temps se sont ajoutés le contour espresso visible (draft12), les sept chemins de lèvres (draft13), le mascara v2 en zigzag et le profil racine → pointe (draft15, MakeupLook v0.22) et l'adaptation à la forme des yeux (draft16-17). Les anciens exemples ne montraient donc pas les styles actuels.

## Régénération

- Pilote `scripts/look-templates-drive.mjs`, recettes draft17, lancé une seule fois en séquentiel (un Chrome par style) sur le bundle figé `scripts/build-look-templates-proof.mjs` reconstruit juste avant. Le bundle était servi par Portly (127.0.0.1:5461) dans un profil Chrome for Testing vierge sans écran, avec le visage Neutre, la carnation « moyenne » et les yeux « dégagés » (aucune adaptation de forme). Le moteur était WebGPU compute. Rapport et captures : `output/lot6-exemples/`.
- 99 étapes sur 99 avec geste. Aucun refus de capacité, aucune étape vide, aucune erreur.

| Style | Ancien exemple | Nouvel exemple | Calques | Produits | Cellules |
| --- | --- | --- | ---: | ---: | ---: |
| Clean girl | 48 gestes, v0.18 | 46 gestes, v0.22 | 23 | 9 | 2 135 267 |
| Smoky classique | 208 gestes, v0.21 | 145 gestes, v0.22 | 19 | 9 | 1 746 157 |
| Old Hollywood | 129 gestes, v0.18 | 153 gestes, v0.22 | 39 | 13 | 3 763 363 |
| Latte | 56 gestes, v0.18 | 58 gestes, v0.22 | 24 | 12 | 2 300 421 |
| Soft glam | 156 gestes, v0.18 | 177 gestes, v0.22 | 36 | 14 | 3 501 661 |
| Douyin | 172 gestes, v0.18 | 200 gestes, v0.21 | 33 | 11 | 3 245 270 |

Les styles qui ont une étape de mascara passent en v0.22 (`mascara-profile-v1`, version déjà existante). Douyin n'en a pas, car il utilise des faux cils de rendu : il reste en v0.21. Aucune nouvelle version de MakeupLook n'a été introduite. Old Hollywood et Soft glam restent sous la capacité v0.15 (4 000 000 de cellules).

## Contrôles

- **Règles des recettes** : `tests/makeup-rules.test.ts` passe. Avec `tests/carnation-advice.test.ts` (chapitres et préfixes des six exemples), `tests/zone-outlines.test.ts` (`STYLE_EXAMPLES` ↔ `LOOK_STYLES`, identifiants, libellés et cils du Douyin) et `tests/novice-help.test.ts`, on obtient 30 tests sur 30.
- **Règles de couleur mesurées au rendu** (`scripts/makeup-color-rules.mjs output/lot6-exemples/report.json`) : 144 contrôles, 4 écarts, **aucun obligatoire** :
  - `joues.enlumineur-localise` (conseil) sur Clean girl, Latte et Soft glam : +0,0 à +0,1 L\*. L'écart était déjà connu et documenté (`2026-11-30-lot5-enlumineur-rapport.md`) : il dépend du dosage des recettes ;
  - `nettete.bords-fondus` (conseil) sur Soft glam yeux ouverts : 9,3 % de bords durs pour un seuil de 8 %, contre 5,7 % yeux fermés. C'est le trait ailé net de la recette. Deux runs du pilote diffèrent déjà au pixel, à cause de l'horloge réelle.

  Les obligatoires passent, dont `teint.contour-visible` (Old Hollywood −5,7 L\*, Soft glam −5,8 L\*), `couleur.transition-plus-foncee` et `yeux.degrade-monotone` (smoky 14,1 → 0,2).
- **Rejeu chapitre par chapitre** (`style-replay-v1`). `scripts/style-examples-compare.mjs` (nouveau) ouvre chaque nouvel exemple et parcourt tous ses chapitres. Le nombre de gestes croît à chaque chapitre et le dernier rend le journal complet, sans erreur de page :

  | Style | Gestes à chaque chapitre |
  | --- | --- |
  | Clean girl | 4 · 22 · 34 · 46 |
  | Smoky | 121 · 133 · 145 |
  | Old Hollywood | 14 · 41 · 47 · 53 · 103 · 127 · 153 |
  | Latte | 8 · 25 · 31 · 43 · 58 |
  | Soft glam | 35 · 56 · 133 · 157 · 177 |
  | Douyin | 36 · 46 · 76 · 86 · 98 · 102 · 165 · 167 · 171 · 200 |

  `scripts/lot5-guidance-drive.mjs` sur Soft glam : « Recommencer » ramène à 0 geste, « Suivante » donne 35, 56 puis 133, « Précédente » revient à 56. La reprise depuis le checkpoint du chapitre déjà visité rejoue 0 geste au lieu de 56 et donne des champs **identiques au bit près** au rejeu complet.
- **Ouverture, retouche et export** : `scripts/style-examples-drive.mjs` passe sur bureau (1 440 × 900) et sur mobile tactile (390 × 844). Les six exemples s'ouvrent dans un nouvel onglet avec le bon nombre de gestes (ouverture en 7 à 14 s sous la charge ci-dessous). Avant/après fonctionne. Sur Clean girl, annuler et rétablir sont suivis d'une retouche et de l'export `.makeup`. L'étude d'origine reste à 0 geste. Deux corrections du pilote, qui ne changent pas l'application :
  - il attend les liens du panneau Styles, chargé à la demande, avant de les compter. Sous charge, le comptage immédiat donnait 0 ;
  - sur mobile, la carte « Rejouer » (lot 5) recouvre le visage là où le pilote tape. Il la masque donc avant la retouche. Sur 390 px, cette carte couvre le haut du visage tant qu'on ne la masque pas : c'est une remarque d'ergonomie pour l'équipe interface.
- **Charge du Mac** : 4 à 57 pendant la régénération (le pilote caméra tournait en parallèle à la fin), puis 370 à 590 pendant les contrôles (compilations Rust et autres sessions). Les durées d'ouverture ne qualifient rien.

## Écarts visuels (face, `output/lot6-exemples/comparaison/*-avant-apres.png`)

- **Clean girl** : blush rosé nettement plus discret (ΔE99 3,4, à peine au-dessus du seuil de perception de 3). Lèvres inchangées. Mascara plus visible.
- **Smoky** : le halo noir qui montait jusqu'à la queue du sourcil a disparu. La paupière est un dégradé chocolat plus court et plus fondu (draft9 à draft14). Le smoky paraît moins charbonneux que l'ancien exemple.
- **Old Hollywood** : rouge plus vif et plus net jusqu'aux commissures (sept chemins de lèvres). Trait et sourcils comparables.
- **Latte** : paupière moins dorée, lèvres brun-rouge un peu plus claires.
- **Soft glam** : contour espresso visible au creux des joues, paupière plus rosée-mauve, trait ailé un peu plus épais. Lèvres nude rosé plus claires.
- **Douyin** : dégradé prune comparable. Le rose sous l'œil est un peu plus doux, et les lèvres montrent un dégradé baie plus marqué au centre.
- Dans tous les styles qui ont un mascara, les cils sont plus foncés et mieux séparés (goupillon v2 en zigzag). Le volume et la noirceur restent limités par le rendu des fibres, comme indiqué au lot 5.

## Liens publics et anciens exemples

- Les liens `?step=styles&example=<id>` ne changent pas. Après la prochaine publication, ils ouvriront les nouveaux journaux. Ce lot ne publie rien.
- Les anciens journaux restent lisibles : `parseLook()` accepte toujours v0.18 et v0.21. L'ancien bundle les a rouverts avec leurs nombres de gestes d'origine (comparaison ci-dessus). Leur contenu reste dans l'historique git (`b7b3c4e`) et une copie locale se trouve dans `output/lot6-exemples/anciens/`. Sur le Site, les publications conservent les fichiers hachés des versions précédentes (consigne de comparaison du manifeste) : un onglet ouvert sur une ancienne version continue de charger l'ancien journal. Ils n'ont donc pas été dupliqués dans les sources.

## Vérifications du lot 6 (caméra et exemples)

- `npx tsc --noEmit` : aucune erreur.
- `npm run build` (tsc puis build Vite de production) : réussi. Seul l'avertissement habituel sur les gros chunks apparaît.
- **Suite complète** (`npx vitest run --maxWorkers=1 --testTimeout 30000`, 51 min, charge 480 à 680) : 1 618 réussites, 23 échecs dans 9 fichiers, 298 tests ignorés. Le fichier non versionné `tests/zz-probe-lips.test.ts` n'est pas touché. Aucun échec ne vient du lot :
  - 17 échecs sont des `ENOENT` sur des fichiers ignorés par git, donc absents d'un worktree neuf : `assets-source/` (cartes de cheveux, GLB CC0) et `output/playwright/avatar-painted.look.json` ;
  - 8 échecs sont des délais dépassés (tests 30 s, crochets 10 s) dans les tests de bijoux, de fibres et d'allocation des calques, sous une charge supérieure à 600.

  Après avoir relié `assets-source/` et ce fichier au checkout principal (liens symboliques ignorés), les **9 fichiers relancés passent : 463 tests sur 463** (`--testTimeout 180000 --hookTimeout 180000` en ligne de commande, sans changer la configuration, 20 min sous une charge d'environ 690).
- Tests ciblés du lot : `tests/camera-tryon.test.ts`, `tests/photo-tryon-fingerprint.test.ts`, `tests/photo-tryon.test.ts`, `tests/carnation-advice.test.ts`, `tests/zone-outlines.test.ts`, `tests/makeup-rules.test.ts` et `tests/novice-help.test.ts` passent tous.
