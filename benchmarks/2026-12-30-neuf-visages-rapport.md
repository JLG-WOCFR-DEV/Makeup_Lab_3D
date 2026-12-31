# Neuf visages partout · 30 décembre 2026

Cinq effets n'avaient été contrôlés que sur deux ou trois visages. Ils le sont maintenant sur les neuf. **Aucun défaut du studio trouvé, aucun seuil changé, aucun fichier du studio modifié.** Trois lectures des bancs étaient fausses et sont corrigées.

## Résultats

| Effet | Visages ajoutés | État |
|---|---|---|
| Pupilles (`eye-pupil-v1`) | Vivian, Tuya, Asha, Ada, Aera, Aoi, Lani | validé : tailles à 0,25 mm près, yeux égaux à 0,2 mm près, retour exact |
| Paillettes dans l'ombre (`glint-shadow-v1`), plein soleil | les sept mêmes | validé : lampe éteinte en pleine ombre, pénombre de la peau, retour exact |
| Ombres du visage (`face-shadow-v1`), quatre lumières | les sept mêmes | validé : 98,7 à 100 % des 983 à 1 764 points comme le lancer de rayons |
| Caustiques de l'iris (`eye-caustics-v1`) | Vivian, Tuya, Asha, Ada, Aoi, Lani | validé : iris seul touché, retour exact |
| Nacre des perles (`pearl-luster-v1`) | les sept mêmes | validé |

## Les bancs corrigés

Le premier passage a donné six échecs. Chacun a été expliqué avant de toucher au banc.

- **Pupilles, Tuya, Ada et Aoi.** Un cil devant l'iris était lu comme un bord de pupille, et le reflet de la lampe mordait sur le bord d'un seul œil. La mesure se fait maintenant sans les cils, regard droit puis tourné de chaque côté. Le regard retenu est celui où le plus de bords concordent, jamais celui qui donne la bonne taille. L'écart de Tuya sous la lumière douce passe de 0,23 à 0,03 mm. Les comparaisons au bit près gardent l'image entière.
- **Paillettes, Vivian et Ada.** L'image de départ était prise avant que le studio ait fini de l'afficher ; toutes les suivantes étaient identiques entre elles. Le banc attend deux prises de suite identiques.
- **Perle de Tuya.** Les couleurs étaient arrondies avant d'être comparées. Sans arrondi : 0,019, pour 0,015 demandé.

## Non exécuté

- Coût par image : charge du Mac entre 80 et 240, il faut moins de 4.
- Paillettes sur les sept visages avec les deux autres éclairages (Papillon, Rembrandt) et en peinture CPU.

**Retour arrière** : reprendre `scripts/eye-pupil-drive.mjs`, `scripts/glint-shadow-drive.mjs` et `scripts/pearl-luster-drive.mjs` du commit précédent.
