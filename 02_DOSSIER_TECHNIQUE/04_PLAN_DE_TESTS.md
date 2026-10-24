# Plan de tests et recette — P0 / préparation P1

## 1. Environnement et instrumentation

Pour chaque capture ou benchmark, enregistrer : navigateur + version, OS, GPU, pilote (si connu), taille CSS et pixels réels du canvas, devicePixelRatio, résolution atlas, nombre de couches, qualité, date/commit. Mesurer FPS médiane, 1 % low, durée approximative CPU/GPU si disponible, latence d'interaction et erreurs console. Comparer les mêmes séquences d'événements avec seed fixé.

## 2. Matrice d'acceptation P0

| ID | Scénario | Résultat exigé |
|---|---|---|
| T-001 | Orbit/zoom sous 3 lumières | Peau/lèvres/yeux cohérents, pas de surexposition extrême ni normales inversées |
| T-002 | Raycast joue gauche en face puis profil | Le pigment reste sur la même joue physique |
| T-003 | Caméra reflétée / vue de face | `leftCheek` signifie gauche sujet, non gauche écran |
| T-004 | Coup au bord d'une couture UV | Continuité visible ou correction documentée ; aucun saut majeur |
| T-005 | Pinceau hors zone joues/lèvres | Pas de pigment sur sclère, intérieur de bouche ou fond |
| T-006 | 3 débits du même blush | Charge du pinceau s'épuise et couverture augmente conformément aux paramètres |
| T-007 | Deux gestes de poudre à vitesse différente | Dépôt spatial différent, même graine => résultat comparable |
| T-008 | Estompe 10 passages | Pigment redistribué, pas multiplié artificiellement ; bilan masse toléré |
| T-009 | Rouge puis gloss | Réflectance gloss change, rouge sous-jacent conservé |
| T-010 | Masquer couche gloss | Le rouge réapparaît à l'identique de l'état pré-gloss |
| T-011 | 20 opérations + undo x5 + redo x5 | Aucune corruption des couches, résultat comparable à état initial attendus |
| T-012 | Export/import d'un look | Manifest valide et propriétés exactes ; rendu perceptuellement équivalent |
| T-013 | 1024² → 2048² | Dégradation perf mesurée ; détail visuel attendu documenté |
| T-014 | Désactiver WebGPU | Mode non supporté annoncé et dégradé ; pas de shader compute lancé |
| T-015 | Simuler erreur GPU device lost | UI récupère ou propose rechargement sans écran blanc silencieux |
| T-016 | Navigation clavier et mouvement réduit | Contrôles essentiels utilisables, contrastes vérifiés |
| T-017 | Import JSON/ZIP mal formé | Refus gracieux, pas d'exécution de code ni crash |
| T-018 | Replay d'un stroke avec même seed et même GPU | Résultat identique ou proche selon tolérance explicitée |
| T-019 | Reprojection canonique sur second maillage | Continuité joues/lèvres sans devoir redessiner le look |
| T-020 | 3 carnations de test (à terme) | Produits restent visibles de façon crédible, sans écrasement uniforme des tons |

## 3. Tests scientifiques / physiques élémentaires

- **Débit** : augmenter la charge initiale du pinceau doit augmenter la quantité transférée, toutes choses égales.
- **Mass balance** : pour une brosse de transfert (sans ajout/effacement), somme masses avant/après quasi constante ; définir une tolérance relative de départ ≤ 2 % sur domaine actif et l'ajuster après caractérisation de la précision numérique.
- **Limites** : flux nul hors `validSurfaceMask` ; aucune matière sur îlots invalides.
- **Séchage** : masse pigmentaire constante, quantité de solvant diminue ; brillance/étalement évoluent.
- **Superposition** : masquer gloss ne modifie pas le checkpoint rouge.
- **Paramètres** : viscosité élevée donne moins d'étalement que viscosité basse à dépôt et force similaires ; des mesures réelles seront nécessaires pour calibrer la loi.

Le seuil de 2 % est un **objectif de tests numérique choisi pour le prototype**, non une tolérance scientifique établie.

## 4. Golden images et photo-références

Prendre des captures de : peau nue, blush faible/fort, crème faible/forte, gloss seul, gloss sur crème, sous les trois lumières. Versionner la scène, les paramètres et les captures de référence. Un diff purement pixel est fragile vis-à-vis du GPU ; compléter par tolérance de pixels, masques de régions, métriques de couleur et inspection humaine.

## 5. Tests du futur AR

| ID | Situation | Attendu |
|---|---|---|
| AR-001 | Face centrée, éclairage diffus | Overlay aligné sur joues/lèvres |
| AR-002 | Rotations ±20–30° environ | Tracking fluide, pas de glissement massif |
| AR-003 | Sourire et bouche ouverte | Lèvres correctes, pas de pigment dans bouche |
| AR-004 | Caméra miroir | Correspondance anatomique cohérente |
| AR-005 | Perte puis retour du visage | Masquage propre, réapparition sans saut prolongé |
| AR-006 | Changement de lumière | Pas de couleur manifestement figée/fluorescente ; limites déclarées |
| AR-007 | Refus de permission caméra | Écran explicatif, aucun écran vide |
| AR-008 | Arrêt caméra | MediaStream tracks arrêtés, témoin éteint, aucune capture conservée automatiquement |
| AR-009 | Régime basse puissance | Qualité dégradée choisie selon benchmark, pas de surchauffe persistante ignorée |

Les angles de rotation et seuils AR finaux devront être établis par essais de vrais appareils et de visages consentants. Le tableau n'affirme aucun résultat obtenu.

## 6. Go/no-go P0

Le jalon est **GO** si tous les Must F-001 à F-010 sont satisfaits, que les tests critiques T-001/2/4/5/8/9/10/11/12/14/15/19 réussissent et que les performances sont publiées avec les conditions de mesure. Tout écart doit être consigné. Ne pas masquer une incompatibilité WebGPU derrière une démo enregistrée.
