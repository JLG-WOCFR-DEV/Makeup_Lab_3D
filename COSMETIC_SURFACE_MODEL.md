# Réponse de surface cosmétique — 16 novembre 2026

`cosmetic-surface-v1`, introduit dans `MakeupLook` v0.18, donne une réponse spéculaire aux paramètres des produits. Il modifie uniquement la composition optique, pas les champs de matière, le débit, le prélèvement, le séchage, les normales ou les textures natives.

## Activation et historique

Un nouveau geste continu compatible porte `surface.response: "cosmetic-surface-v1"`. Le helper `cosmeticSurfaceLook()` promeut explicitement le conteneur en v0.18 ; `hasCosmeticSurface()` déduit l’activation des gestes présents. Les nouveaux gestes du Studio l’enregistrent ; aucune migration n’est faite au chargement d’un ancien look.

La réponse s’applique au look affiché après cette action. Annuler le geste qui l’active enlève également cette réponse si aucun autre geste marqué ne reste. Charger un v0.17 restitue son rendu historique. Les champs et anciens gestes restent inchangés. Les marqueurs `continuous-skin-v1`, `skin-boundary-v1`, `finite-brush-v2`, `brush-contact-v2` et `brush-pickup-v2` gardent leurs contrats.

## Réponse au paramètre spéculaire

Avant v0.18, `parameters.specular` n’était utilisé que par le vernis des produits de famille gloss. Pour une poudre, changer cette valeur de 0 à 1 ne changeait aucune sortie du compositeur.

Le nouveau facteur spéculaire commence à 1 (peau native). Pour chaque film visible, dans l’ordre des calques, il est mélangé au `parameters.specular` du produit avec sa couverture matérielle historique :

```
couverture = (1 - exp(-2,3 × (densité scalaire + P + B + V))) × opacité
facteur = facteur × (1 - couverture) + specularProduit × couverture
```

Le facteur multiplie l’intensité spéculaire du matériau. La texture Epic qui fait varier F0, sa base tangentielle, les normales et la rugosité native restent en place. La couleur diffuse et la couverture pigmentaire sont inchangées. La transition de frontière v0.17 mélange ce facteur vers 1 à l’extérieur, pour rejoindre la peau native.

Ces paramètres sont des valeurs normalisées de prototype. Une faible couverture poudre réduit peu le reflet : cette réponse ne peint pas artificiellement les endroits que la recette n’a pas couverts.

## Superposition sur un vernis

Chaque film non-gloss atténue le vernis déjà présent par `(1 - couverture)`. Un gloss posé ensuite peut recréer son reflet selon le calcul historique. Cela évite qu’un ancien vernis reste entièrement visible sous une poudre couvrante. Le modèle ne supprime pas la matière sous-jacente et ne l’efface pas de l’archive.

## CPU, GPU et persistance

Le GPU calcule le facteur dans `surfaceNodes().specular` depuis ses champs autoritaires, dans la boucle de composition de surface existante. Aucun readback ne décide du rendu ou du transfert.

Le compositeur CPU expose un tableau `finish` RGBA8 ; R contient le facteur, les autres composantes restent à 255. La texture `finishTex` du Studio lit ce canal avec les mêmes coordonnées que le film. Son allocation, son rafraîchissement et sa destruction suivent les autres textures CPU. C’est une texture de composition supplémentaire de 4 Mio à 1024² ; elle n’est pas créée avec la peinture GPU et n’appartient pas aux checkpoints. Un appelant CPU externe qui affiche v0.18 doit transmettre cette texture à `PaintSources` ; elle reste facultative pour les anciens appelants.

Le shader neutre utilise un facteur de 1. Le banc compare ce chemin à l’ancien shader sans `specularIntensityNode` : pixels identiques sur les trois moteurs. La vue Avant et une étude vide retrouvent également un facteur neutre.

Les plafonds, les masques, l’atlas, les buffers Float32 et le format `.makeup` sont inchangés. Les lecteurs acceptent v0.18 et conservent les anciens schémas. La clé de préfixe inclut le nouveau marqueur de geste. Le marqueur est refusé dans un look v0.17.

Tests : `tests/cosmetic-finish.test.ts`. Preuve Studio isolée : `scripts/cosmetic-surface-proof.ts`, sans écriture de l’étude courante. Résultats : `output/cosmetic-surface-results/`. Le rapport associé distingue le défaut de réponse spéculaire des lacunes de couverture des recettes.
