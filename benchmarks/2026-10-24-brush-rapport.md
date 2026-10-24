# Réserve de pinceau et transfert fini — 24 octobre 2026

Le studio dispose maintenant d’une réserve par produit, d’une recharge manuelle,
d’un réglage de charge et d’un débit. La réserve s’épuise pendant le dépôt ;
un pinceau vide ne crée ni matière ni nouveau geste. La recharge conserve la
peau et les calques existants. Ce jalon fait progresser J3 du P0 ; J3/J4 complets
et le P0 ne sont pas déclarés terminés.

## Modèle et données

`finite-brush-v1` est un modèle normalisé en aire UV, sans calibration en grammes.
Capacité pleine : poudre 0,004 ; crème 0,0025 ; gloss 0,003. La charge initiale
est une fraction de cette capacité. Les deux régions d’un même produit partagent
la même réserve d’outil, tout en conservant leurs champs de peinture séparés.

Les empreintes sont rééchantillonnées à distance UV fixe. La première touche
est une impulsion de 1/60 s ; les suivantes utilisent leurs timestamps, bornés
entre 1/240 et 1/20 s. Le débit, la pression, l’adhérence et la fraction de
réserve restante déterminent la dose. Le grain est déterministe avec une seed.
Le dépôt décroît avec la réserve ; le dernier 1 % est transféré sur la prochaine
touche autorisée. Une empreinte hors masque ne consomme rien. Le pointeur
immobile ne provoque pas de dépôt continu.

Le planificateur CPU intègre l’empreinte dans le masque immuable pour établir
un budget scalaire. Il ne lit jamais les champs peints. Le GPU dépose réellement
dans le buffer matière et compose le visage depuis ce buffer. Le mode CPU de
référence applique les mêmes coefficients. Cette séparation ne constitue pas
un solveur intégralement exécuté sur GPU : la réserve d’outil reste côté CPU.

`MakeupLook` v0.2 conserve les paramètres du transfert avec chaque nouveau
stroke et les réserves d’outil courantes. Schéma autonome :
`packages/domain/schemas/makeup-look.v0.2.schema.json`, généré depuis une copie
du schéma reçu par `scripts/generate-look-schema.py`. Les contrats d’archive
restent inchangés. Les strokes sans `transfer` conservent le calcul v0.1 ;
recharger ou dessiner un nouveau geste peut créer un conteneur v0.2 sans
réinterpréter les anciens strokes. Undo/redo restaure aussi la réserve du geste.
Une recharge sans dessin est sauvegardée dans les réserves courantes.

Les constantes et règles de `finite-brush-v1` sont figées par une référence
numérique. Toute évolution de ce solveur devra porter un nouvel identifiant.

## Vérifications

32 tests passent, dont neuf nouveaux : bilan dépôt/réserve, épuisement,
absence de consommation hors région, effets du débit et de la durée, densité
des événements, découpage incrémental, compatibilité, import et valeurs invalides.
La référence numérique verrouille les capacités et une trajectoire déterministe.
TypeScript et le build Vite passent. React Doctor : 92/100, identique à la
référence précédente ; le scan complet termine avec code 0. Le scan « changed »
est indisponible ici faute de commit HEAD, sans création de dépôt Git.

`scripts/brush-qualification.html` compare les vrais buffers GPU aux champs CPU
à 128² et rejoue aussi la qualification du solveur v0.1. Rapport :
`benchmarks/2026-10-24-brush-gpu.json`.

- Erreur maximale de champ GPU/CPU : 1,9074 × 10⁻⁶, sous seuil 10⁻⁵.
- Écart maximal de couleur de l’aperçu : 0/255 sur cette exécution.
- Le geste prolongé transfère la totalité de sa réserve ; le geste vide
  suivant n’augmente pas la quantité. Bilan contrôlé à 10⁻⁸ en unités normalisées.
- Poudre, crème, gloss, ajout incrémental et import/rejeu passent.
- Le parcours du solveur v0.1 passe également, sans conversion de ses strokes.

Timings isolés à 1024², neuf échantillons après échauffement par rayon :

| Rayon UV | Planification + soumission CPU P95 | Jusqu’à fin de queue GPU P95 |
| --- | --- | --- |
| 0,020 | 0,10 ms | 0,50 ms |
| 0,045 | 0,20 ms | 5,60 ms |
| 0,090 | 0,40 ms | 2,20 ms |

Ces timings incluent le budget scalaire. Ils ne mesurent ni FPS studio 1080p
ni latence entre entrée et écran. La fin de queue inclut sa contention ;
l’ordre des lignes ne prouve pas un coût GPU monotone avec le rayon.

Le vrai `Studio` est ensuite testé via `scripts/avatar-paint-proof.html?finite=1`,
avec variantes `paint=cpu` et `backend=webgl`. Deux allers-retours de visages,
JSON exact, quatre régions visibles, undo/redo, recharge sans modification de
peau et import des réserves passent sur les trois chemins. À 840 × 700, DPR 1 :

| Chemin | Quantité totale après rejeu | Champs de peinture CPU du Studio |
| --- | --- | --- |
| WebGPU compute | 0,0012827762488175523 | 0 |
| CPU sur WebGPU | 0,0012827761426192552 | 5 |
| CPU sur WebGL2 | 0,0012827761426192552 | 5 |

Rapports : `2026-10-24-brush-avatar-{gpu,cpu,webgl}.json` dans ce dossier.
Le navigateur intégré expose Chromium 155 / Apple Metal sur le Mac mini M4.

Un geste réel de souris a fait passer la jauge de 65 % à environ 55,75 %.
Annuler a restauré 65 %, Rétablir a retrouvé exactement la réserve précédente.
Les touches Home/End ont réglé charge et débit. Avec une charge de 5 %, deux
passages ont épuisé le pinceau ; un passage supplémentaire n’a pas créé de
geste. Une recharge à 65 % a gardé le même nombre de gestes et le maquillage.
Preuves : `2026-10-24-brush-ui.json`, `output/playwright/brush-empty.jpg` et
`output/playwright/brush-recharged.jpg`. Les nouveaux curseurs ont des labels,
une valeur lisible avec unité et une cible de 44 px ; l’état vide est annoncé.

Les cadres tablette 768 × 1024 et mobile 390 × 844 ne présentent pas de
débordement horizontal. Les deux curseurs et le bouton de recharge mesurent
44 px de haut ; largeurs 144 px sur tablette et 335 px sur mobile.
Relevé : `2026-10-24-brush-responsive.json`. Il s’agit de viewports de frames
sur ordinateur, pas d’un essai tactile sur téléphone.

Le cycle de destruction du Studio libère désormais aussi les textures détenues
par l’avatar. Cela ne constitue pas une mesure de VRAM ni un audit de fuite.
Les 20 sommes SHA256 de l’archive reçue sont conformes.

## Limites et suite

La capacité et les paramètres restent des choix de prototype, pas des mesures
de cosmétiques réels. Le prélèvement de pigment par un pinceau, la réserve de
liant distincte, les champs film/épaisseur/humidité et le séchage ne sont pas
implémentés. L’estompe conserve son échange ordonné actuel. La forme d’empreinte
reste circulaire dans l’atlas ; rayon géodésique et orientation du pinceau restent
à qualifier. La priorité suivante est de séparer les champs matière et leur
évolution temporelle tout en préservant les looks déjà enregistrés.

Le rendu avancé de peau, les profils du mapping, les checkpoints, le stockage
IndexedDB, les mesures 1080p et le pont image/vidéo restent dans le périmètre P0.
Le transfert sur le canonique et le MetaHuman est acquis à ce stade expérimental.
