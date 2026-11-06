# Crayon et gel sourcils — 2 novembre 2026

## Résultat

Les étapes « Crayon sourcils » et « Gel sourcils » de Composer la trousse sont actives. Quatre crayons mats (taupe, brun, brun foncé, noir doux) et un gel transparent sont ajoutés. La sélection installe la mine ou le goupillon, y compris après import, restauration ou raccourci clavier. La palette présente aussi un véritable modèle de crayon, avec bois et mine. Les réglages du contact restent orientables.

Le crayon dépose sur la peau entre les poils. Le gel transparent lisse les reflets et assombrit légèrement les fibres là où il est posé. Il ne déplace pas les poils. Le dépôt, la gomme et l’estompe utilisent les solveurs existants ; les gestes et champs sont sauvegardés avec le look.

Le contrat est [BROW_COSMETICS_MODEL.md](../BROW_COSMETICS_MODEL.md) : `brow-cosmetics-v1`, MakeupLook v0.9, masque `p1-regions-v3`, densité `atlas-density-v2`. Les quatre crayons restent des crèmes ; le gel reste transparent. Aucune modification des constantes matière historiques ni des assets Epic. Aucune migration automatique de l’étude ouverte.

## Vérifications dans les vrais moteurs

Le harness `scripts/brow-cosmetics-proof.html`, construit par `scripts/build-brow-cosmetics-proof.mjs`, est servi statiquement sans HMR. Il utilise une étude synthétique de douze gestes et n’accède pas à IndexedDB. Les [mesures](2026-11-02-crayon-gel-sourcils-mesures.json) conservent dates et résultats.

| Contrôle | WebGPU compute | CPU sur WebGPU | CPU sur WebGL2 |
| --- | --- | --- | --- |
| Crayon visible, écart maximal en octets | 70 | 66 | 66 |
| Gel visible, écart maximal en octets | 21 | 21 | 26 |
| Avant identique au visage sans cosmétiques | Exact | Exact | Exact |
| Annuler/rétablir : champs et JSON | Exact | Exact | Exact |
| Réimport JSON | Réussi | Réussi | Réussi |
| Archive `.makeup` : champs et look | Exact | Exact | Exact |
| Changement de style, forme et avatar | Champs/gestes inchangés | Champs/gestes inchangés | Champs/gestes inchangés |
| Deux vrais gestes pointeur, matière crayon et gel > 0 | Réussi | Réussi | Réussi |
| Erreurs moteur | Aucune | Aucune | Aucune |

La comparaison des solveurs à 128² donne un écart maximal de champs de `8,83 × 10⁻⁶` et **0/255** sur la couverture du gel. Le Studio utilise son atlas 1024² et ses tuiles sourcils 2048². Ces résultats ne constituent pas un profilage 1080p ni une calibration physique.

La composition CPU avec gel laisse couleur, rugosité, transmittance et influences de peau exactement inchangées. Sa couverture ne dépend que de quantité historique + liant ; ni le véhicule ni le canal véhicule + matière libérée ne la modifient. Visibilité et opacité des calques sont couvertes par les tests.

## Mapping

`BrowMapping` projette les cartes sur les triangles neutres de peau et interpole UV1 avec une seule inversion de V. Il crée `browCanonicalUV`, sans toucher aux UV0 Epic. La préparation précède le premier chargement des cartes ou la première morphologie. Les styles chargés ultérieurement réutilisent ce repère neutre.

Les trente fits (six styles × cinq visages) ont une distance maximale de **2,50004 mm** à la peau, cohérente avec leur ajustement local. Les UV restent identiques après déformation de la peau. La bande couvre **96,9 %** de l’aire visible pondérée par l’alpha du style Naturels ; selon les autres styles, **70,7–93,8 %**. Les extrémités hors bande ne sont pas enduites. Le mapping frontal reste expérimental.

## Application et étude courante

L’interface principale a affiché les cinq produits dans sa section Sourcils. L’étude enregistrée a été restaurée avec **32 gestes**, toujours présente après inspection ; aucun geste, effacement ou enregistrement n’y a été effectué. Le choix d’une nouvelle trousse reste limité à une étude vide.

La version figée de qualification évite les rechargements provoqués par les travaux simultanés sur les autres surfaces. Une seconde compilation a incorporé leurs nouveaux raccordements et a été recontrôlée. Les captures sont dans `output/brow-cosmetics-v1/` ; `gpu-brow-cosmetics-shot-2.png` montre crayon et gel sur le neutre.

## Tests et limites de la validation globale

Build du studio réussi via Portly. React Doctor local sur les onze fichiers d’interface et de rendu concernés : **0 erreur, 2 avertissements** (complexité de App et chargement volontairement séquentiel du contrôleur de sourcils). Aucun appel à son API de score.

La première suite complète dans le dossier partagé a donné **334 réussites et 13 échecs**. Elle a incorporé des changements simultanés du catalogue, du mascara et des surfaces v0.10. Le journal exact est `output/brow-cosmetics-v1/full-suite.log`. Les échecs comprennent cinq critères anatomiques sur Aoi/Lani/Zuri, deux délais sur les frontières et une sonde de lèvres, ainsi que des tests de catalogue/routine/applicateurs dont les hypothèses étaient dépassées par ces ajouts. Les contrôles sourcils ont été repris séparément après correction de leurs hypothèses ; le résultat final ciblé est consigné ci-dessous. La suite globale n’est pas présentée comme entièrement verte.

Contrôles ciblés validés, en plusieurs exécutions : **60 tests** de contrats sourcils, matériau gel, mapping, chargement, contrôleur, palette, régions, densité, contacts et cache. Le test des trente fits et la mesure alpha sont répartis par visage/style pour conserver leurs assertions sous le délai existant de cinq secondes. Les onze cas de mapping passent ; aucune tolérance ni aucun timeout n’a été augmenté. Les contrôles génériques du projet ont eu des dépassements intermittents (film v0.4 puis réserve v0.5) dans les reprises ciblées ; les trois essais navigateur v0.9 conservent indépendamment leurs vérifications d’archive exactes.

Les tests des pigments prennent désormais le masque du look : **73/73 réussis**, dont les quatre crayons à **1/255** d’écart entre alpha et Kubelka–Munk (borne 4/255 conservée). Les produits sont des cas séparés, avec un cache des masques. Les revêtements de fibres sont exclus de cette comparaison spécifique à la peau. Contrôle final TypeScript réussi.

Le gel reste une approximation optique sans fixation mécanique, direction de brossage enregistrée ou groom Unreal. Les styles et couleurs de base restent des préférences de rendu ; les cosmétiques seuls appartiennent au projet portable. Les modèles matière, checkpoints et trousses historiques sont conservés.
