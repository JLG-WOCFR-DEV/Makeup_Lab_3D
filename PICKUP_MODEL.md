# Estompeur à réserve retenue — brush-pickup-v1

Le modèle prélève une partie du maquillage sous l’empreinte, la conserve sur
l’estompeur et la redépose lors des empreintes suivantes, y compris au geste
suivant ou sur une autre région autorisée du même produit. Il utilise des
quantités normalisées en aire UV, sans calibration sur une formulation réelle.

## État et conservation

Chaque produit possède un estompeur. Son état contient huit Float32 normalisés :

| Groupe | Canaux |
| --- | --- |
| Matière portée R | quantité scalaire historique L, pigment P, liant B, véhicule V |
| Matière retirée D | L, P, B, V sortis de l’estompeur par nettoyage |

La quantité historique reste distincte : la convertir en pigment moderne
changerait sa réponse optique. Les champs du visage restent L et P/B/V/W,
où W est véhicule + matière libérée, conformément à `surface-film-v1`.

Le bilan global est :

```text
(somme_visage(L + P + B + W) / résolution²) + somme_outils(R + D)
```

Le transfert conserve ce bilan aux arrondis Float32 près. La matière quittant
le visage reste sur l’outil ; le nettoyage la déplace de R vers D et ne touche
pas les champs du visage. Le séchage du visage conserve son bilan antérieur.

La capacité totale de R reprend `brushCapacity` : poudre 0,004, crème 0,0025,
gloss 0,003. La réserve neuve de dépôt `finite-brush-v1` reste séparée :
estomper ne consomme ni ne recharge cette réserve.

## Un pas d’empreinte

Les empreintes suivent le rééchantillonnage UV existant. Le premier contact
représente 1/60 s ; les suivants utilisent le temps rééchantillonné borné entre
1/240 et 1/20 s. Le pointeur immobile n’entraîne pas de prélèvement automatique.

L’empreinte de poids w est `(1 − d²)^2,8` pour la poudre et `(1 − d²)^0,7`
pour crème/gloss, avec d < 1 et masque de la région courante. Une empreinte
vide préserve exactement la matière portée et les champs.

Les taux versionnés sont :

```text
pickupRate  = (poudre 6, crème 3, gloss 5) × (1 − 0,65 × adhesion)
releaseRate = (poudre 8, crème 5, gloss 8)
              × (0,5 + 0,5 × spread) × (1 − 0,6 × viscosity)
pickupFraction  = 1 − exp(−pickupRate × pression × dt)
releaseFraction = min(0,5, 1 − exp(−releaseRate × pression × dt))
```

Ces taux sont des paramètres de prototype en s⁻¹, sans mesure cosmétique.
La mobilité des champs modernes suit `filmProfile.smudgeMobility`, multipliée
par `0,1 + 0,9 × wetFraction` pour crème/gloss. La poudre garde sa mobilité
sèche. Le scalaire historique, sans état de séchage enregistré, conserve une
mobilité indépendante de l’humidité.

L’ordre est fixé :

1. Redéposer `R × releaseFraction`, réparti selon les poids normalisés sur le
   domaine valide. Les quantités stockées sur l’outil sont des intégrales UV ;
   leur conversion en densité multiplie par résolution². Le canal W du visage
   reçoit uniquement le véhicule redéposé.
2. Calculer la demande de prélèvement depuis ce nouvel état local, selon le
   poids, la pression et la mobilité. Réduire la demande totale sur GPU.
3. Borner cette demande à la capacité encore libre, avec un coefficient commun
   aux quatre composantes. Retirer les quantités du visage et les ajouter à R.
   W suit uniquement le véhicule prélevé : la matière déjà libérée reste dans
   son bilan comptable à sa position précédente.

Le nettoyage ajoute R à D puis met R à zéro. La matière portée ne sèche pas
dans cette version ; les estompeurs de produits différents ne se mélangent pas.
Changer ces règles ou les constantes exige un nouveau nom de modèle.

## Chronologie et anciens looks

`MakeupLook` v0.5 ajoute le marqueur de geste :

```json
"pickup": { "model": "brush-pickup-v1" }
```

Il est autorisé seulement sur un geste `smudge` marqué `surface-film-v1`, sans
transfert de dépôt neuf. Le premier nouveau geste d’estompe fait évoluer le
conteneur vers v0.5. Les anciens gestes sans ce marqueur gardent leur solveur.
Cette évolution n’active pas l’étalement autonome d’une ancienne étude.

Les nettoyages sont des événements explicites, distincts des gestes peints :

```json
"toolCleanEvents": [
  { "id": "clean-1", "productId": "blush-rose",
    "afterStrokeId": "stroke-7", "tick": 600 }
]
```

Le nettoyage intervient après ce geste et avant le suivant, au tick enregistré.
Une ancre nulle signifie avant le premier geste. Le parseur refuse les ancres
absentes, les produits inconnus, les doublons, les temps futurs et les ordres
incohérents. Un nettoyage ne peut précéder un geste historique sans horloge.
Le journal est borné à 2 000 nettoyages. Les commandes d’historique annulent
et rétablissent les gestes et nettoyages dans leur ordre réel.

Le rejeu JSON commence avec des estompeurs vides et reconstruit leurs réserves
depuis les gestes et les nettoyages. Il conserve les tolérances numériques des
backends. L’import .makeup restaure directement les champs et les réserves
exactes, sans rejouer le journal. Voir `PROJECT_FORMAT.md`.

## GPU et repli

Les champs du visage et les réserves restent autoritaires sur GPU. Aucune
relecture CPU ne décide du budget de prélèvement. Les petites copies d’inspection
servent à la jauge, aux diagnostics et à la capture de projet.

Les passes locales traitent l’empreinte active par blocs de 64 cellules :
réduction des poids, redépôt et demandes par bloc, réduction du budget,
puis retrait parallèle. Les réductions n’exigent pas d’atomiques flottantes.
Les tampons de travail sont réutilisés et ne sont pas sauvegardés. Le repli CPU
utilise les mêmes équations, avec un ordre de réduction différent et vérifié.

À 1024², les réserves des trois produits occupent 96 octets. Le travail GPU
ajoute 327 696 octets. Les diagnostics incluent ces buffers, sans prétendre
mesurer toute la mémoire vidéo.

## Portée et vérification

La notion de transfert bidirectionnel s’inscrit dans les modèles de peinture
interactive, notamment [dAb, Baxter et al., SIGGRAPH 2001](https://research.google/pubs/dab-interactive-haptic-painting-with-3d-virtual-brushes/).
Le présent solveur ne reproduit ni ses brosses 3D déformables ni un modèle
de formulation cosmétique mesurée. Il n’ajoute pas de mélange spectral,
de géodésiques ou de séchage sur l’outil.

Les tests couvrent le bilan global, les champs historiques et modernes, la
capacité, les régions, les empreintes vides, la persistance entre gestes,
les nettoyages, les imports et les deux modes de reprise. Voir
`tests/pickup.test.ts`, `tests/project.test.ts`, `scripts/pickup-qualification.html`
et `scripts/pickup-studio-proof.html`. Les anciens schémas restent inchangés.
