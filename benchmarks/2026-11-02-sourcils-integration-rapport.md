# Intégration des sourcils 3D — 2 novembre 2026

Demande : intégrer les sourcils déjà développés, en parallèle des travaux sur
les cheveux, les yeux, l’éclairage et les pinceaux. Travail préparé dans
`.claude/worktrees/codex-sourcils`, branche `codex/integration-sourcils`, puis
reporté par ajouts ciblés dans le dossier courant. Aucun commit ni push.

## Résultat dans le studio

**Le rendu → Sourcils** propose Naturels (défaut), Fins, Très fins, Légèrement
arqués, Fournis et Épais, ainsi que Sans sourcils. La couleur suit les cheveux
ou peut être choisie séparément : Brun, Noir, Châtain clair, Auburn, Blond.

Le modèle reste `epic-brow-cards-v1`, issu de `lookdev-cils` (`6f4ce0a`).
Le rapport historique `2026-10-30-cils-sourcils-rapport.md` décrit sa production.
Ce lot reprend **les sourcils seulement**, pas les cils ni les autres changements
de cette branche. Les assets locaux des cinq visages et les cartes partagées
ont été réutilisés sans modification ni nouvel appel Epic.

Les choix sont des préférences de rendu, sous les clés historiques
`makeup-lab.brows.v1` et `makeup-lab.brow-tint.v1`. Aucun changement de masque,
de solveur, de MakeupLook, de projet ou de checkpoint. L’API des harness garde
les sourcils désactivés si l’option `brows` est absente ; l’application charge
explicitement la préférence, Naturels par défaut.

## Raccords et fiabilisation

- `brows.ts` : contrôle des conventions et chemins, taille et SHA-256 des
  géométries, textures et positions ajustées avant décodage. Libération des
  résultats partiels lorsque l’un des décodages échoue.
- `brow-material.ts` réutilise le BSDF de fibres, avec mélanine indépendante
  et nœuds de couverture, largeur et rugosité v1. Les nouveaux contrôles de
  densité et de douceur des cheveux n’agissent pas sur les sourcils. Aucun
  changement au shader des cheveux dans ce lot.
- `BrowController` ne charge qu’un style à la fois ; une réponse dépassée est
  libérée sans être affichée. Sans sourcils retire immédiatement les cartes.
  Un échec conserve le dernier style valide et permet de réessayer. Une course
  entre fin de boucle et libération du job a été corrigée : la libération se
  fait dans le `finally` interne de la boucle, avec test de la microtâche précise.
- `FaceShape.forMeshes()` réutilise les repères et centres des globes neutres.
  Un style chargé sur un visage déjà déformé reçoit le profil courant sans
  recalculer ses repères depuis la peau déformée. Les anciens coefficients et
  les UV restent inchangés.
- Les sourcils suivent la morphologie, ne captent pas le pinceau, ne projettent
  pas d’ombre, et sont libérés avec l’avatar. Leurs octets de fichiers et leurs
  triangles entrent dans les diagnostics ; ce ne sont pas des mesures de VRAM.
- Contrôles DialKit dans `RenderDials.tsx`, sans persistance DialKit ; message
  de chargement et d’erreur. Les ajouts parallèles cheveux, éclairages, taches
  de rousseur et outils ont été conservés.

## Vérifications

- Worktree isolé : build réussi, **209/209 tests** après liaison des fixtures
  locales (Portly `tmp_52a70938` pour le build, `tmp_778edd80` pour la suite).
- Dossier courant : build et **53 tests ciblés** réussis (sourcils, morphologie,
  surface et ajustement des coiffures), `tmp_9bcd21fd`.
- Après la correction de course : typecheck et **14 tests sourcils** réussis,
  `tmp_6f3560b4`, dont le nouveau test de fin de chargement.
- `scripts/brows-proof.html`, moteur réel, **WebGPU et WebGL2** :
  - les six styles, puis le style Naturels sur les quatre visages supplémentaires ;
  - coloration, Sans sourcils → Naturels et changements rapides ;
  - modification de morphologie, rechargement d’un style sur visage déformé,
    retour au neutre exact pour positions, normales, tangentes et UV ;
  - couleur indépendante et image inchangée lorsque seuls la teinte, la
    densité et la douceur des cheveux changent (coiffure absente pour isoler
    les sourcils) ;
  - look et champs Float32 scalaires, matériels et réserve de l’estompeur
    identiques bit pour bit après le parcours, sur deux gestes synthétiques.

  Résultats : `2026-11-02-sourcils-integration-mesures.json` ; captures dans
  `output/brows-integration/`. La preuve ne lit et n’écrit pas IndexedDB.
- Interface du studio courant : Naturels → Fournis, couleur Blond, retour à
  Naturels / Comme les cheveux ; **32 gestes conservés**, temps affiché 20 s,
  aucun Enregistrer ni geste peint, aucune erreur console. À 375 px : contrôles
  de 44 px et 51,94 px, largeur du document 360 px, sans débordement horizontal.
- React Doctor local 0.9.14, cinq fichiers explicites, sans score ni requête
  d’audit des dépendances : **0 erreur, 3 avertissements**. Deux concernent la
  complexité d’App/RenderDials ; le troisième, la boucle de chargement séquentiel,
  est intentionnel pour borner les ressources et donner priorité au dernier choix.

## Limites

Le crayon, le gel et le brossage des sourcils restent à développer : aucun dépôt
de matière sur les fibres n’est ajouté. Sans sourcils retire les cartes 3D,
pas les marques éventuellement présentes dans la texture de peau. Les six
styles gardent l’ajustement statique produit depuis MakeupNeutral via UV0,
sans simulation de groom Unreal ni recalage artistique propre à chaque visage.
Le coût GPU 1080p n’est pas qualifié par ces contrôles.
