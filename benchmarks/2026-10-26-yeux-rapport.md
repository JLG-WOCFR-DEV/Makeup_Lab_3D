# Yeux : cornée réfractive, limbe, film lacrymal (`eye-shading-v1`) — 26 octobre 2026

Troisième étape de la vague 2 de `BILAN_PROPOSITIONS_2026-10-24.md` (point 8),
réalisée par Claude sur la branche `vague-1-eclairage`. C’est un modèle de rendu
des yeux MetaHuman, versionné et uniquement visuel : aucun look, champ, geste ni
projet ne change.

## Résultat

Le réglage « Cornée et larmes » (groupe Yeux du panneau DialKit, actif par
défaut, mémorisé sous `makeup-lab.eye-shading.v1`) ajoute :

- **Cornée réfractive.** Le rayon de vue est réfracté par le dôme cornéen
  (n = 1,376), puis rejoint le plan de l’iris, environ 2,5 mm sous l’apex ;
  l’iris est lu là où le rayon arrive. De trois quarts, l’iris reste rond et
  visible derrière la cornée au lieu d’être peint sur le bombement.
- **Iris éclairé comme un disque plat**, perpendiculaire à l’axe optique.
- **Anneau limbique** discret à la frontière cornée/sclère.
- **Film lacrymal** : clearcoat humide sur tout l’œil, plus lisse sur la cornée
  (rugosité 0,02) que sur la sclère (0,07) ; reflets nets des sources.
- **Ombre de la paupière supérieure** : occlusion fixe du haut du globe, l’œil ne
  recevant pas d’ombre portée de la peau.

## Mise en œuvre

`apps/web-studio/src/eye-shading.ts` : constantes figées `EYE_SHADING`,
`applyEyeShading()`, `eyeFrame()`.

- **Mesures prises sur l’asset Epic.** Chaque globe compte 802 sommets, pour un
  rayon d’environ 1,4 unité ; son UV est une projection frontale, pupille en
  (0,5 ; 0,5). Sur la texture 2048² :
  - pupille ≈ 0,045 UV, iris ≈ 0,15 UV, frontière de la cornée retenue à 0,17 ;
  - creux de la géométrie au limbe, autour de 0,2 UV.
- **Repère de l’œil.** L’axe optique et le sens « haut » des UV sont calculés sur
  le maillage, au chargement (`eyeFrame`) : vers la pupille, et le V qui monte
  dans la scène.
- **Correction pendant la vérification.** Un premier essai utilisait la
  parallaxe en espace tangent (`parallaxDirection` de Three) : l’iris
  apparaissait rétréci et décalé, même de face. La base tangentielle de l’œil ne
  suit pas l’orientation des UV. Le décalage est donc calculé en espace vue :
  - réfraction sur la normale géométrique ;
  - intersection avec le plan de l’iris ;
  - conversion en UV par la jacobienne écran (dérivées de la position et des UV).

  Aucune dépendance aux tangentes du GLB.
- Tous les termes sont multipliés par un uniforme : la bascule ne recompile
  rien. Option `eyeShading` du studio, facultative pour les harness ;
  préférence dans `render-preferences.ts`. Le réglage est ajouté à
  `RenderDials.tsx`, comme le demande la consigne DialKit.

## Vérifications

- `tests/eye-shading.test.ts`, 3 tests : axe optique et sens haut sur des globes
  synthétiques (V vers le haut ou vers le bas, globe tourné dans la scène), et
  constantes cohérentes.
- Build et suite complète via Portly `tmp_ed05bebb` : 19 fichiers, 130 tests,
  sortie 0.
- Studio réel `?avatar=metahuman`, gros plans de face et de trois quarts, avec et
  sans le réglage. Planches dans `output/eye-shading/` (non versionnées), dont le
  premier essai fautif en espace tangent.
- WebGL2 : matériau compilé, studio prêt, réglage présent dans le panneau DialKit.

  Aucune écriture IndexedDB, aucun Enregistrer.

## Limites

- **Pas de ménisque lacrymal** ni de caroncule brillante. Il faudrait un masque
  fiable du bord des paupières sur la peau ; le mapping MetaHuman frontal reste
  expérimental et un liseré humide mal placé serait pire que son absence.
- **Ombre des paupières :** fixe. La peau ne projette pas d’ombre dans la scène,
  car l’activer changerait tout l’éclairage du visage. Une vraie ombre portée des
  paupières et des cils reste à faire.
- **Optique simplifiée :** cornée à surface unique, sans caustique sur l’iris ni
  assombrissement de la pupille selon l’angle ; constantes choisies à l’œil.
- **Intérieur de la bouche :** son occlusion (feuille de route §3.3) n’est pas
  traitée ici.
- **Performances :** non mesurées.
