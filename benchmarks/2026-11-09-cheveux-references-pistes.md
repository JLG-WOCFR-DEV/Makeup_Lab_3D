# Cheveux : analyse des références et pistes — 9 novembre 2026

Analyse demandée par l’utilisateur : améliorer le rendu des cheveux, jugé moyen, et enrichir la bibliothèque de coupes. Aucun code, asset ou préférence n’a été modifié. Les captures du studio utilisées sont celles des bancs du 4 novembre (`output/hair-plugin-comparison/final/`, `output/hair-skull-proof/library-final/`, `hair-shading-v11`/`v12`) ; aucun nouveau rendu n’a été lancé.

## Références fournies

| Référence | Technique | Ce qu’elle apporte |
| --- | --- | --- |
| [Blender, Principled Hair BSDF](https://docs.blender.org/manual/fr/dev/render/shader_nodes/shader/hair_principled.html) | Chiang 2016 et Huang 2022 (Cycles) | Paramétrage Mélanine / Rousseur / Teinte, variation par brin (Random Color, Random Roughness), IOR 1,55, Offset de cuticule, modèle **elliptique** avec rapport d’axes conseillé selon le type de cheveu : 0,8–1 asiatique, 0,65–0,9 caucasien, 0,5–0,65 africain. |
| [Basement Co., « Make Custom MetaHuman Hair »](https://www.youtube.com/watch?v=KzwgXoc1hA8) | UE ↔ Blender | Chaîne : extraction de la tête MetaHuman, cuir chevelu séparé, courbes de cheveux et modificateurs dans Blender, export Alembic, import comme groom UE. |
| Yelzkizi / PixelHair : [Braided Bun](https://www.artstation.com/artwork/Xg3WEn), [afro bun](https://www.artstation.com/artwork/4Nelxk), [curly weave](https://www.artstation.com/artwork/dyorve), [double bun](https://www.artstation.com/artwork/kN32V0), [bob afro](https://www.artstation.com/artwork/mAnrmY), [dreads](https://www.artstation.com/artwork/n09g66), [female dreads](https://www.artstation.com/artwork/4NvXOq) | Grooms en mèches Blender/Cycles, vendus pour Blender et UE | Cheveux texturés : tresses plaquées vers un chignon, afro puffs, locs, weave bouclé. La silhouette est faite de frisottis denses ; raies du cuir chevelu lisibles. Bibliothèque commerciale. |
| [Xandra, Ashley](https://www.artstation.com/artwork/mzGw2Z) | Personnage temps réel à cartes | Long blond en couches de mèches : la référence la plus proche de notre technique. |
| [Amr Rezk, Creation Module](https://www.artstation.com/artwork/gwgg0m) | Modificateurs Geometry Nodes | Génération et coiffage de cartes de cheveux non destructifs directement dans Blender. |
| [Bryan Soegondo, Monroe](https://www.artstation.com/artwork/4Nbrw4) | XGen, Arnold | Ondulations rétro très structurées, regroupement de mèches marqué, blond lumineux. |
| [Mikael Andersson, Alchemist](https://www.artstation.com/artwork/Rn1XYy) | Particules et cheveux Geometry Nodes, Cycles | Grandes boucles anglaises, volume sculpté par mèches. |
| [Axel St-Cyr, Anya Chalotra](https://www.artstation.com/artwork/eam83Z) | **Eevee temps réel**, cartes Hair Tool | Noir lisse : bande de reflet large et continue, raie nette, lisière propre. Prouve qu’un rendu de cartes temps réel peut atteindre ce niveau. |
| [Mariia Anikina, tutoriel](https://www.artstation.com/artwork/48RNXq) | Particules, Hair BSDF Cycles | Long ondulé teint bordeaux/rose, volume aérien. |
| [Andrew Krivulya, Emily](https://www.artstation.com/artwork/leGWa) | Ornatrix, Corona | Queue de cheval tirée : direction de pousse suivie au crâne, baby hairs, frisottis éclairés en contre-jour, halo orangé de transmission. |

Monroe et Anya sont des portraits de personnes réelles : on n’en retient que la technique.

## Écarts constatés avec le studio

Les écarts se lisent sur les coupes long lisse, carré bouclé et chignon, en vue ¾ sous Studio doux et rasante.

1. **Implantation.** Le bord frontal est net et sombre ; la raie forme une tache foncée. Les références ont une densité progressive, des cheveux courts dans le sens de pousse et la peau visible entre les racines.
2. **Reflet fragmenté.** Le reflet se casse en stries, carte par carte. Chez Anya, Emily et Mariia, une bande continue suit la courbure du crâne. Causes probables : les tangentes de l’atlas propres à chaque carte et les inclinaisons v11 par mèche et par zone (`HAIR_LOCKS.tilt`).
3. **Grain sombre** en pointillés dans la masse, au lieu de stries lisses. À vérifier : tramage de l’alpha-to-coverage et lecture de profondeur (G) de l’atlas.
4. **Halo gris** de fibres fines et régulières autour de la silhouette. Il se lit comme du bruit, pas comme des frisottis. Les références montrent peu de frisottis, mais longs, courbes et éclairés.
5. **Couleur.** Le « Brun » tire vers l’olive doré, avec une saturation uniforme. Dans `HAIR_TINTS_V10`, la phéomélanine vaut près de 70 % de l’eumélanine (0,38 / 0,55).
6. **Cartes apparentes sur les coupes attachées.** Sur le chignon, on voit une frange en pointes, le cuir chevelu à nu à la tempe et des nappes grises sur le chignon. C’est une limite des assets, qu’aucun shader ne corrige.
7. **Peu de mèches regroupées lisibles** (Monroe, Alchemist, Mariia) : les cartes Epic LOD0 sont régulières.

## Pistes de rendu, par rapport gain/coût

| # | Piste | Idée | Coût / risque |
| --- | --- | --- | --- |
| R1 | **Flux de tangentes lissé** | Mélanger une tangente basse fréquence (axe racine→pointe de la carte, lissé entre cartes voisines dans un worker au chargement) avec la tangente de l’atlas ; réduire l’inclinaison par zone. But : une bande de reflet continue (écart 2). | Faible. Nouveau modèle versionné (`hair-shading-v13`), attribut calculé au chargement comme `hairLock`, GLB intacts. Les cartes ont leurs propres buffers, pas ceux de la peau. |
| R2 | **Couleur façon Blender** | Curseurs Mélanine 0–1 et Rousseur 0–1 (correspondance de Blender `−ln(1−m)`), Teinte d’absorption pour les colorations (violet, rose, bordeaux des références), Variation couleur et Variation rugosité par mèche. Revoir le brun (moins de phéomélanine). | Faible. Préférence DialKit versionnée, hors look et projet ; garder les teintes existantes pour comparaison. |
| R3 | **Profil de fibre par coupe** | Rapport elliptique et rugosité radiale déclarés par coupe dans le manifeste (entrée additive) : 0,5–0,65 pour coils, afro et tresses, ce qui élargit le reflet et réduit TT. Corrige la limite connue « reflet trop métallique sur l’Afro noir ». | Moyen : approximation de Huang dans les lobes existants. |
| R4 | **Lisière et baby hairs** | Gradient de densité à l’implantation depuis `hair-scalp` ; quelques centaines de cheveux courts et fins dans le sens de pousse ; assombrissement des racines adouci. Remplacer le halo régulier par des frisottis moins nombreux, plus longs et courbés. | Moyen. Réutilise les tubes de `hair-fibres` ; à qualifier en face, profil et mouvement. |
| R5 | **Grain** | Comparer le motif d’échantillons de l’alpha-to-coverage, un seuil en bruit bleu par carte et le filtrage temporel sur le banc `hair-camera-proof`. | Faible à diagnostiquer. |
| R6 | **Ambiance contre-jour / rim** | Les références jugent les cheveux sous un contre-jour (halo d’Emily) ; nos 15 ambiances ont des clés frontales. Ajouter une ambiance de lookdev, utile aussi pour vérifier TT. | Très faible. Ajout dans `studio-light-v1`, sans modifier les définitions existantes. |

## Pistes de coiffures

| # | Piste | Détail | Coût / décision |
| --- | --- | --- | --- |
| C1 | **Grooms Epic déjà sur disque** | UE 5.8.4 contient 38 grooms MetaHuman, dont 34 avec cartes ; 15 sont utilisés. Candidats non exploités : `Hair_M_BobSlick`, `Hair_M_BobStraight`, `Hair_M_BobMessy`, `Hair_S_PulledBack`, `Hair_S_SlickBack`, `Hair_S_SweptUp`, `Hair_S_UpdoBuns` (deux chignons, proche de la réf. double bun), `Hair_S_Casual`, `Hair_S_Messy`, `Hair_S_CurlyFade`, `Hair_S_AfroFade`, `Hair_M_TwistedBraids` (écarté pour son crâne nu : à reprendre avec une peau du crâne peinte, comme les tresses plaquées). | Faible : chaîne additive existante (`run-hair-export.py`, `prepare-hair-cards.py`), sans achat ni appel cloud. |
| C2 | **Coupes créées dans Blender → cartes UE** | Workflow de la vidéo : cuir chevelu de MakeupNeutral, Hair Curves et nœuds de coiffage de Blender (clump, curl, frizz, braid), export Alembic, groom UE 5.8, puis plugin **HairCardGenerator**. Ce plugin est présent localement (`Engine/Plugins/Experimental/HairCardGenerator`). Il produit des cartes et un atlas au format Epic, donc compatibles avec `epic-hair-cards-v1`. Cibles : afro puffs, locs, box braids, boucles anglaises, ondulations rétro, queue tirée, long ondulé. | Moyen à élevé. Plugin expérimental, dépendances et qualité des atlas à vérifier sous 5.8.4. |
| C3 | **Cartes générées dans Blender** | Creation Module (Amr Rezk) ou Hair Tool (≈ 52 USD) : cartes et atlas sans passer par UE. Il faut convertir l’atlas vers R couverture / G profondeur / B variation et Tangent RGBA. | Moyen ; achat éventuel à décider par l’utilisateur. |
| C4 | **Bibliothèque PixelHair** | Grooms de cheveux texturés de haute qualité. Le studio livre les coupes au navigateur sous forme de GLB : il faut vérifier que la licence autorise cette redistribution avant tout achat. | Achat et licence à décider par l’utilisateur ; ensuite cartes via C2. |
| C5 | **Vraies courbes en fibres (long terme)** | Exporter les courbes Blender et en rendre 5 000 à 10 000 aux endroits clés (lisière, silhouette, frisottis), en remplacement des fibres procédurales guidées par les cartes. La démo Frostbitten tourne à environ 35 ms pour 11 400 fibres. | Élevé ; pipeline de fibres dédié. |

## Ordre recommandé

**Mise à jour du 9 novembre :** R1, R2 et R6 sont réalisés dans `hair-shading-v13` (`2026-11-09-cheveux-v13-rapport.md`) ; R5 et la partie halo/racines de R4 dans `hair-shading-v14` (`2026-11-09-cheveux-v14-rapport.md`) ; baby hairs dans `hair-shading-v15` (`2026-11-09-cheveux-v15-rapport.md`).

1. **R1 + R2 + R6** : correctifs de shader et d’ambiance, peu coûteux, les plus visibles sur toutes les coupes.
2. **C1** : 4 à 6 coupes Epic supplémentaires par la chaîne existante, à commencer par UpdoBuns, PulledBack, BobSlick et SweptUp.
3. **R4 + R3** : lisière et cheveux texturés.
4. **C2** : prototype d’une coupe Blender (afro puffs ou locs) jusqu’au studio ; il valide le pipeline avant tout achat (C3, C4).

Ces pistes viennent d’une comparaison visuelle, sans mesure de ressemblance. Chaque lot devra être qualifié sur les bancs existants (trois moteurs, pause pixel-identique, champs inchangés, coût en 1080p).
