# Apparence associée à Élise et Clara — 3 novembre 2026

`portrait-appearance-v1` complète les deux portraits avec les assets locaux
existants. Les choix accentuent les directions visuelles demandées, sans nom
réel dans l’interface et sans nouvelle texture ni modification du DNA.

| Portrait | Coiffure | Teinte | Sourcils | Teinte des sourcils | Iris |
| --- | --- | --- | --- | --- | --- |
| Élise | Mi-long souple (`waves`) | Blond | Légèrement arqués (`arch`) | Châtain clair | Vert |
| Clara | Long lisse (`long-straight`) | Blond | Naturels (`natural`) | Brun | Bleu |

## Comportement

Le choix du portrait dans `FaceEditor` applique sa forme et appelle séparément
l’association d’apparence, via `StudioInspector` et `App`. Les cinq options sont
mises à jour ensemble, puis les ressources suivent leur chargement existant.
DialKit reflète les nouvelles valeurs. Le bouton « Réappliquer l’apparence
associée » restaure ces détails sans modifier le profil. Sa cible fait 44 px.

Chaque option reste modifiable indépendamment dans « Le rendu ». Une retouche
de forme, son annulation/rétablissement ou un import de projet ne réapplique
jamais l’association. Le bouton « Annuler la forme » conserve sa portée actuelle.
Maëlle, Inès, Personnalisé et Forme d’origine ne modifient pas ces préférences.

Le fichier `portrait-appearance.ts` est propre au studio : aucune dépendance
d’assets de rendu n’entre dans le domaine du profil. Les cinq valeurs utilisent
leurs clés locales existantes. Ni l’identifiant de portrait, ni une nouvelle
association ne sont archivés dans `.makeup`. Les textures de peau, les champs
de peinture, le MakeupLook et l’étude enregistrée restent inchangés.

Les modèles de fibres actifs sont conservés. Seul `epic-hair-cards-v1`, qui ne
gère pas la teinte, est remplacé par `hair-shading-v4` sur cette action explicite.
Les préréglages utilisent les palettes de teintes et d’iris existantes, sans
retouche de leurs coefficients. Le rendu dépend toujours du personnage ouvert
et de la lumière : ces associations ne constituent pas des sosies exacts.

## Vérification

- **117 tests réussis** : `portrait-appearance.test.ts` (7) et
  `head-shape.test.ts` (110), un worker via Portly. Assets des deux coiffures et
  sourcils présents pour les neuf avatars, conservation des préférences non
  concernées, tolérance à un stockage indisponible et invariants de morphologie.
- **Build de production réussi**, TypeScript compris. La première tentative
  avait rencontré une annotation de profil en cours de modification dans le
  contrôleur de cils d’un autre chat ; sa correction par ce chat a permis le
  contrôle final, sans changement de ce fichier ici.
- React Doctor local `--no-score --json --no-parallel` : **0 erreur**, 13 alertes
  à l’échelle du projet ; aucune dans `FaceEditor`, `StudioInspector` ou le
  nouveau module. Détection Impeccable ciblée : aucune alerte déterministe.
- Harness `portrait-appearance-proof.ts` : **WebGPU compute et CPU sur WebGL2**,
  deux apparences chargées, dernière sélection rapide prioritaire, modification
  manuelle conservée après retouche/historique/archive, réapplication sans
  changement de forme. Hashes du look et des champs identiques au début et à la
  fin ; aucune erreur de shader capturée.
- Harness React avec les vrais `FaceEditor`, `RenderDials` et `Studio` : Élise
  puis Clara, chargements terminés, cinq réglages affichés correctement. Un
  changement manuel de vert à marron fonctionne ; la réapplication restaure le
  vert sans modifier le profil. Contrôle à 390 px sans débordement horizontal,
  sélecteur et bouton d’application de 44 px après correction ciblée du bouton.

Sources des preuves : `scripts/build-portrait-appearance-proof.mjs`,
`scripts/portrait-appearance-proof.ts`, `scripts/portrait-appearance-ui.tsx`.
Résultats locaux : `output/portrait-appearance-proof/{gpu,webgl}-report.json`,
comparaisons `gpu-comparison.png` et `webgl-comparison.png`. Logs de build,
tests et diagnostic dans `output/portrait-appearance-*`.

Les preuves utilisent une étude synthétique sur une origine locale isolée,
sans accès IndexedDB. Aucun asset Epic ajouté à git, aucun commit ni push.
