# Conversation 2 — Cahier des charges et plan du prototype

**Date :** 22 octobre 2026  
**Origine :** même conversation ChatGPT ; réponse ayant produit le dossier d'architecture v0.1.  
**Type :** transcription structurée à usage de passation ; visuels et composants UI non exportables convertis en texte.  

## Message de l'utilisateur — intégral

> Pour mon application de maquillage 3D, je choisis une application hybride studio 3D puis essayage caméra. Ma priorité est l'équilibre entre physique et photoréalisme. Établis le cahier des charges technique détaillé et le plan du premier prototype.

## Réponse de ChatGPT — contenu textuel

# Cahier des charges technique — Makeup Lab 3D

**Version 0.1 — 22 octobre 2026 — Projet WebGPU / simulation cosmétique / réalité augmentée**

## 1. Vision et décisions architecturales

Le projet sera une **application hybride de maquillage photoréaliste** : l'utilisateur crée un maquillage sur un visage numérique en 3D, puis peut appliquer ce même maquillage sur son propre visage à l'aide d'une caméra.

L'objectif n'est pas de juxtaposer un logiciel de peinture 3D et un filtre de réalité augmentée. Il faut construire un moteur commun pour que **le maquillage créé en studio devienne directement exploitable en mode caméra**, sans devoir le redessiner.

Architecture logique :

```
     STUDIO 3D                          ESSAYAGE CAMÉRA
 visage photoréaliste                 tracking facial vidéo
 pinceaux et matières                 adaptation à la lumière
 simulation physique                  projection du maquillage
           \                                 /
            \                               /
             └───── NOYAU PARTAGÉ ─────────┘
             atlas facial canonique
             couches de matière
             produits / coups de pinceau
             rendu optique
```

### Les cinq décisions retenues

1. **Three.js + WebGPU + TSL** pour le moteur 3D, avec simulation GPU surfacique. Le repli WebGL2 sera une **expérience dégradée**, et non une promesse de compute GPU identique.
2. **Blender + glTF 2.0** pour les visages, textures, animations et applicateurs.
3. **Atlas facial canonique indépendant des modèles 3D** pour enregistrer les couches de matière et permettre leur transfert en AR.
4. **MediaPipe Face Landmarker** pour la future capture caméra (478 repères de suivi, coefficients d'expression, matrices de transformation selon l'API).
5. **Modèle physique hybride** : dépôts sur surface 2D et solveurs spécialisés, pas de simulation volumétrique complète des fluides.

Phasage produit :

| Version | Objectif | Résultat |
|---|---|---|
| P0 — Studio physique | Prouver rendu et matière | Visage maquillable, couches persistantes, sauvegarde |
| P1 — Essayage caméra | Réutiliser le look | Maquillage ancré au visage vidéo, sans recalcul de la physique complète par frame |

**Mitigation précoce :** vérifier le transfert vers une image/vidéo de référence dès les premiers jalons pour réduire le risque de produire un studio non portable en AR.

## 2. Périmètre du premier prototype

| Fonction | P0 |
|---|---|
| Visage | Un avatar photoréaliste, peau, yeux, lèvres, pores |
| Produits | Blush poudre, rouge à lèvres crémeux, gloss |
| Applicateurs | Pinceau souple et embout précis |
| Physique | Dépôt, accumulation, étalement, estompe, épaisseur |
| Rendu | SSS, PBR, reflets du gloss, trois éclairages |
| Interface | Rotation, zoom macro, palette, propriétés et calques |
| Édition | Gomme, annuler/rétablir, avant/après |
| Données | Sauvegarde locale, import/export de looks |
| AR expérimentale | Premier transfert sur le visage canonique et une image de référence |

Les trois produits devront être suffisamment contrastés pour prouver l'existence d'un moteur de matière, et non de simples brosses de couleurs différentes.

## 3. Cœur technique : couches de matière

Les propriétés **physiques** et **optiques** sont stockées séparément. Champs envisagés :

- Pigments : nature/quantité/composition/densité.
- Film cosmétique : épaisseur, liant, accumulation.
- Humidité : étalement, évolution et séchage.
- Optique : rugosité, réflectance et opacité.

Le pinceau calcule le transfert d'une quantité depuis la réserve de l'applicateur vers les texels de la peau. Les produits crémeux évoluent ensuite selon un modèle surfacique simplifié. Le rendu recompose l'apparence chaque frame à partir de cet état. Optimisations : zones actives, textures adaptées, double buffering lorsque nécessaire. La poudre n'utilise pas le solveur fluide ; le gloss ajoute une forte réflexion spéculaire et une épaisseur variable.

L'optique avancée pourrait ensuite intégrer une approximation de Kubelka–Munk ; il ne faut pas confondre réalisme visuel et mesure colorimétrique de vrais cosmétiques.

## 4. Préparer le transfert caméra

Le visage studio et le maillage suivi caméra n'ont pas la même géométrie. Solution : **atlas canonique et masques sémantiques**.

```
MakeupLook sur avatar haute définition
              ↓
Atlas UV canonique + masques de zones faciales
              ↓
Adaptateur topologique / coordonnées 3D caméra
              ↓
Projection sur visage suivi MediaPipe
              ↓
Compositing optique avec image vidéo
```

Le maillage facial canonique de MediaPipe emploie une topologie de **468 points**, alors que Face Landmarker détecte **478 landmarks** avec des points supplémentaires liés aux iris. Cette correspondance doit être vérifiée précisément et versionnée. Les axes de travail AR sont séparés : **tracking géométrique** et **adaptation photométrique**. Il ne faut pas prétendre prédire la cosmétique réelle à partir d'une simple webcam. Consentement caméra explicite, traitement local par défaut, arrêt de capture réel, contexte sécurisé Web.

