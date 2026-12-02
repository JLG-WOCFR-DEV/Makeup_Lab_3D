# Lot 25 · Réglages de réalisme à la première ouverture

Le 2 décembre, l’utilisateur a choisi le ménisque seul pour la première ouverture. La bande humide classique reste disponible dans DialKit et son choix mémorisé est respecté. La diffusion selon la courbure et les paillettes restent désactivées par défaut.

## Comparaison des captures

Même look Soft glam, pose figée, même éclairage, 636 × 779 pixels. Les PNG du lot 5 ont été relus le 2 décembre. Pour chaque pixel, le relevé prend le plus grand écart absolu des trois canaux RGB entre le témoin et la variante WebGPU. Les liens ouvrent les captures en résolution native.

| Effet | Témoin / variante | Pixels différents | Écart maximal | Pixels à 8/255 ou plus |
| --- | --- | ---: | ---: | ---: |
| Diffusion selon la courbure, vue de face | [Témoin](../output/lot5-qualif/off/gpu-front.png) · [Courbure](../output/lot5-qualif/sss/gpu-front.png) | 88 740 | 6/255 | 0 |
| Ménisque, vue des yeux | [Témoin](../output/lot5-qualif/off/gpu-eyes.png) · [Ménisque](../output/lot5-qualif/tear/gpu-eyes.png) | 3 752 | 64/255 | 367 |
| Paillettes et nacres, vue des yeux | [Témoin](../output/lot5-qualif/off/gpu-eyes.png) · [Facettes](../output/lot5-qualif/sparkle/gpu-eyes.png) | 743 | 90/255 | 43 |

Le ménisque précise la ligne humide sous l’iris et le reflet au coin interne de l’œil. Son effet reste localisé avec le même maquillage. La diffusion modifie doucement les transitions de lumière sur une large surface de peau. La comparaison couvre une carnation et un éclairage ; elle fournit peu de raisons de modifier la première impression du teint pour tous les portraits. Les paillettes ajoutent quelques éclats francs sur le fard satiné en gros plan. Leur intérêt dépend du fini recherché et du produit choisi.

Les effets ont déjà été comparés sur WebGPU compute, CPU sur WebGPU et WebGL2. La diffusion varie au plus de 2/255 entre les moteurs. Les écarts plus forts du ménisque et des paillettes concernent principalement les bords fins et les facettes isolées. Les images qualifient le rendu visuel ; la validation d’un coût thermique sur téléphone reste ouverte. [Qualification des trois moteurs](2026-11-28-lot5-qualification-moteurs-rapport.md)

Les dix tests ciblés des modèles œil/peau, des préférences et des paillettes ont réussi le 2 décembre sous Portly.
