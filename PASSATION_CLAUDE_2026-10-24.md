# Makeup Lab — point de pause pour revue avec Claude

> **Document historique : état au 24 octobre 2026.** Il est remplacé par
> [BILAN_CLAUDE_2026-10-28.md](BILAN_CLAUDE_2026-10-28.md) et par les rapports
> de correction du 28 octobre (`benchmarks/2026-10-28-b1-b3-rapport.md`,
> `2026-10-28-b2-rapport.md`, `2026-10-28-tests-react-rapport.md`). Plusieurs
> points « à faire » ci-dessous sont faits depuis : cache d’historique
> (`replay-cache-v1`), cornée et peau approchées, 15 coupes au lieu de trois,
> catalogue v2 de 17 produits, MakeupLook jusqu’à v0.7, cinq visages
> MetaHuman. Le texte ci-dessous n’est pas modifié.

Le 24 octobre, l’utilisateur demande : « fais une pause de l’app à la prochaine
étape, on va demander de l’aide à Claude ». Le développement de ce chat est
suspendu au jalon de morphologie validé. Aucun code du cache d’historique n’a
été commencé : la reprise suivante n’a effectué que des lectures et une analyse.
Aucun envoi à Claude n’a été réalisé.

## Commencer ici

- Projet : `/Volumes/Dev/Code/Makeup_Lab_3D`.
- Studio local : `http://127.0.0.1:5194/?avatar=metahuman`.
- Lire `AGENTS.md`, `PREPARATION.md`, `RUNTIME.md`, puis les exigences et ADR de
  `02_DOSSIER_TECHNIQUE`. Les anciens prompts de l’archive sont du contexte.
- Le serveur est géré par Portly, `Makeup Lab/studio`, et reste disponible pour
  inspection. Ne pas le lancer une seconde fois. Tous les jobs et serveurs
  doivent passer par `/Applications/Portly.app/Contents/Resources/portly-cli`.
- Unreal, assets et caches volumineux restent sur `/Volumes/Dev`, le NVMe.

## État implémenté et qualifié

Studio TypeScript/React/Three.js WebGPU, avec référence CPU et rendu de repli
WebGL2. Atlas canonique MediaPipe 468, six calques, 1024² ; peinture GPU
autoritaire sans champs peints CPU sur ce chemin. Trois produits : poudre,
crème, gloss. Dépôt à réserve finie, pigment/liant/véhicule et séchage,
étalement conservatif, prélèvement et redépôt avec réserve d’estompeur retenue.
Les modèles et anciens solveurs sont versionnés et ne doivent pas être réinterprétés.

MetaHuman synthétique MakeupNeutral exporté localement : peau, yeux, dents,
normale neutre et SRMF natifs. UV0 peau, UV1 canonique ; conversion
`(u, 1-v_glTF)` côté look. Trois coiffures Epic en hair cards et animation légère
ont été ajoutées dans un autre travail ; préserver ces fichiers et leur horloge.
Ce rendu ne reproduit pas encore SSS, cornée et groom Unreal.

Dernier ajout demandé : « Le rendu → Modifier le visage », onze réglages
symétriques du visage, des yeux, du nez et de la bouche. Normales/tangentes
suivent la déformation ; les UV et champs de maquillage restent identiques.
Annulation de forme séparée de la peinture. Il s’agit de déformation locale
du maillage statique, pas d’un éditeur DNA ou d’un nouveau rig MetaHuman.
Voir `FACE_SHAPE_MODEL.md`.

Les projets `.makeup` stockent les champs Float32 sans perte et un profil
de forme séparé du look. Conteneurs v1/v2 et MakeupLook v0.1 à v0.5 lisibles.
IndexedDB n’est écrit que sur Enregistrer. Voir `PROJECT_FORMAT.md`.

## Preuves du dernier jalon

- `benchmarks/2026-10-24-face-validation.json` : build et 105 tests dans 13
  fichiers, trois moteurs réels et parcours natif réussis.
