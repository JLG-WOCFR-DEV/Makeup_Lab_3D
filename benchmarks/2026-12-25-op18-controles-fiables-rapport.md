# OP-18 · Contrôles fiables (25 décembre 2026)

Demande : « avance sur OP-18 ». Aucun seuil baissé, aucune vérification retirée. Commité (`3b4425a`) et mis en ligne (`1798206328-ae49`) après l'accord de l'utilisateur.

## En bref

Les contrôles rouges ou périmés sont remis en état. En les réparant, trois vrais défauts de l'app sont apparus et sont corrigés :

| Défaut | Effet | Correction |
|---|---|---|
| Contraste de l'onglet « Visage », mobile | 3,96:1 pour 4,5:1 exigé | `immersive-mobile.css` |
| Contraste du titre « Vues & Comparer », mobile | 4,49:1 | `immersive-mobile.css` ; le plus faible vaut maintenant 4,78:1 |
| Double tap sur une page lente | Deux points de maquillage déposés au lieu d'un recadrage : la durée était lue au traitement, pas à l'appui | `eventAt()` dans `pending-pointer-stroke.ts`, `studio.ts`, `ImmersiveChrome.tsx`, et un test |

## Contrôles

| Contrôle | Avant | Cause | Après |
|---|---|---|---|
| `lot6-render-detail`, `lot6-welcome`, `lot6-startup` | échec | Éléments d'interface déplacés | vert, bureau et mobile |
| `lot6-a11y` | échec | Même cause, et mesure de contraste fausse (elle ignorait le reflet du verre) | vert, bureau 4,59 et mobile 4,78 au plus bas |
| `lot40-layout` | échec | Même cause | vert : bureau 67, portrait 77, paysage 70 |
| `lot4-library` | échec | Ancien format, galerie déplacée | vert, bureau et mobile |
| `style-examples` | échec | Six styles attendus au lieu de douze | vert : douze sur bureau et douze sur mobile |
| Parité Rust | 250 767 o pour 250 000 | Lecture JSON dupliquée pour chaque type | vert, 248 678 o ; la parité est comparée avant la taille |
| Bijoux et cheveux, six coupes | échec | Voir ci-dessous | vert |
| Mouvement de la pixie, des deux courtes | échec | Voir ci-dessous | vert |
| Salon sur `atelier-bob` | échec | Le pilote coupait sous les pointes d'une coupe courte | vert |

### Boucles d'oreilles contre cheveux

Le contrôle exigeait que toute coupe touche les boucles. Trois situations existent :

- **Les cheveux touchent** (carrés, longueurs) : critère d'origine, inchangé. Le micro-carré échouait parce que l'effet n'était mesuré qu'avec la chaîne à perle, qui pend dans le vide ; il l'est maintenant pour chaque bijou.
- **Lobe dégagé** (queue de cheval, pixie, courte bouclée, crop) : aucun point de mèche dans le métal, aucun pixel changé, aucun appui.
- **Lobe frôlé** (bixie, mulet) : les pointes s'écartent d'environ 1 mm autour de la créole sans jamais y entrer. Le mulet passait jusqu'ici pour dégagé, faute de mesure avec la créole.

### Mouvement des coupes courtes

La physique n'est pas en cause. L'écart suit la longueur libre des mèches : 533 mm pour la queue de cheval, 51 pour la pixie, 11 pour le crop. Le seuil de 3 mm reste pour tout ce qui pend. **Critère validé par l’utilisateur le 25 décembre** pour une coupe dont aucune mèche n'a plus de 60 mm libres : au moins 1 % de cette longueur, l'image change, puis le repos est exact.

| Coupe | Longueur libre | Écart | Part |
|---|---|---|---|
| Pixie | 50,6 mm | 1,15 mm | 2,3 % |
| Courte bouclée | 59,2 mm | 0,83 mm | 1,4 % |
| Crop texturé | 11,2 mm | 0,12 mm | 1,1 % |

### Bruit du GPU

Scène figée, le rendu change parfois 1 à 100 valeurs sur 1,96 million d'une image à l'autre, quand deux rubans sont à la même profondeur. Mesuré sur 640 images. C'était la cause d'échecs isolés, jamais reproduits. Les contrôles exigent toujours l'égalité au bit près, mais entre plusieurs prises : un vrai écart y est à chaque fois.

### Tests unitaires

Sur ce Mac chargé par d'autres programmes (charge de 40 à 70), 79 tests rapides et 119 lents dépassaient leur délai. **Relancés avec des délais longs, tous passent** : aucune erreur derrière. Un seul mesurait un coût en comptant l'attente du processeur : il garde son plafond de 0,1 ms, sur la meilleure de dix séries.

## Recette

- `node scripts/recette.mjs` : contrôle rapide. `--complete` : tout. `--liste` : ce qui serait lancé. `ONLY=mots` : une partie.
- Les échecs connus se déclarent dans `KNOWN`, avec cause et lot. La liste est vide.
- Les tests en échec sont repris seuls avec des délais longs : une vraie erreur y échoue encore. Les délais par défaut de `vitest.config.ts` ne changent pas.
- Les pilotes partagent `scripts/studio-ui.mjs` : un bouton déplacé se corrige à un seul endroit.

| Passage du 25 décembre | Résultat | Durée |
|---|---|---|
| Complète | 29 contrôles sur 29 | 50 min, charge du Mac de 15 à 70 |
| Rapide | 11 contrôles sur 11 | 5 min 16, charge de 60 |

L'objectif de cinq minutes est donc manqué de 16 s sur ce Mac très occupé par d'autres programmes ; la durée au calme n'est pas mesurée. Pour y arriver, `op07-face-fidelity.test.ts`, qui prenait 291 s à lui seul, est passé dans les tests lents. Il reste lancé par la recette complète.

Budget : JS initial 669 375 / 800 000 o, total 1 770 745 / 1 940 000 o, 42 pipelines sur 42.

## Consignes allégées

En place depuis l'accord de l'utilisateur, le 25 décembre : [AGENTS.md](../AGENTS.md) fait 12 Ko au lieu de 260. L'ancien fichier est copié tel quel dans [CONSIGNES_HISTORIQUE.md](../CONSIGNES_HISTORIQUE.md).

## Limites

- 62 anciens scripts de `scripts/` prennent encore des captures d'écran. Ils ne sont pas dans la recette et n'ont pas été remis à jour.
- Aucun essai sur un téléphone.

## Retour arrière

Rétablir les fichiers de `git diff --stat` depuis `a18dbb3` et supprimer `scripts/studio-ui.mjs`, `scripts/recette.mjs`. Aucune donnée, aucun format et aucun modèle versionné n'ont changé.
