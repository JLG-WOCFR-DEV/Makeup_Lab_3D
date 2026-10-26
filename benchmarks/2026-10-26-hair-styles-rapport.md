# Choix de coupes de cheveux — 26 octobre 2026

Le studio propose maintenant **15 coupes** au lieu de 3, plus « Sans cheveux ». Elles sont regroupées en Courts, Mi-longs, Longs et Attachés. Ce sont toutes des hair cards Epic MetaHuman déjà installées localement, ajustées hors ligne à MakeupNeutral. Une coupe n’est chargée que lorsqu’on la choisit. La galerie montre une vignette par coupe.

## Source et inventaire

Le dossier `Optional/Grooms/GroomAssets/Hair` de UE 5.8.4 (Core Data MetaHuman, déjà sur `/Volumes/Dev/Unreal-engine/UE_5.8`) contient 38 grooms. 34 ont des cartes et des atlas ; `Hair_S_360Waves`, `Hair_S_BaldingStubble`, `Hair_S_BuzzCut` et `Hair_S_CoilBuzzCut` n’en ont pas (rendu par mèches ou texture seulement) et sont donc écartés. Les géométries Helmet ne sont pas utilisées. Aucune coupe n’a nécessité d’achat, de téléchargement, d’appel cloud ou d’acceptation contractuelle. Référence de provenance : [licence MetaHuman](https://www.metahuman.com/license).

14 candidates ont été exportées (LOD0 et LOD1). Après rendu, 12 sont proposées. Deux sont écartées :

- `Hair_M_TwistedBraids` : sans le casque Epic, les tresses laissent le crâne presque nu entre elles ;
- `Hair_S_UpdoBuns` : visuellement trop proche du chignon déjà qualifié.

Leurs FBX restent dans `assets-source` ; `prepare-hair-cards.py` les exclut explicitement (`EXCLUDED`).

| Choix | Groupe | Source Epic (LOD0) | Triangles | Octets GLB + PNG | Hauteur (m) | Correction max. (mm) |
|---|---|---|---:|---:|---:|---:|
| Pixie | Courts | Hair_S_Pixie | 28 392 | 22 524 624 | 0,127 | 18,3 |
| Carré court ¹ | Courts | Hair_S_BobLayered | 38 413 | 12 043 461 | 0,130 | 18,0 |
| Boucles serrées | Courts | Hair_S_Coil | 31 908 | 28 107 909 | 0,126 | 13,9 |
| Tresses plaquées | Courts | Hair_S_Cornrows | 52 509 | 27 430 467 | 0,126 | 10,8 |
| Carré à frange | Mi-longs | Hair_M_BobBangs | 35 992 | 25 156 317 | 0,127 | 10,9 |
| Carré bouclé | Mi-longs | Hair_M_BobCurly | 29 944 | 27 403 038 | 0,127 | 25,2 |
| Mi-long souple ¹ | Mi-longs | Hair_M_Layered | 37 758 | 23 301 507 | −0,008 | 11,0 |
| Frange de côté | Mi-longs | Hair_M_SideSweptFringe | 26 421 | 23 771 758 | −0,009 | 10,7 |
| Long lisse | Longs | Hair_L_Straight (Group0+1) | 34 790 | 24 358 626 | 0,127 | 11,2 |
| Long à frange | Longs | Hair_L_StraightBangs (Group0+1) | 41 829 | 24 224 674 | 0,126 | 12,1 |
| Long flou relevé | Longs | Hair_L_MessyClumps (Group0+1) | 39 029 | 30 932 306 | 0,139 | 11,3 |
| Afro | Longs | Hair_L_AfroCurly | 34 995 | 30 519 810 | −0,009 | 4,6 |
| Chignon ¹ | Attachés | Hair_S_Updo (Group0+1) | 29 948 | 23 269 069 | 0,150 | 13,0 |
| Queue de cheval | Attachés | Hair_S_LowPonytail | 30 100 | 23 921 203 | 0,128 | 16,0 |
| Chignons tressés | Attachés | Hair_S_UpdoBraids (Group0+1) | 34 960 | 27 019 956 | 0,126 | 12,7 |

¹ Coupes du 24 octobre : fichiers et entrées de manifeste inchangés à l’octet (hashes comparés avant/après).

Les octets sont ceux des fichiers servis (GLB + atlas Attribute 4096² + Tangent 512²), **pas des mesures de VRAM**. Toutes les coupes restent en LOD0 : la plus lourde (Tresses plaquées, 52 509 triangles) reste du même ordre que les coupes déjà qualifiées ; LOD1 est exporté mais pas utilisé. Les 16 vignettes WebP 192² pèsent 3,4 à 9,8 ko chacune.

## Fabrication

1. **Export** — `python3 scripts/run-hair-export.py 20261026` via Portly (commandlet `UnrealEditor-Cmd`, DDC et Zen sur `/Volumes/Dev`, 129 s). `export-metahuman-hair.py` connaît désormais des lots : le lot `20261024` reste celui d’origine, le lot `20261026` écrit dans `assets-source/metahuman/hair-cards-20261026/` et `pipeline/metahuman/hair-export-20261026.json`, et refuse d’écraser un fichier existant. Toutes les cartes utilisent le layout compact `LAYOUT2`.
2. **Ajustement** — `prepare-hair-cards.py -- <racine> 20261026` dans Blender 5.2.1 isolé (`--factory-startup`). Le script est maintenant **additif** : une coupe déjà dans le manifeste est ignorée, un fichier existant n’est jamais réécrit, le manifeste est relu juste avant l’écriture. Le dégagement radial du crâne (1,5 mm, borné à 30 mm) est le même que pour le premier lot.
3. **Hauteur automatique** — les trois premières hauteurs avaient été choisies à l’œil. Pour les nouvelles, `fit_height` cherche le décalage vertical qui place le plus d’extrémités-racines de cartes dans une bande de −2 à +6 mm au-dessus du profil du crâne. Méthode `root-mode-band-v1`. Sur le premier lot, elle retrouve 0,126 pour 0,13 (carré) et −0,007 pour −0,008 (mi-long). Pour le chignon, elle donne 0,13 au lieu de 0,15 : la valeur manuelle avait été relevée de 2 cm. Les nouvelles coupes se rangent en deux familles de gabarit Epic (≈ 0,127 et ≈ −0,009 m) ; deux coupes volumineuses sont à 0,139.
4. **Vignettes** — `scripts/render-hair-thumbnails.py` (Blender, Eevee, caméra orthographique ¾ fixe, tête MakeupNeutral texturée, mêmes GLB et couverture que le studio, couleur de base du studio). Ce sont des illustrations : le matériau capillaire du studio n’est pas reproduit. Les vignettes Epic n’ont pas été exportées.
5. **Vérification** — `node scripts/verify-hair-assets.mjs` contrôle hashes, tailles, triangles, UV, tangentes et bornes glTF des 15 coupes, ainsi que la présence et l’intégrité des 16 vignettes.

## Mouvement

Chaque nouvelle coupe a ses quatre morph targets de flexion (`hair-motion.ts`, table `STYLE_MOTION` : amplitude 0,8 à 2,3 mm, masses attachées amorties à 8 %). Deux différences avec les assets du 24 octobre :

- **Sens des cartes** — sur les nouveaux grooms, toutes les cartes ne vont pas de V-min (racine) vers V-max. La part de cartes « V-min la plus proche du crâne » varie de 66 % (carré à frange) à 100 % (frange de côté). L’extrémité ancrée est donc celle qui est la plus proche du centre de la tête.
- **Cuir chevelu** — certaines cartes longent le crâne ; à mi-longueur, elles bougeaient jusqu’à 2,4 mm à moins de 3 mm de la peau. C’est aussi le cas sur les trois anciennes coupes (1,3 à 2,2 mm). Pour les nouvelles, la flexion est nulle à moins de 3 mm du profil du crâne puis augmente jusqu’à 15 mm. Le test vérifie un déplacement **exactement nul** de ces sommets.

Les morph targets de bob, waves et bun sont **identiques bit à bit** à l’implémentation précédente (comparaison directe des huit attributs par maillage). Leur glissement près du crâne reste donc une limite connue. Le déplacement total reste sous 3 mm pour toutes les coupes ; les tresses plaquées bougent à peine (0,11 mm).

## Chargement à la demande

- Au chargement de l’avatar, seul `manifest.json` est lu, puis la coupe mémorisée est préchargée. Les autres coupes sont chargées quand on les choisit.
- `HairLibrary` (dans `avatar-hair.ts`) conserve au plus **3 coupes décodées** : celle qui est affichée et les deux dernières. Un chargement déjà en cours est réutilisé. Les coupes évincées sont libérées ; la coupe visible n’est jamais évincée. Tout est libéré avec l’avatar, y compris une coupe dont le chargement se termine après la libération.
- Pendant un chargement, la coupe précédente reste affichée. Si plusieurs coupes sont demandées rapidement, seule la **dernière** est chargée ensuite. Un échec est affiché par le sélecteur et laisse la coupe précédente en place ; un échec du préchargement n’empêche pas l’avatar de s’afficher.
- Préférence `makeup-lab-hair-v1` inchangée : `bob`, `waves`, `bun` et `none` restent valides. Le choix de coupe ne fait partie ni du look, ni de `.makeup`, ni de l’étude courante.
- Parcours WebGPU : 357 à 892 ms entre la demande et l’affichage, sur serveur local avec le cache HTTP du navigateur éventuellement chaud. La taille des fichiers de l’avatar affichée dans les diagnostics passe de 26,1 Mo (sans coiffure) à 111,8 Mo au maximum avec trois coupes en cache. Ce sont des tailles de fichiers, pas des mesures de VRAM.

## Sélecteur

`HairGallery.tsx` est un panneau dépliable rendu au-dessus du panneau DialKit : il affiche la vignette et le nom de la coupe courante. Déplié, il montre une grille de vignettes par groupe de longueur (Courts, Mi-longs, Longs, Attachés).

- Les tuiles forment un seul groupe radio natif : les flèches parcourent toutes les coupes, Espace sélectionne, et le focus est visible.
- Les tuiles dépassent toujours 44 px : environ 84 × 112 px sur deux colonnes dans l’inspecteur à 1 024 px de large, une troisième colonne apparaissant si l’inspecteur s’élargit.
- Pendant un chargement, un indicateur tourne sur la tuile et un message `role="status"` s’affiche. L’indicateur est figé si l’utilisateur demande moins d’animations.
- Les touches tapées dans la galerie n’atteignent pas les raccourcis du studio. Les contrôles sont désactivés quand le studio n’est pas prêt.
- Le sélecteur DialKit « Coiffure » est retiré. Le dossier DialKit « Cheveux » ne garde que « Animer les mèches ». Aucun `persist` DialKit n’est utilisé.

## Vérifications

- `npm run build` réussi (avertissement de taille de bundle Vite inchangé). `npm test -- --maxWorkers=1` : **159 tests / 20 fichiers réussis** via Portly. Le test historique `brush-transfer` lit un fixture ignoré par git (`output/playwright/avatar-painted.look.json`), copié depuis la copie principale dans le worktree.
- `tests/avatar-surface.test.ts`, pour chacune des 15 coupes sur le vrai GLB et son masque de couverture : quatre régions faciales atteintes par rayon, cheveux exclus du maquillage, crâne hors atlas, UV0/UV1 intacts. Pour les tresses plaquées, un rayon au sommet peut atteindre le cuir chevelu entre les rangs ; il reste hors de l’atlas de maquillage.
- `tests/hair-motion.test.ts`, pour les 15 coupes : aucun sommet sous le profil du crâne au repos (au-dessus de 1,60 m), sommets ancrés immobiles, sommets du cuir chevelu immobiles (nouvelles coupes), déplacement inférieur à 3 mm, bornes de culling valides, UV et positions de repos intacts.
- `tests/hair-library.test.ts` : LRU, déduplication, dernière demande gagnante, coupe visible conservée pendant le chargement, erreur signalée, libération avec l’avatar (y compris un chargement tardif), anciennes préférences valides.
- `scripts/hair-proof.html` dans le navigateur intégré, sur le serveur Portly du worktree (`studio-coupes`, port 3014, origine distincte du studio de l’utilisateur) : 15 coupes et « Sans cheveux », de face, deux vues ¾ et **deux profils vrais**. Le JSON du look et les SHA256 des deux buffers Float32 sont identiques du début à la fin, l’aller-retour canonique/MetaHuman fonctionne, et rien n’est écrit dans le stockage. Rapports `2026-10-26-hair-styles-{gpu,webgl}.json` : WebGPU (peinture par calcul WebGPU) et WebGL2 (peinture de référence CPU), tous deux réussis. Inspection visuelle des 75 captures WebGPU : aucune racine ne traverse le crâne, aucun trou d’implantation visible hormis les raies voulues des tresses plaquées. Les captures WebGL2 n’ont été inspectées que partiellement, car le panneau du navigateur était masqué ; la géométrie est la même, seul le moteur de rendu change.
- Studio réel (MetaHuman, WebGPU, port 3014) : clic sur une tuile → indicateur, message « Chargement de « Long lisse »… », puis affichage ; préférence `makeup-lab-hair-v1` écrite, puis retirée après l’essai. Flèche droite → coupe suivante, focus visible ; « R » tapé dans la galerie ne change pas d’outil. À 375 px : aucun débordement horizontal, tuiles d’au moins 77 × 105 px, résumé de 52 px.
- Non rejoué : `scripts/hair-motion-proof.html`, qui couvre maintenant toutes les coupes, compare des pixels animés et demande un panneau visible. Il a été vérifié par `tsc` seulement. Les propriétés de mouvement sont couvertes par les tests ci-dessus.

## Limites

- Les hauteurs et dégagements sont spécifiques à MakeupNeutral. La forme locale du visage (`local-face-shape-v1`) ne déforme pas les coiffures, comme avant.
- Le glissement des anciennes coupes près du crâne (≤ 2,2 mm) est conservé tel quel pour ne pas modifier des morph targets qualifiés. L’aligner sur les nouvelles exigerait un nouveau rapport de mouvement.
- Pas de casque ni de texture de cuir chevelu Epic : les coupes clairsemées laissent voir la peau (raies des tresses plaquées, dessus du « Long flou relevé »).
- Vignettes rendues par Blender avec un matériau simple : elles ne suivront pas automatiquement le futur matériau `hair-shading-v1`. Il suffit de relancer `render-hair-thumbnails.py` après avoir supprimé les anciennes vignettes.
- Pas de profilage 1080p ni de mesure GPU/VRAM ; le P0 n’est pas déclaré complet.
