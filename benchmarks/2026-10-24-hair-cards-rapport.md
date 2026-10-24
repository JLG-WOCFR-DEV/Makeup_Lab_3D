# Coiffures en mèches — 24 octobre 2026

Les trois volumes paramétriques sont remplacés par les véritables hair cards Epic, ajustés à MakeupNeutral : carré dégradé, mi-long et chignon avec mèches libres. Les anciens rapports `hair-*` conservent la preuve de la première version ; les nouveaux portent le préfixe `hair-cards-*`.

## Recherche et choix de rendu

Les [exemples de personnages photoréalistes d’Epic](https://dev.epicgames.com/documentation/en-us/unreal-engine/photorealistic-character?application_version=4.27) décrivent des rubans en plusieurs couches avec couverture, racine, profondeur, identifiant de fibre et direction tangentielle. Cela permet de faire apparaître plusieurs fibres à l’intérieur d’un même ruban. Le [générateur de cartes Epic](https://dev.epicgames.com/documentation/unreal-engine/creating-hair-cards-and-lods-using-hair-card-generator) distingue notamment les couches de couverture et les petits cheveux de silhouette.

[SideFX](https://www.sidefx.com/docs/houdini/fur/haircards.html) décrit les hair cards comme une représentation moins coûteuse que les courbes denses. Pour le navigateur actuel, le choix est de réutiliser ces coiffures travaillées avec des textures de fibres et une implantation adaptée. L’[anisotropie de Three.js](https://threejs.org/docs/pages/MeshPhysicalMaterial.html) permet d’orienter le reflet dans la base tangentielle du maillage. C’est une approximation web ; ce n’est pas le modèle optique complet du groom Unreal.

## Source et fabrication

Les assets étaient déjà installés dans Core Data UE 5.8.4 sur `/Volumes/Dev/Unreal-engine/UE_5.8`. Aucun achat, téléchargement de coiffure, appel cloud ou acceptation contractuelle supplémentaire. Référence de provenance : [licence MetaHuman](https://www.metahuman.com/license).

| Choix | Source Epic | Triangles de cheveux | Octets de fichiers GLB + PNG |
|---|---|---:|---:|
| Carré court | Hair_S_BobLayered, Group0 LOD0 | 38 413 | 12 043 461 |
| Mi-long souple | Hair_M_Layered, Group0 LOD0 | 37 758 | 23 301 507 |
| Chignon | Hair_S_Updo, Group0 et Group1 LOD0 | 29 948 | 23 269 069 |

Ces nombres ne sont pas des mesures de VRAM. Les trois coiffures sont chargées avec l’avatar ; leurs ressources sont réutilisées lors des changements puis libérées avec l’avatar. Les géométries Helmet ne sont pas utilisées.

1. `scripts/run-hair-export.py` lance le commandlet Unreal via Portly, avec DDC et Zen sur le NVMe. `export-metahuman-hair.py` exporte les StaticMesh LOD0 en FBX et les atlas en PNG. Les sources Epic et MakeupNeutral restent inchangées. `pipeline/metahuman/hair-export.json` contient les hashes et confirme le layout compact LAYOUT2.
2. `scripts/prepare-hair-cards.py` travaille dans Blender en arrière-plan isolé. Il corrige la hauteur propre à chaque gabarit, puis sort les vertices de racines qui traversaient le profil réel du crâne : marge radiale 1,5 mm, correction bornée à 30 mm. Corrections maximales observées : 18,0 mm / 11,0 mm / 13,0 mm. Cette adaptation est spécifique à MakeupNeutral. UV des mèches conservés, UV0 et UV1 de la peau intouchés.
3. `scripts/verify-hair-assets.mjs` vérifie hashes, tailles, triangles, UV et tangentes, puis relève les bornes glTF finales. Le manifeste public est dans `apps/web-studio/public/assets/avatars/makeup-neutral/hair/manifest.json`.

Les PNG sont des données linéaires : Attribute 4096², R couverture, G profondeur, B variation de fibre ; Tangent 512², RGB direction, A position racine/pointe. La correspondance est vérifiée dans le code Epic local `HairCardsAttributeCommon.ush` et les métadonnées exportées. Convention glTF : `flipY=false` ; composante bitangente du reflet inversée une fois. Les exports gardent la résolution native des deux atlas.

## Intégration

Le matériau utilise des racines plus sombres, une légère variation entre fibres, une rugosité de 0,58 et un reflet anisotrope orienté. Alpha-test 0,06 et alpha-to-coverage MSAA évitent de trier des couches transparentes. Les cheveux projettent et reçoivent une ombre PCF 2048² ; le masque de cette passe est explicite (couverture > 0,25). La peau reçoit cette ombre. Le cadrage des vues portrait laisse la place au chignon ; le gros plan des lèvres conserve sa cible.

Les raycasts évaluent le canal de couverture par interpolation bilinéaire. Un rectangle transparent ne bloque plus artificiellement le pinceau ; un cheveu touché ne fournit toujours aucun UV de maquillage. Ce test utilise le niveau zéro de la texture et ne cherche pas à reproduire exactement les échantillons MSAA/mipmaps d’un pixel lointain.

Le sélecteur et sa préférence `makeup-lab-hair-v1` restent identiques. Le choix de coiffure ne fait pas partie du look ou de `.makeup`. Aucune sauvegarde de l’étude courante n’est effectuée par les tests.

## Vérifications

- Build TypeScript/Vite réussi ; 81 tests sur 11 fichiers réussis via Portly (`tmp_56f2e432`). Le warning de taille du bundle Vite subsiste.
- Le test du vrai avatar utilise les trois GLB ajustés et leurs vrais masques de couverture. Les quatre régions faciales restent accessibles de face, les cheveux sont exclus du maquillage et les UV de peau sont conservés.
- Un test distinct vérifie qu’un rayon traverse une zone transparente et rencontre une fibre opaque, ainsi que l’origine du masque et l’interpolation bilinéaire.
- Parcours isolés `scripts/hair-proof.html` : neuf vues, « Sans cheveux », aller-retour canonique/MetaHuman. JSON du look et SHA256 des deux buffers Float32 strictement identiques avant/après à l’intérieur de chaque backend. Rapports `2026-10-24-hair-cards-{gpu,cpu,webgl}.json`.
- Captures réelles : `output/playwright/hair-cards-{bob,waves,bun}-{front,right,left}.png` ; comparaison dans `scripts/hair-cards-gallery.html`.
- Dans le studio utilisateur, les trois choix du sélecteur ont été vérifiés ; le choix initial Carré court est rétabli. L’étude indique toujours 32 gestes restaurés. Aucune erreur de console observée. Capture d’interface : `output/playwright/studio-hair-cards.png` ; aperçu comparatif : `output/playwright/hair-cards-comparaison.png`.
- Un premier passage de tests avait détecté une racine qui traversait le crâne : corrigée par l’ajustement, puis test repassé. Le test ZIP avait aussi dépassé 5 s pendant les opérations concurrentes ; le passage final complet prend 18,15 s et ce test 768 ms, sans changement de délai.

## Limites

Coiffures statiques : pas de dynamique, de simulation de fibres ni de BSDF capillaire multi-diffusion Unreal. L’implantation, les mèches et les ombres progressent nettement par rapport aux coques ; l’équivalence avec un rendu photoréaliste Unreal n’est pas revendiquée. Le coût sur matériel moins puissant, les LOD adaptatifs et le profilage à 1080p restent à qualifier. Le P0 reste en cours.
