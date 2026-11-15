# Meuble de l'étagère dans Blender — 7 novembre 2026

Le meuble provisoire de la maquette est remplacé par `atelier-shelf-v1`, une
création originale du projet, sans mesh ni texture tiers. Les emballages de
produits sont ensuite tous redessinés, à la demande de l'utilisateur.

## Le meuble

- **Forme.** Façade d'un seul tenant à fronton en arc, onze niches aux angles
  hauts arrondis, filet de laiton autour de chaque niche et sous le fronton,
  nom « Beauty by Lilith » sur deux lignes (« Bénédicte Gissinger » jusqu’au 11 novembre, remplacé à la demande de l’utilisateur), pieds fuselés à sabots de laiton. Le fond des niches est rose
  poudré, avec une réglette cachée sous chaque plafond.
- **Pot et trousse.** Pot à pinceaux cannelé en céramique, trousse laquée ouverte
  avec miroir. Les pinceaux et les produits de l'étude s'y posent dans le studio.
- **Cuisson.** Le corps du meuble (bois procédural et lumière) est cuit dans une
  seule image de 2048², 256 échantillons, environ 75 s. Il s'affiche sans
  éclairage : aucun calage avec le studio. Laiton, pot et trousse restent en PBR.
- **Ombres.** Le corps cuit ne projette rien. Des plans d'ombre seuls posent
  l'ombre des produits sur les planchers et les fonds, avec une clé presque de
  face pour qu'une ombre ne passe pas d'une niche à celle du dessous.

| Partie | Triangles |
| --- | ---: |
| Corps | 8 064 |
| Laiton | 11 700 |
| Pot | 1 488 |
| Trousse | 3 124 |
| **Total** | **24 376** |

GLB : 1,21 Mio. Rendu à la demande, comme la maquette.

Le monogramme « m. » d'origine a été remplacé par le nom le jour même, à la
demande de l'utilisateur, avec la police par défaut de Blender : 11 376 triangles
de laiton en plus. Le « m. » de l'en-tête du studio ne change pas.

## Les emballages

`product-model.ts` compte onze formes, toutes originales, générées par code car
ce module est synchrone et chaque teinte varie par produit. Le dessin s'inspire
du langage général de la parfumerie et des belles gammes de maquillage, sans
reproduire un produit existant ; aucune photo de référence n'a été utilisée.

| Forme | Produits | Dessin |
| --- | --- | --- |
| `bottle` | Fond de teint | Verre épais à section carrée douce, pied clair, bouchon champagne |
| `dropper` | Bases | Flacon rond en verre, compte-gouttes à poire laquée |
| `wand` | Anticernes, correcteurs, gloss, encre, base paupières | Tube de verre, teinte visible, long bouchon de métal |
| `pot` | Crèmes, baumes, eyeliner crème | Pot de verre épais, crème en volute, couvercle posé contre le pot |
| `loose` | Poudres libres | Pot haut fermé, couvercle à bouton |
| `pan` | Poudres, blushs, highlighters | Boîtier rond laqué ouvert, fard embossé en rosace, miroir dégradé |
| `shadow` | Fards à paupières | Boîtier carré ouvert, fard matelassé |
| `lipstick` | Rouges | Fourreau carré doux, bague champagne, raisin biseauté, capuchon debout |
| `mascara` | Mascaras, gel sourcils | Tube laqué et goupillon debout sur son capuchon |
| `pencil` | Crayons | Corps hexagonal à la teinte, bague de métal, bois taillé |
| `lashes` | Faux cils | Écrin laqué, carte ivoire, deux bandes de cils |

La forme suit désormais le type réel du produit (`packagingOf`), et non plus son
rayon. Un rayon de l'étagère montre trois formes différentes tant qu'il en
contient. Les boîtiers à plat s'y inclinent vers l'avant pour montrer le fard.

Une première version en verre dépoli blanchissait toutes les teintes : le verre
reste donc transparent, pour que la couleur reste lisible.

## Vérification

`scripts/shelf-ui-proof.mjs`, interface réelle, Chrome for Testing sur WebGPU,
profil vierge, sans geste ni enregistrement : 1440 × 900, 1100 × 760, 900 × 700,
390 × 844. Aucune erreur, aucun défilement horizontal, cibles de 44 px au moins.
Le compteur indique 60 FPS sur six relevés étagère ouverte à chaque largeur.
Deux passages antérieurs affichaient 30 FPS à 1440 px, juste après l'ouverture ;
les six relevés suivants sont restés à 60. La cause n'a pas été cherchée, et le
chiffre, relevé sur une étude vide, n'est pas une mesure sous charge.
Le test `shelf-categories` vérifie la grille, le GLB et son empreinte.

## Limites

- Le couvercle de la trousse est une surface grise, pas un vrai reflet.
- Sur l'étagère, les boîtiers inclinés tiennent sans support visible, et le gloss
  transparent se détache peu du fond.
- Le bois est procédural : à la distance actuelle il convient, pas en gros plan.
- Les emballages sont générés par code, pas modélisés dans Blender : leurs
  détails restent plus simples que ceux du meuble.
- Les produits ne reçoivent pas la lumière des réglettes, seulement la clé et
  l'environnement du meuble.
- Icônes provisoires du rail, doublon des Collections dans l'inspecteur et absence
  de transition de caméra restent ceux du rapport de maquette.

Le 11 novembre, le nom devient « Beauty by Lilith » : 6 924 triangles de laiton en moins que le nom précédent,
même police, même taille et même centrage. Le corps a été recuit par le même script.
