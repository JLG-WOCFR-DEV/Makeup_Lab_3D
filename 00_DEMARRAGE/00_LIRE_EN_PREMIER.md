# Makeup Lab 3D — Dossier de transfert à Claude

**Version de l'archive :** 1.0 (22 octobre 2026)  
**Provenance :** échanges utilisateur ↔ ChatGPT sur le projet Makeup Lab 3D, documents techniques produits dans le même fil.  
**Langue de travail :** français.  
**Statut du projet au moment de l'export :** **cadrage achevé, programmation P0 non commencée.**

## 1. La demande principale de l'utilisateur

Créer une **application de maquillage 3D quasiment photoréaliste avec physique crédible**. L'orientation choisie explicitement par l'utilisateur est :

- **Produit hybride :** d'abord un **studio de maquillage sur avatar 3D**, ensuite un **essayage par caméra** sur le visage de l'utilisateur.
- **Compromis de qualité :** privilégier l'**équilibre entre réalisme des matériaux/gestes et photoréalisme optique**.
- **Prochaine étape :** revue des spécifications et/ou implémentation du premier jalon **P0-001**.

Ne pas modifier cette orientation sans discussion avec l'utilisateur. Le plan n'est pas un simple filtre beauté ou un moteur de peinture RGB.

## 2. Ce que contient exactement cette archive

```text
Claude_Makeup_Lab_3D_Transfert_2026-10-22/
├── 00_DEMARRAGE/
│   ├── 00_LIRE_EN_PREMIER.md                  ← ce fichier
│   └── 01_PROMPT_DE_REPRISE_POUR_CLAUDE.md   ← message de reprise prêt à copier
├── 01_CONVERSATIONS/
│   ├── 01_Demarrage_et_etude_initiale.md      ← discussion initiale
│   ├── 02_Choix_architecture_et_plan_P0.md   ← choix utilisateur + réponse/plan
│   └── 03_Demande_de_transfert.md             ← demande d'archive
├── 02_DOSSIER_TECHNIQUE/                      ← 10 fichiers v0.1 intacts
│   ├── README.md
│   ├── 01_CAHIER_DES_CHARGES_TECHNIQUE.md
│   ├── 02_PLAN_PREMIER_PROTOTYPE.md
│   ├── 03_DECISIONS_ARCHITECTURE.md
│   ├── 04_PLAN_DE_TESTS.md
│   ├── CHECKSUMS.sha256
│   ├── assets-notes/ASSETS.md
│   └── contracts/
│       ├── domain.ts
│       ├── makeup-look.schema.json
│       └── example-look.json
├── 03_CONTEXTE_ET_SOURCES/
│   ├── 01_CONTEXTE_COMPLEMENTAIRE.md         ← anciens échanges connexes : synthèse seule
│   └── 02_SOURCES_ET_LIMITE_D_EXPORT.md
├── 04_ANNEXES/
│   └── Dossier_original_P0_v0.1.zip         ← archive originelle inchangée
└── SHA256SUMS.txt / MANIFEST.json
```

Les deux gros fichiers du dossier technique constituent la **source normative du travail** ; les transcriptions servent à transmettre la motivation, les échanges et la progression des décisions.

## 3. Choix structurants à conserver

| Sujet | Décision |
|---|---|
| Backend Web | Three.js WebGPURenderer + TSL, version Three.js épinglée |
| Calcul matières | WebGPU compute, champs surfaciques stockés en atlas |
| Limite backend | WebGL2 n'offre pas la même fonctionnalité compute ; fallback dégradé |
| Production 3D | Blender, glTF 2.0, UV et rig adaptés |
| Architecture de données | `MakeupLook` portable, atlas facial canonique et masques sémantiques |
| Portabilité AR | Adapteur studio → atlas canonique → visage suivi |
| Géométrie MediaPipe | Distinguer maillage canonique 468 sommets et landmarks 478 |
| Produits P0 | Blush poudre, rouge à lèvres crémeux, gloss |
| Physique P0 | Dépôt, transfert, accumulation, estompe, épaisseur, séchage simplifié |
| Rendu P0 | Peau SSS/PBR, film cosmétique, éclairage testable |
| AR P0 | Validation sur image/clip consentis ; la caméra live est prévue en P1 |
| Données utilisateur | Traitement caméra local par défaut ; pas de stockage non sollicité |
| Mesures | Tous les FPS/latences dans les documents sont des **cibles**, pas des benchmarks |
| Avancement | **Aucun moteur/app fonctionnel produit jusqu'ici** |

## 4. Hypothèses techniques à éprouver en premier

1. Initialisation fiable du backend WebGPU de Three.js sur la machine de test, y compris gestion d'absence de GPU / device lost.
2. Import du maillage canonique et validation rigoureuse de l'orientation gauche/droite et de l'atlas UV.
3. Correspondance entre maillage facial haute résolution de studio et coordonnées canoniques sans coutures gênantes.
4. Première trace persistante au bon endroit, visible pendant une rotation et exportable.
5. Faisabilité du réemploi de la même carte de maquillage dans un rendu image/vidéo sans simulation complète en direct.

**Ne pas différer le point 5 jusqu'à ce que le studio soit achevé.**

## 5. Environnement de travail évoqué

- Station équipée d'une **NVIDIA RTX 4080** avec **64 Go de RAM** : cible développement/benchmark haut de gamme.
- **Mac mini M4 (24 Go)** : environnement de validation additionnel.
- **Nikon Z6 III** : possibilité de photographie contrôlée de références de peau et de cosmétiques.
- Habitudes techniques évoquées dans le travail de l'utilisateur : Three.js, WebGPU, WGSL/TSL, Blender, projets React/TypeScript, GitHub/Codex, validation externe par Claude.

Ces éléments proviennent du contexte des échanges antérieurs, et non de tests matériels du projet Makeup Lab.

## 6. Règles à respecter lors de la reprise

- Lire d'abord les décisions ADR puis les contrats avant de générer du code.
- Vérifier dans la version installée de Three.js les API effectivement disponibles.
- Distinguer validation visuelle, estimation et données expérimentales réellement mesurées.
- Ne pas utiliser des images générées comme preuve d'une fonctionnalité moteur qui n'existe pas.
- Ne pas revendiquer une fidélité colorimétrique réelle sans mesures de produits.
- Vérifier licences et conditions d'usage pour toute géométrie, texture ou asset d'avatar.
- Proposer des corrections numérotées au cahier plutôt que réécrire silencieusement les décisions acquises.

## 7. Provenance et limite des conversations

Les **messages utilisateur du fil Makeup Lab** sont reproduits verbatim, et les **réponses de ChatGPT** sont transcrites en Markdown de façon substantielle, avec omission des représentations d'images, de widgets et de citations éphémères. Des fragments d'autres discussions antérieures ont pu être retrouvés sous forme de **résumés uniquement** et sont rangés à part.

Ce n'est **pas** un export officiel intégral de l'historique ChatGPT du compte : ne pas le présenter comme tel. La couverture fiable est **ce fil Makeup Lab 3D et les fichiers v0.1 générés**.
