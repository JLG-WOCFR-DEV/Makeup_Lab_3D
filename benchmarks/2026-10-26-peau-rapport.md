# Peau vivante : diffusion, double reflet, pores, duvet (`skin-shading-v1`) — 26 octobre 2026

Deuxième étape de la vague 2 de `BILAN_PROPOSITIONS_2026-10-24.md`, réalisée par
Claude sur la branche `vague-1-eclairage`. C’est un modèle de rendu de la peau
MetaHuman, versionné et uniquement visuel : aucun look, champ, geste ni projet
ne change. Il s’ajoute à `epic-skin-detail-v1` (normale et spéculaire Epic), qui
reste inchangé.

## Résultat

Le réglage « Peau vivante » (actif par défaut, mémorisé sous
`makeup-lab.skin-shading.v1`) ajoute à la peau MetaHuman :

- **Diffusion sous-cutanée (approximation).** Normales adoucies et lumière
  enveloppée par canal, le rouge diffusant le plus loin. La peau prend une teinte
  plus chaude et un modelé plus doux, sans aspect plastique. C’est le « repli »
  prévu par la feuille de route, pas une SSS en espace écran ni pré-intégrée.
- **Translucidité** des parties fines et courbes (oreilles, ailes du nez) en
  contre-jour, selon Barré-Brisebois.
- **Spéculaire à double lobe** sur la lumière directe : lobe serré
  (rugosité × 0,75) et lobe large (× 1,45, poids 0,15), comme le shader peau
  d’Epic. Le masque de cavité reste celui du canal spéculaire R de SRMF, déjà
  utilisé.
- **Micro-normale de pores** procédurale (cellules de Worley et grain fin),
  environ 0,45 mm de pas et 40 µm de profondeur, posée sur la normale Epic. Elle
  s’estompe quand un pore devient plus petit qu’un pixel.
- **Duvet** (`sheen`), masqué par le canal fuzz d’Epic (A de SRMF), visible à
  angle rasant.
- **Le maquillage agit sur la peau, pas seulement sur sa couleur :**
  - crèmes et gloss comblent les pores (jusqu’à 90 %) et couchent le duvet ;
  - la poudre rend le duvet plus visible (× 2,6 à couverture pleine) ;
  - la couverture pigmentaire réduit la diffusion et la translucidité (jusqu’à
    80 %), comme un film opaque.

## Mise en œuvre

- `apps/web-studio/src/skin-shading.ts`
  - Constantes figées `SKIN_SHADING`.
  - `SkinLightingModel` (extension de `PhysicalLightingModel` de Three r186).
    Elle ajoute des écarts au modèle physique : diffusion douce moins Lambert,
    double lobe moins lobe unique, translucidité. Clearcoat (gloss) et sheen
    (duvet) restent ceux de Three.
  - `SkinNodeMaterial` et `applySkinShading()`.
  - Tous les termes sont multipliés par un uniforme : la bascule ne recompile
    rien.
- **Deux corrections trouvées pendant la vérification :**
  - La lumière enveloppée au-delà du terminateur était coupée net par la carte
    d’ombre, d’où une ligne rouge dure en lumière rasante. La diffusion est donc
    limitée au côté éclairé du terminateur géométrique.
  - Le relief des pores reprenait la normalisation des dérivées écran de
    `bumpMap` de Three ; la pente dépendait alors de la taille du pixel et les
    pores restaient invisibles. Le relief suit maintenant la formule de
    Mikkelsen non normalisée, avec une hauteur en unités du monde.
- La translucidité utilise la couleur de la lumière **sans ombre**
  (`baseColorNode`) : la lumière qui traverse une oreille vient du côté que la
  carte d’ombre masque.
- **Influence du maquillage :** `GPUPaintAtlas.surfaceNodes().skin` (pores
  comblés, poudre, couverture). Sur le chemin CPU, ces trois valeurs passent par
  les canaux alpha de la superposition :
  - rugosité : comblement des pores, ancien bourrage à 255 ;
  - transmittance : poudre ;
  - couleur : couverture 1 − Π(1 − α), la définition historique.
- `AvatarSurface.setSkinShading()` et `setMakeupInfluence()`. L’option
  `skinShading` du studio est facultative pour les harness et vaut vrai par
  défaut.
- `render-preferences.ts` remplace `pigment-preference.ts` et regroupe les
  préférences de rendu (pigments, peau).

## Vérifications

- `tests/pigments.test.ts` : un test ajouté vérifie que poudre, crème et gloss
  transmettent pores comblés, poudre et couverture, et que les valeurs sont nulles
  hors du masque.
- `tests/paint.test.ts` : le contrat de la superposition reste vérifié. Seul le
  canal A de rugosité, auparavant un bourrage à 255, vaut maintenant 0 sans
  matière.
- `scripts/pigment-qualification.html` (WebGPU, 128²) : influences du maquillage
  GPU = CPU **à 0/255**, en plus des deux compositions de couleur.
- Build et suite complète via Portly `tmp_7d537911` : 18 fichiers, 127 tests,
  sortie 0.
- Studio réel `?avatar=metahuman`, planches dans `output/skin-shading/` (non
  versionnées) :
  - lumière douce : peau plus chaude et plus vivante ;
  - lumière rasante : modelé doux, sans bande d’ombre après correction ;
  - macro de joue : pores et grain fin visibles sous la lumière rasante, carte
    Epic conservée ;
  - profil : léger velouté du duvet.
- WebGL2 + peinture CPU : matériau compilé, studio prêt, aucune erreur de
  shader.

  Aucune écriture IndexedDB, aucun Enregistrer.

## Limites

- **Approximations, non mesurées.** Pas de SSS en espace écran (Jimenez) ni de
  profil de diffusion mesuré ; l’IBL garde un seul lobe spéculaire.
- **Translucidité :** l’épaisseur est estimée par la courbure en espace écran,
  sans carte d’épaisseur ; l’effet reste discret, surtout sous les cheveux.
- **Pores :** procéduraux et uniformes. Pas de densité par région (nez, joues)
  ni de pores dans lesquels la poudre se loge (cavity → dépôt, feuille de route
  §3.2.6).
- **Effets du maquillage :** visuels et faibles ; ni les champs ni la physique ne
  changent.
- **Performances :** le coût GPU n’a pas été mesuré, car le panneau du
  navigateur était masqué pendant les essais et les images par seconde n’y sont
  pas significatives. Le profilage 1080p reste à faire.
- **Avatar canonique :** il garde le matériau standard.
- **Case dans l’interface :** une autre session déplace en parallèle les réglages
  de rendu vers DialKit (`RenderDials.tsx`) et y reprend « Peau vivante ».
