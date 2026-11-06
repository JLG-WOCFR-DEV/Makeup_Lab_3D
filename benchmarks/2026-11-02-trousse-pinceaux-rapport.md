# Trousse complétée et première palette de pinceaux 3D — 2 novembre 2026

Demande : ajouter les produits manquants, proposer des améliorations des zones
de pose et disposer d’une première palette utilisable avec modèles 3D
manipulables, sélection du pinceau et réglages adaptés.

## Produits livrés

Le catalogue passe de **44 à 60 produits**. Les 44 entrées antérieures et la
trousse par défaut sont conservées à l’identique. Les ajouts utilisent les
familles crème et poudre déjà qualifiées ; aucun solveur ni format ne change.

| Ajout | Options |
|---|---|
| Fond de teint | Olive moyen, cacao, espresso |
| Correction couleur | Vert doux, lavande, orange |
| Anticernes | Beige moyen, ambré profond |
| Poudres | Compacte beige neutre, libre banane |
| Contouring poudre | Taupe froid |
| Eyeliner crème | Noir, brun |
| Lèvres | Crayon brun, rouge cacao mat |
| Blush crème | Baie |

La routine propose maintenant **29 étapes, dont 24 peignables**, et 61 cartes
de produits (le champagne est proposé à deux étapes). Correction couleur,
poudre compacte, contouring poudre et eyeliner ont leurs étapes et diamètres
de départ. Les teintes et paramètres sont des choix normalisés non calibrés.

Les cinq étapes précédemment indisponibles restent annoncées comme telles :
crayon sourcils, gel sourcils, mascara, faux cils et spray fixateur. Les rendre
effectives nécessite respectivement des zones et/ou des modèles de matière
ou de géométrie dédiés. Les ajouts de cette livraison ne simulent pas ces effets.

Limites conservées : **6 produits, dont 3 produits touchant le teint**, par
étude ; changement de trousse sur étude vide uniquement. Le maquillage complet
des 24 étapes ne tient donc toujours pas dans une seule étude. Lever cette
limite demande de qualifier allocation des calques, checkpoints et mémoire.

## Palette livrée

Accès : **La trousse → Pinceaux 3D**.

- Dix applicateurs utilisables : poudre, kabuki, biseauté, éventail, correcteur,
  plat paupière, estompe yeux, liner fin, lèvres et éponge.
- Goupillon inspectable en 3D, avec application désactivée : les poils ne sont
  pas encore peignables.
- Modèles procéduraux originaux : manche laqué, virole métallique, bagues,
  faisceaux de 620 fibres en quatre segments (420 pour le goupillon), éponge
  volumique. Aucun téléchargement d’asset.
- Rotation au pointeur, zoom à la molette, boutons dédiés, flèches et +/− au
  clavier ; Début recentre. Pas de rotation automatique.
- Fiche d’usage par outil et conseil selon le produit actif. Les familles
  incompatibles restent inspectables ; l’application est alors désactivée.
- Réglages DialKit : diamètre UV, pression souris, débit et charge à la
  prochaine recharge. Le bouton d’application transmet ces valeurs aux options
  existantes ; il ne recharge pas automatiquement la réserve.
- Réglages mémorisés par outil sous `makeup-lab.brush-palette.v1`, avec validation
  stricte des quatre champs numériques. Aucun `persist` DialKit, aucune
  écriture dans IndexedDB ni dans le projet.
- Les `Slider` contrôlés de DialKit évitent de créer un second panneau global
  dans les réglages de rendu. Aucun changement de `RenderDials` ou de l’inspecteur.
- Aperçu chargé à la demande dans un contexte WebGL2 distinct ; rendu sur
  interaction ou redimensionnement uniquement. Géométries, matériaux,
  environnement, contrôles et contexte sont libérés à la fermeture.
- Dialogue natif, Échap et retour du focus, cibles nouvelles ≥44 px ; repli
  textuel si l’aperçu 3D échoue.

**Limite explicite dans la palette : l’empreinte du solveur reste circulaire.**
La forme visible du biseau, de l’éventail ou de l’éponge n’est pas encore un
modèle de contact. Le nom du pinceau reste une préférence d’interface ; les
valeurs effectives utiles au rejeu continuent de vivre dans les gestes.
Le pas du curseur de rayon principal passe de 0,002 à 0,001 pour représenter
exactement les rayons historiques et ceux des préréglages (ex. 0,035).

## Zones : propositions de développement, non implémentées dans ce lot

Le masque actuel possède sept régions : deux joues, deux lèvres, deux
paupières et le teint. Le **front, le nez, le menton et la peau de l’arc de
Cupidon** appartiennent déjà au teint. Leur accès dépend du produit choisi,
et la projection MetaHuman frontale reste expérimentale.

