# Lot 25 · Essayer une teinte sur le visage

Le nuancier de l’inspecteur, son rang de favoris et le nuancier de l’étagère montrent la teinte sur ses zones d’usage au survol ou au focus clavier. Sortir de la pastille, quitter le focus ou appuyer sur Échap retire l’échantillon. Sur écran tactile, un appui maintenu 400 ms affiche la teinte jusqu’au relâchement. Le toucher bref ou l’activation clavier sélectionne toujours le produit. Les explications se trouvent dans l’aide de la collection.

L’aperçu utilise la couleur linéaire et la rugosité du produit. Une surimpression partage la géométrie et les morphs de la peau. Son masque R8 de 256 × 256 (64 Kio de texels) dérive du masque de l’étude et des régions d’usage du catalogue. Ce masque est alloué au premier essai, réutilisé entre les pastilles et libéré avec l’avatar. Le Studio demande une image quand la teinte change. L’échantillon de couleur représente une couvrance fixe ; le résultat d’un geste dépend aussi de l’applicateur, de la réserve et du film. Pour les produits de cils et de sourcils, le masque montre la zone sur la peau ; les fibres conservent leur état. Les faux cils gardent leur sélection dédiée.

## Recette locale

Le banc `scripts/lot25-shades.mjs` exerce le vrai nuancier Lèvres, le MetaHuman et les deux moteurs dans Chrome headless, en contexte vierge. Il lit le canevas après présentation, avec pose figée. Sur WebGPU et WebGL2 :

- Le survol modifie les pixels ; quitter la pastille restitue exactement l’empreinte SHA-256 de l’image initiale.
- Le look sérialisé reste identique pendant le survol, au focus clavier, après Échap et après relâchement d’un appui long. Un clic prend ensuite la nouvelle teinte.
- Le PNG source de l’export Photo (comparaison des pixels RGBA) est identique avec le focus clavier sur une pastille et avant l’essai. Le mode Avant retire aussi la surimpression ; celle-ci est exclue des ombres portées, de la pré-passe d’occlusion et du picking.
- Aucune erreur JavaScript de page pendant le parcours.

Un passage complémentaire en émulation tactile Chromium (390 × 844) envoie les entrées tactiles du navigateur. Le relâchement de l’appui long préserve le look et le toucher bref suivant sélectionne la teinte. La tenue de l’interface sur un téléphone physique reste à mesurer.
