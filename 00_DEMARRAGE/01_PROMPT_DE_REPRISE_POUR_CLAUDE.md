# Prompt de reprise pour Claude

Tu reprends le projet **Makeup Lab 3D**, une application hybride de simulation de maquillage photoréaliste. Le dossier ZIP joint contient les discussions de cadrage avec ChatGPT et les documents techniques v0.1.

**Objectif produit fermement choisi :** studio 3D d'abord, transfert du maquillage vers un essayage caméra ensuite. Chercher un équilibre pragmatique entre comportement physique du dépôt (poudre, crème, gloss) et photoréalisme optique. Développer un noyau d'état cosmétique commun aux deux modes.

**Avant de coder**, lis dans cet ordre :

1. `00_DEMARRAGE/00_LIRE_EN_PREMIER.md`
2. `01_CONVERSATIONS/01_Demarrage_et_etude_initiale.md`
3. `01_CONVERSATIONS/02_Choix_architecture_et_plan_P0.md`
4. `02_DOSSIER_TECHNIQUE/01_CAHIER_DES_CHARGES_TECHNIQUE.md`
5. `02_DOSSIER_TECHNIQUE/02_PLAN_PREMIER_PROTOTYPE.md`
6. `02_DOSSIER_TECHNIQUE/03_DECISIONS_ARCHITECTURE.md`
7. `02_DOSSIER_TECHNIQUE/04_PLAN_DE_TESTS.md`
8. `02_DOSSIER_TECHNIQUE/contracts/domain.ts` et le schéma JSON.

Ensuite :

- Fais une **contre-revue critique**, structurée par sévérité, du plan (API Three.js / TSL / WebGPU, threading, mémoire GPU, modèle de pigment, limites de l'atlas UV, repères faciaux, licences d'assets, performance et risques AR).
- Pour chaque problème identifié, distingue **bug bloquant**, **amélioration utile** et **élément à vérifier par expérience**. Indique l'ADR ou la section à ajuster.
- Vérifie si `P0-001` est suffisamment spécifié et propose au besoin une version corrigée avec des critères de tests falsifiables.
- Si tu passes à l'implémentation, commence par **P0-001 seulement** : setup Vite/React/TypeScript, Three.js WebGPURenderer, compatibilité compute, maillage canonique/UV, masques joues/lèvres, raycasting et trace persistante attachée au visage, diagnostic et tests.
- Ne prétends pas avoir implémenté, rendu ou benché une fonction sans l'avoir réellement exécutée et testée. Ne simule pas les résultats de benchmark.
- Préserve les contrats de données ou justifie toute évolution/version.

**Invariants non négociables du prototype :** une peinture reste fixée en position anatomique pendant la rotation ; les UV ne s'inversent pas ; les produits ne sont pas seulement des superpositions alpha RGB ; le moteur caméra réutilise le format de look du studio ; la caméra ne démarre pas sans consentement.

L'utilisateur souhaite travailler avec des agents de code (Codex/Claude), avec revues croisées. Fournis un plan de modifications et des fichiers concrets plutôt qu'un simple discours général.
