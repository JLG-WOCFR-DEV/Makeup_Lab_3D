# Sous-zones et empreintes — 2 novembre 2026

## Résultat

23 sous-zones faciales sélectionnables, plus les unions Zone T et Points de lumière. Les choix affichés dépendent du produit ouvert. Un produit de teint donne accès au front, nez, menton, mâchoire et contours des yeux ; un produit pour les joues conserve ses limites. L’étude ouverte et sa trousse ne sont pas converties vers de nouvelles régions.

Les dix applicateurs actifs ont chacun une empreinte utilisée par le moteur : poudre, kabuki, biseau, éventail, correcteur, plat paupière, estompe yeux, liner, lèvres et éponge. Orientation réglable par DialKit et mémorisée par outil, aperçu issu du noyau réel, curseur orienté dans les UV du triangle touché. Le modèle 3D tourne avec l’orientation sans être reconstruit à chaque cran. La vue de présentation reste manipulable librement.

Le contrat est décrit dans [BRUSH_CONTACT_MODEL.md](../BRUSH_CONTACT_MODEL.md). Les gestes de contact utilisent MakeupLook v0.8 ; les anciens gestes, leur masque et leur densité restent inchangés. Dépôt, gomme et prélèvement respectent le même contact et la même cible. La réserve neuve est débitée à partir de l’intégrale de cette empreinte.

## Vérifications

- Build TypeScript/Vite réussi. Avertissement de taille du bundle principal toujours présent ; l’aperçu 3D reste chargé à la demande.
- Suite complète : **314 tests réussis, 6 échecs déjà présents**, dans `anatomy.test.ts` (Aoi : 2 dégagements de paupière ; Lani : pli et dégagement ; Zuri : symétrie de lèvre) et `zz-probe-lips.test.ts` (variable `PROBE_OUT` absente). Aucun seuil ni test n’a été désactivé.
- Passe ciblée : contact, réserve finie, palette et cache de rejeu réussis. Huit tests de contact couvrent les 23 masques, les dix distributions, l’orientation, l’espacement éponge, le clipping dépôt/gomme/prélèvement, le bilan de matière, les anciens bits, le cache, le rejeu asynchrone et l’archive `.makeup`.
- `scripts/contact-qualification.html` : **83 gestes**, 23 zones, dix applicateurs testés chacun à deux orientations en dépôt/gomme/prélèvement, comparaison après chaque geste. À 256² : écart maximal de champ matière `9,54e-7`, outil `7,28e-12`. À 1024² avec les densités réelles des régions : champ matière `1,50e-6`, outil `1,10e-11`. Seuils conservés : `1e-5` / `1e-6`. Rejeu GPU des champs matière : **zéro valeur différente bit pour bit**, aucune erreur console.
- `scripts/contact-studio-proof.html` : vrais événements de pointeur sur MetaHuman, biseau à 0,6 rad ciblant la pommette gauche. Geste v0.8 enregistré, dépôt non vide ; deux annulations/rétablissements donnent des champs matière identiques. Réussi avec WebGPU compute et avec CPU/WebGL2. Les harness n’importent pas App et ne lisent ni n’écrivent IndexedDB.
- Compatibilité GPU des gestes sans contact : ancien harness `density-qualification.ts`, dix gestes v0.7 sur 18 calques. Écart de champ `1,22e-6`, outil `2,27e-13`, composition alpha/Kubelka-Munk et influence peau : **0/255**.
- React Doctor 0.9.14 local, `--no-score --no-supply-chain --no-cache --json --no-parallel`, cinq composants explicitement inclus : zéro erreur, un avertissement sur la complexité préexistante d’App. Les lectures de préférences ont été sorties de l’updater React et les recherches de régions utilisent un Set.

Mesures : [2026-11-02-contacts-mesures.json](2026-11-02-contacts-mesures.json). Ces chiffres qualifient la cohérence des moteurs, pas une calibration physique ni un profilage 1080p.

## Interface et étude personnelle

Palette contrôlée sur le build compilé, avec une fixture de contenu mobile à 375 × 812. Le serveur temporaire de preuve sur 5218 est géré par Portly. Cette origine sépare ses préférences de l’atelier habituel sur 5194. Le contrôle clavier augmente bien l’orientation par pas de 5°. La revue a demandé une grille interne stable pour éviter que « Conseillé » déborde de la tuile mobile ; cette correction est intégrée. Verdict final de la revue : `ship`, limité à ce défaut résolu et aux états mobiles fournis. La vérification documentaire est terminée ; les fichiers de design globaux absents n’ont pas été créés.

Captures locales ignorées par git dans `output/brush-palette/` : `contact-desktop.jpg`, `contact-mobile-final.jpg`, `contact-mobile-settings.jpg`, `contact-zones.jpg`, `contact-studio.jpg`. L’étude personnelle de 32 gestes a été constatée intacte sur 5194 ; aucun enregistrement, effacement ou geste de test n’y a été effectué.

Le détecteur visuel a signalé une image sans source dans le harness ; l’élément statique a été retiré. Il est désormais créé seulement quand la capture existe. Aucune suppression de règle.

## Limites conservées

Mapping frontal expérimental et curseur tangent local. Le cou, le dépôt sur le duvet et le goupillon sur les fibres demandent un support distinct. L’éponge tapote au clic ou par touches espacées en glisser ; elle ne pompe pas au repos. La pression ne déforme pas les poils. Le transport ultérieur d’un film humide conserve ses frontières anatomiques habituelles, indépendamment de la cible de pose. Aucun de ces résultats ne déclare le P0 complet.