| Priorité | Zone ou amélioration | Résultat recherché et contrainte |
|---|---|---|
| 1 | Sous-zones de guidage | Distinguer front central, tempes, pommettes, creux des joues, arête/pointe/ailes du nez, menton et mâchoire ; afficher un nom précis au survol sans changer les codes historiques. |
| 1 | Zone T, points de lumière | Sélections groupées utiles pour matifier ou illuminer. Guides désactivables, zoom sur la zone et conseil produit/pinceau. |
| 1 | Pose libre ou guidée | Proposer un guidage visuel d’abord. Une limitation qui modifie réellement le dépôt doit être enregistrée et rejouée, pas appliquée uniquement dans l’interface. |
| 1 | Œil détaillé | Séparer pour le guidage paupière mobile, pli, arcade, coins interne/externe et peau sous l’œil. Garder globe, muqueuse et intérieur de l’œil exclus. Qualifier les cinq visages et les morphologies extrêmes. |
| 2 | Arc de Cupidon et contour | Distinguer la lèvre du relief de peau au-dessus ; highlighter sur la peau, crayon sur la lèvre. Le débord volontaire du crayon nécessiterait une extension explicite, jamais une modification rétroactive. |
| 2 | Sourcils | Zone cutanée pour le dessin, puis fibres séparées pour gel et brossage. Nouveau masque/look pour les dépôts, avec préservation des anciens formats. |
| 2 | Cou, jonction mâchoire, décolleté | Ajouter un mapping canonique dédié avec raccord contrôlé à la mâchoire. Ne pas étirer l’actuelle projection frontale sur le cou. Qualifier chaque avatar et le bilan de matière aux raccords. |
| 3 | Duvet | Le duvet est une couche de poils fins répartis sur plusieurs zones. Le rendu actuel en donne une approximation par `sheen`. Proposer densité, longueur et direction pour l’affichage, puis un modèle distinct d’accumulation de poudre sur les fibres. |

Pour le pinceau suivant cette première palette : empreinte elliptique orientée,
biseau et éventail, inclinaison du stylet, déformation de touffe et vrais
tapotements pour l’éponge. Ces paramètres changeraient les dépôts : nouveau
modèle versionné, données enregistrées par geste, parité CPU/GPU, bilan de
matière et inclusion dans les clés de checkpoints avant activation.
La réserve individuelle par pinceau et les mélanges entre outils ne sont pas
introduits : `finite-brush-v1` et `brush-pickup-v1` gardent leur réserve par produit.

## Vérifications

- TypeScript et build réussis via Portly. Suite ciblée finale : catalogue,
  routine, pigments et pinceaux (18 tests). Le test catalogue dépose et rejoue
  chacun des 60 produits ; régions et formats existants sont conservés.
- Les 16 nouveaux produits ont un écart maximal de **1/255** entre composition
  alpha et `pigment-km-v1` dans le test existant. Aucune borne historique élargie.
- Tests pinceaux : recommandation compatible pour chaque produit, goupillon
  non applicable, préférences invalides refusées, onze géométries finies,
  libération des ressources. Aucun changement des constantes du solveur.
- Suite complète : **278 réussites / 6 échecs**, 29 fichiers réussis et 2 en
  échec. Les échecs sont dans les fichiers non suivis déjà présents au début :
  cinq assertions anatomiques Aoi/Lani/Zuri dans `anatomy.test.ts` et la variable
  `PROBE_OUT` absente de `zz-probe-lips.test.ts`. Ils n’ont été ni modifiés ni
  exclus. Job Portly `tmp_61d889d4`.
- React Doctor local 0.9.14 : scan explicite des quatre nouveaux fichiers TS/TSX,
  **0 erreur / 0 avertissement**, sans API de score ni analyse réseau des
  dépendances. Le scan du projet suivi conserve sept avertissements existants.
  Le scan ciblé est nécessaire car le scan global omettait les fichiers non suivis.
- Navigateur, studio réel : palette ouverte, rotation, diamètre au clavier
  70→72, application au studio (rayon 0,036, pression 50 %, débit 0,7,
  charge 60 %), réouverture à 72. Goupillon désactivé. Les **32 gestes** de
  l’étude et le temps de matière affiché restent inchangés ; aucun geste peint,
  aucun Enregistrer et aucun changement de trousse appliqué.
- Catalogue réel : 29 étapes, 5 à venir, 61 cartes ; nouveaux produits visibles ;
  application de la trousse désactivée sur l’étude existante.
- Captures bureau 1280×720 et mobile 375×812 dans `output/brush-palette/`.
  Pas de débordement horizontal mobile, cibles nouvelles mesurées à 44 px
  minimum. Recouvrement initial de la tête du pinceau par les commandes mobile
  corrigé ; revue indépendante du correctif : **ship**. Revue documentaire :
  extension cohérente avec les tokens et séparation rendu/look préservée.
- Aucun commit ni push. Les modifications parallèles aux yeux, à l’éclairage,
  à l’anatomie et à leurs rapports restent intactes. Le P0 reste incomplet.

Référence de vocabulaire et d’usages : la gamme de [pinceaux MAC](https://www.maccosmetics.com.au/products/13802/all-brushes)
distingue notamment poudre, fond de teint, estompe et embout biseauté. Les modèles
3D et préréglages de cette livraison sont génériques et originaux, sans
reproduction d’assets de marque ni calibration revendiquée.