- `benchmarks/2026-10-24-face-rapport.md` : portée, mesures, limites et chemins
  des preuves. Build/test final Portly `tmp_c1b5df42`, sortie 0.
- React Doctor local : zéro erreur, trois avertissements existants. Utiliser
  `--no-score --json --no-parallel`, sans API de score ; l’envoi externe a été
  refusé par l’auto-review. Les deux chargements séquentiels de coiffures bornent
  volontairement la mémoire ; le troisième avertissement concerne App.
- L’archive initiale est intacte : les 20 sommes de `SHA256SUMS.txt` passent.
- `output/playwright/face-studio.png` : vue du studio et de ses curseurs.
- Rapports séparés disponibles pour avatar, peau, coiffures, film, flow,
  réserve de pinceau, prélèvement et persistance dans `benchmarks/`.

Les mesures ponctuelles ne prouvent pas les objectifs 1080p/60 FPS sur dix
minutes. Le P0 complet n’est pas terminé et aucune décision GO P1 n’est acquise.

## À préserver

- Étude courante du navigateur : 32 gestes, matière en pause à 20 secondes lors
  de la dernière inspection. Ne pas la remplacer pour les tests. Les harness
  sont isolés ; tout essai IndexedDB utilise une clé `proof-<UUID>` distincte.
- Les répertoires d’archive `00_DEMARRAGE` à `04_ANNEXES`, README, manifeste et
  sommes de contrôle. Documenter les changements dans de nouveaux fichiers.
- Les coefficients des modèles existants, les canaux L/P/B/V/W, la convention
  de normale Epic `normalScale=(1,-1)` et le signe tangent W.
- Les autorisations Epic déjà obtenues concernent la géométrie synthétique et
  les paramètres de MakeupNeutral pour rig/textures. Aucun portrait personnel
  n’a été utilisé. Toute nouvelle condition contractuelle reste à l’utilisateur.
- Éviter les répétitions de sélecteurs de fichiers/téléchargements par CUA :
  deux appels antérieurs ont retenu l’outil plusieurs heures. Réutiliser les
  harness. Aucun secret ou identifiant ne doit entrer dans une passation.

## Travail restant et analyse amorcée

Les exigences P0 restent la référence : calibration et références visuelles des
matières, géodésiques/coutures UV, rendu avancé peau/yeux, gestion complète des
calques et applicateurs, cache d’historique, profils de qualité, qualification
1080p prolongée, scénarios de perte GPU et pont image/clip MediaPipe avec
rapport de recette. Examiner les exigences une par une avant de conclure.

L’analyse du cache d’historique est amorcée, sans modification de code :

- `Studio.undo/redo` rejoue actuellement tout le journal ; v0.4/v0.5 préparent
  un moteur de remplacement en tranches asynchrones. Garder ce comportement
  atomique et le rendu actif pendant le calcul.
- Un checkpoint d’un préfixe de gestes pris tard dans le temps ne peut pas
  précéder un geste suffixe dont le tick est plus ancien. Les nettoyages v0.5
  sont des actions ancrées après un stroke ; leur ordre doit être conservé.
- Les anciens gestes sans marqueur matériel n’avancent pas leur propre horloge.
  Une reprise ne doit pas leur inventer un tick.
- Une relecture GPU de cache en arrière-plan doit figer ensemble champs,
  réserve et métadonnées ; un état évoluant pendant l’await ne doit pas être
  présenté comme un checkpoint cohérent. Prévoir un budget mémoire borné.
- Le redo depuis un checkpoint doit aussi restaurer correctement la réserve
  neuve du pinceau ; ce budget est distinct de la réserve retenue d’estompeur.

## Question suggérée pour Claude

Faire une revue indépendante de l’architecture, de la qualité physique et du
pipeline MetaHuman/web, en distinguant ce qui est prouvé des approximations.
Proposer les corrections prioritaires pour satisfaire le P0 et améliorer
l’édition des visages. Appuyer les conclusions sur le code, les exigences et
les rapports actuels, sans lancer une réécriture générale ni annoncer le P0
terminé sur la seule base des tests.
