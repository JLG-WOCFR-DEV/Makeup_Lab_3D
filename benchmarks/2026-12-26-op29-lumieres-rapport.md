# OP-29 · Lumières (26 décembre 2026)

En ligne (`1798283502-ed37`). Aucune image du visage n'a été regardée : l'avis sur l'image reste à donner.

## 1 · La lumière se déplace en entier (`light-rig-v1`)

Jusqu'ici, orienter la lumière ne bougeait que la lumière principale et ses ombres. Son panneau la suit maintenant : la lumière douce et les reflets tournent avec elle. Les contre-jours, les réflecteurs et le ciel restent en place. En « Ciel couvert », il n'y a pas de source à déplacer : seule la lumière principale tourne, comme avant.

C'est le nouveau comportement du réglage existant, sans option à activer.

| Contrôle | État |
|---|---|
| Image changée par le panneau, 16 préréglages (ciel couvert à part) | validé |
| « Rétablir » : image d'origine au bit près, 17 préréglages | validé, écart 0 |
| Sans orientation choisie, rien n'est recalculé | validé (test) |
| Aucun shader créé pendant le glissement | validé |
| Glissement en 1080p, coiffure affichée | validé : 11,3 ms par image, 8,5 à l'arrêt, charge du Mac 1,5 |
| Export pendant un glissement : reflets exacts | validé (test) |
| Vrai téléphone | non exécuté |

- **Rythme** : recalculer les reflets coûte 10 ms. La lumière et ses ombres suivent à chaque image, les reflets environ 25 fois par seconde, puis exactement à l'arrêt.
- **À savoir** : le tout premier déplacement prend environ 0,1 s, le temps de reconstruire 17 shaders ; « Rétablir » en reconstruit 15. C'est autant qu'un changement de préréglage.
- **Défaut corrigé au passage** : générer les vignettes d'éclairage effaçait l'orientation choisie, alors que l'interface l'affichait encore.

## 2 · Vue en noir et blanc

Bouton « Voir en noir et blanc », étape Éclairage. Affichage seul : ni le look, ni les exports ne changent. Les couleurs reviennent en quittant l'étape.

La vue montre la vraie luminance. Le filtre gris ordinaire du navigateur aurait assombri les rouges, donc faussé la lecture d'une bouche. Mesuré sur quatre aplats : écart 0 sur 255.

## 3 · Ombres du visage, douceur et débouchage

**Constat** : le visage ne projetait aucune ombre sur lui-même. Seuls les bijoux en faisaient. Un réglage de douceur seul n'aurait donc presque rien changé.

- **Ombres du visage** (`face-shadow-v1`) : option à activer, éteinte par défaut. Nez, arcades, lèvres et menton font une ombre, plus floue quand la source est grande ou l'obstacle loin.
- **Douceur** et **Débouchage** (`light-touch-v1`) : source jusqu'à trois fois plus petite ou plus grande, à énergie égale ; réflecteur blanc ou panneau noir en face. Passagers, comme l'orientation : « Rétablir » ou un autre éclairage les efface.

| Contrôle | État |
|---|---|
| Emplacement des ombres comparé à un lancer de rayons, trois visages, quatre lumières | validé : 98,9 à 100 % des 986 à 1 589 points testés |
| Pixels sombres isolés sans raison | validé : au plus 0,6 % des pixels à l'ombre, limite 1 % |
| Option éteinte : image d'origine au bit près | validé, écart 0 |
| Douceur : part de la pénombre | validé : 7 %, 18 %, 73 % (dure, normale, douce) |
| Aucun shader créé pendant le glissement, « Rétablir » exact | validé |
| Coût en gros plan 1080p, coiffure affichée | validé : 9,09 → 9,86 ms, soit +0,8 ms (limite proposée 1 ms), charge du Mac 3,5 |
| Six autres visages (emplacement des ombres) | validé le 30 décembre ([neuf visages](2026-12-30-neuf-visages-rapport.md)) |
| Vrai téléphone | non exécuté |

Le contrôle d'emplacement échouait d'abord sur Ada et Zuri, faute de points : un seuil de clarté fixe écartait presque toute la peau foncée. Le seuil suit maintenant chaque peau et la grille est plus fine ; les critères de réussite n'ont pas bougé.

**Limites** : la première activation prend 1,1 à 1,4 s, le temps de préparer les shaders. Option active, un bijou ne fait plus d'ombre sur les cheveux.

## 4 · Chaque lumière seule, ou sans elle (`light-solo-v1`)

Guide des lumières, vue « Schémas » : chaque source a ses boutons « Seule » et « Sans elle », et une consigne de ce qu'il faut regarder. Validé : aperçus différents, réglages gardés, image du studio inchangée après l'aperçu.

## 5 · Quatre éclairages

High key, Lumière de côté, Flash de téléphone, Deux néons. L'app en compte 21. Les 17 anciens donnent une image identique au bit près à celle d'avant le lot.

## Contrôles généraux

| Contrôle | État |
|---|---|
| Recette complète, regard et paupières (OP-28) compris | validé : 40 verts sur 40 |
| Budget | validé : 678 Ko au départ, 1 783 Ko au total, 29 pipelines dont 3 inutilisés |

## Retour arrière

- Lumière : dans `studio-lighting.ts`, ne plus lever `movedStale` rend l'ancien comportement.
- Noir et blanc : retirer la carte de `LightingPanel.tsx`.
- Ombres du visage : option éteinte, rien n'est chargé. Pour la retirer, ne plus appeler `syncFaceShadow()` dans `studio.ts`.
- Douceur, débouchage : retirer les deux curseurs de `LightingPanel.tsx`.
- Éclairages ajoutés : les retirer de `lighting.ts` et `lighting-guide.ts`.

## Reste à faire

Ton avis sur l'image : ombres du visage, quatre éclairages.