## 5. Critères de performance et de qualité (objectifs, non mesurés)

| Critère | Cible P0 |
|---|---|
| Fluidité desktop développement | Médiane 60 FPS à 1080p |
| Fluidité scène de référence | 1% low >= 40 FPS |
| Retour pinceau | P95 <= 50 ms |
| Atlas initial | 1024 x 1024 |
| Atlas qualité à tester | 2048 x 2048 |
| Historique | 20 undo/redo sans corruption |
| Sauvegarde | Réouverture visuellement fidèle |
| Transfert AR expérimental | Respect zones/anatomie/symétrie |

Quatre textures RGBA16F de 2048² = environ 128 Mio de données brutes, hors double buffering / cibles de rendu. La RTX 4080 de l'utilisateur servira de cible haut de gamme ; le Mac mini M4 servira d'autre environnement de validation. Aucun benchmark n'est encore disponible.

## 6. Plan de réalisation J0–J6

**J0 — Fondations et atlas canonique** : initialiser Vite/React/TS, tester WebGPU/Three.js, charger le modèle canonique, valider ses UV et mappings.

**J1 — Visage photoréaliste** : produire/avatariser le personnage, microtextures et SSS, yeux, éclairages HDR et poses de référence.

**J2 — Moteur de peinture 3D** : raycast et coordonnées UV, pinceaux, pression, régions faciales, couches, sauvegarde des coups.

**J3 — Physique des poudres** : blush, distribution de pigment, dépôt, accumulation, estompe.

**J4 — Crèmes et gloss** : épaisseur, étalement, empilement, transparence, reflets.

**J5 — Studio complet** : palette et paramètres, undo/redo, sauvegardes, profiler GPU, optimisation de la mémoire.

**J6 — Validation du transfert AR** : projection sur maillage canonique et images/clips, contrôle de qualité et décision P1.

Enveloppe indicative annoncée : **8 à 14 semaines de développement technique**, avec aléas de recherche liés aux assets haute fidélité et aux shaders. Ce n'est ni un devis ni une mesure du temps réellement nécessaire.

## 7. Dossier technique produit

Fichiers annoncés dans la réponse, intégralement présents dans le répertoire `02_DOSSIER_TECHNIQUE/` de cette archive :

- `01_CAHIER_DES_CHARGES_TECHNIQUE.md` — exigences, architecture, comportements matières, privacy, risques.
- `02_PLAN_PREMIER_PROTOTYPE.md` — jalons, backlog, critères de recette, tickets Codex.
- `03_DECISIONS_ARCHITECTURE.md` — registre ADR, choix acceptés ou ouverts.
- `04_PLAN_DE_TESTS.md` — validation et métriques.
- `contracts/domain.ts` — contrats TypeScript conceptuels.
- `contracts/makeup-look.schema.json` — format de sauvegarde.
- `contracts/example-look.json` — exemple.
- `assets-notes/ASSETS.md` — exigences assets.
- `README.md` — présentation et sources.

Le schéma JSON du format MakeupLook et son exemple avaient été validés dans la préparation du dossier. **Le dossier est uniquement une spécification : il n'existe aucun moteur physique ou prototype exécutable livré à ce stade.**

## 8. Première tâche de développement à confier à Codex

**P0-001 — Initialiser le moteur Makeup Lab 3D**

Objectif : produire une base WebGPU/Three.js vérifiable avec un visage canonique, un atlas UV et une page de diagnostic. Ne pas implémenter encore les cosmétiques avancés.

Travail demandé :

1. Créer un projet Vite + React + TypeScript strict avec Three.js, version épinglée.
2. Initialiser WebGPURenderer, identifier le backend réel et vérifier la disponibilité des compute shaders.
3. Charger le maillage canonique MediaPipe et afficher les coordonnées UV en texture de diagnostic.
4. Définir les masques des joues et des lèvres, avec convention gauche/droite relative au sujet.
5. Implémenter le raycasting pour obtenir des coordonnées UV canoniques.
6. Afficher une trace colorée persistante sur une joue après clic ou déplacement du pointeur.
7. Ajouter des tests des coordonnées, de l'orientation du visage et des régions anatomiques.
8. Ajouter une page de diagnostic GPU, navigateur, backend, FPS et erreurs.

Contraintes : contrats `domain.ts`, fallback WebGL2 non équivalent à WebGPU compute, pas d'API Three.js non vérifiée, gestion des erreurs GPU et de `device lost`, code modulaire simul/render/UI.

Livrables attendus : projet compilable/exécutable, scène canonique, trace persistante, tests, consignes, capture et mesures de performance **réelles**.

**Condition de validation :** le clic sur une joue reste ancré au bon endroit pendant la rotation ; gauche/droite anatomiques ne sont pas inversées.

## 9. Conclusion et priorité

La priorité de départ est de **valider le lien entre atlas canonique, peau 3D et futur suivi caméra**. Une fois J0 acquis, le dépôt de matière, les poudres, puis crèmes et gloss pourront être ajoutés sans refondre le noyau de l'application.

---

**Portée :** le fichier autonome `02_DOSSIER_TECHNIQUE/01_CAHIER_DES_CHARGES_TECHNIQUE.md` est plus précis et plus exhaustif sur les contraintes que cette réponse en conversation. En cas d'écart de détail, suivre les documents du dossier technique, puis soumettre la divergence à une revue de Claude.
