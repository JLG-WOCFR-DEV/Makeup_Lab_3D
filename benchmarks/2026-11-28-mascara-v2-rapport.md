# Mascara v2 : racine, zigzag, pointes — 28 novembre 2026

Demande : `ROADMAP_2026-11-28.md`, L5.2, et `knowledge/maquillage/lecons.md`. Le geste réel se fait en zigzag à la racine, puis en tirant vers les pointes, avec une brosse large, en couches fines. Le goupillon actuel visait les brins à 6 px.

Ce lot change **la recherche du contact** et **les recettes**. Le dépôt, le coiffage, les collisions, les champs et le format restent inchangés. Les gestes enregistrés portent leurs UV : aucun n'est réinterprété.

## `mascara-contact-v2` (`mascara-picking.ts`)

- `MASCARA_CONTACT` décrit les deux portées :
  - `mascara-contact-v1` : pointe fine, 6 px CSS (8 au plus), 1,2 mm avant normalisation de l'avatar ;
  - `mascara-contact-v2` : goupillon large, 14 px CSS (16 au plus), 2,5 mm.
- Le reste du contrôle ne change pas : vrai brin voisin sur les fibres déformées, distance latérale avant la profondeur, nouveau rayon vers le brin pour refuser peau, globe, arrière de la tête et accessoires, aucun dépôt sur la peau en cas d'échec.
- Option du studio `mascaraContact`. Si elle est absente, la portée est v1 : les anciens bancs (`mascara-contact-drive`, 288/288 contacts) gardent la portée historique. App passe `mascara-contact-v2`. Ce choix est un réglage d'outil : il n'est ni dans le look, ni dans le projet, ni dans une préférence.
- Pourquoi : pendant le zigzag, le pointeur s'écarte des brins de 1 à 2 mm à la racine. Avec 6 px, ces échantillons étaient refusés et le geste se coupait en morceaux. Les applicateurs, les autres produits et les autres outils gardent le contact historique.

Vérifié (`tests/mascara-picking.test.ts`, 5 tests sur 5) :

- grille de points autour des deux yeux, à 8–12 px CSS du brin le plus proche : v1 n'en accroche **aucun**, v2 en accroche plus de la moitié ;
- à plus de 22 px : v2 n'accroche rien ;
- un point de paupière et un point du menton restent refusés en v2 ;
- les quatre tests v1 passent sans changement.

## Recettes draft15 (`look-templates.json`)

- Les zones `cils_droits` et `cils_gauches` déclarent un zigzag : `"zigzag": { "model": "mascara-v2", "turns": 4, "amplitudePx": 6, "reach": 0.3 }`. `look-templates-drive.mjs` (`zigzagScreen()`) le trace **à l'écran**, comme une main :
  - quatre allers-retours de 6 px, perpendiculaires à l'axe racine → pointe projeté, sur les premiers 30 % du tracé ;
  - puis un tiré jusqu'à la pointe, dans le même geste. Le goupillon large garde le contact.
- Les chemins UV restent les tracés racine → pointe de draft14. Le seul point intermédiaire qui revenait vers la racine (`cils_gauches`, cinquième chemin) est retiré : le tiré est monotone.
- Nombre de couches inchangé (une ou deux selon le style). Le zigzag augmente déjà le temps passé à la racine, et la règle reste « des couches fines ».
- Nouvelle règle obligatoire `yeux.mascara-zigzag` (`regles.json`, `tests/makeup-rules.test.ts`). Chaque zone de mascara doit déclarer au moins trois allers-retours sur au plus la moitié du tracé. Le dernier point de chaque chemin doit aussi être le plus éloigné du départ. `tests/makeup-rules.test.ts` passe.

### Premier essai écarté : zigzag tracé en UV

Le premier essai inscrivait le zigzag dans les chemins UV des cils. L'îlot des cils est une projection frontale où seuls les brins existent. Un décalage latéral tombe donc souvent entre deux brins, où il n'y a pas de surface. Sur clean girl, 60 points sur 168 n'avaient aucune projection, et 24 chemins se coupaient en 62 gestes. Un vrai zigzag est un seul geste de la brosse à l'écran : il est maintenant tracé ainsi.

## Pilote réel (`look-templates-drive.mjs`, clean girl, Neutre, WebGPU, harness figé, charge 31 à 45)

| Recette | Gestes de mascara | Échantillons | Points sans projection | Cellules pigmentées (droit / gauche) | Intégrale de pigment (droit / gauche) |
| --- | ---: | ---: | ---: | ---: | ---: |
| draft14 (référence) | 12 | 79 | 0 | 4 070 / 3 918 | 4,8e-5 / 5,1e-5 |
| draft15, zigzag en UV, 2 couches (écarté) | 62 | 183 | 60 | 4 344 / 4 090 | 9,7e-5 / 9,9e-5 |
| draft15, zigzag à l'écran, 2 couches (écarté) | 24 | 632 | 0 | 7 758 / 6 849 | 6,3e-4 / 7,6e-4 |
| **draft15 retenu, zigzag à l'écran, 1 couche** | **12** | **312** | **0** | **6 552 / 6 254** | **3,2e-4 / 3,3e-4** |

- Chaque chemin donne un seul geste continu, sur les deux yeux, avec coiffage. Le contrôle du pilote passe : dépôt et support présents sur les cils des deux yeux, aucune autre région touchée.
- La couverture des cils augmente de 60 %, et la matière de ×6,5, concentrée au ras des racines par le zigzag. Au cadrage du visage entier (`clean-girl-etapes/06-mascara-brun-open.png`), le rendu reste proche de draft14, sans paquets visibles. Le pilote ne fait pas de gros plan sur les yeux : l'épaisseur perçue de près n'est pas jugée.
- Les autres étapes de clean girl sont identiques à draft14 (mêmes gestes et mêmes régions). La recette ne change que le mascara.


## Laissé ouvert

- Le dépôt ne distingue toujours pas la racine de la pointe. Une racine plus chargée vient seulement du temps passé dans le zigzag (débit temporel de `finite-brush-v1`). Un profil de dépôt racine → pointe serait un nouveau modèle de transfert, avec une qualification CPU = GPU.
- Le goupillon reste ponctuel à l'écran. Il est plus large, mais sans peigne orienté ni contact simultané avec plusieurs rangées.
- Les exemples rejouables des styles (`STYLE_EXAMPLES`) ne sont pas régénérés : ils restent antérieurs à draft15.
