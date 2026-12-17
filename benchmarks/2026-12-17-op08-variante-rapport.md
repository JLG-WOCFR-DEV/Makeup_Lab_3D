# OP-08 · Essayer une variante — 17 décembre 2026

Lot de la feuille de route `ROADMAP_2026-12-12_OPUS.md` (M · C05, F08). Modèle `variant-compare-v1`. Aucun changement de `MakeupLook`, de `.makeup`, de solveur ni de shader.

## Parcours livré

1. **Essayer une variante** :
   - Entrées : menu Aperçu (« Une variante du look »), menu Plus mobile (« Essayer une variante ») et bouton « Variante » sous chaque point antérieur de la frise.
   - Le départ prend d'abord l'image de l'original sous un verrou de vue, puis enregistre l'original dans Mes looks (« … · original ») avant toute modification.
   - Si l'écriture échoue, l'étude reste telle quelle. Le bandeau propose « Exporter le projet .makeup » et « Réessayer ».
2. **Comparer à l'original** :
   - La variante est rendue sous le même verrou : caméra et taille du départ, pose de repos (visage, tête, mèches), mêmes réglages d'affichage.
   - Deux rendus successifs du même studio, jamais deux studios GPU.
   - Rideau « Original / Variante » avec bascule instantanée : bouton ou touche **B**, tout l'un puis tout l'autre.
   - Si le personnage, la lumière, le rendu ou la taille de la fenêtre ont changé, la comparaison est refusée avec la raison. Pour la lumière, le bandeau propose « Reprendre la lumière de l'original ».
3. **Garder les deux** : ajoute la variante dans Mes looks, liée à l'original, puis termine l'essai.
4. **Revenir à l'original** :
   - Rouvre l'archive enregistrée (gestes et champs exacts).
   - Si la variante n'est pas gardée, un dialogue modal avertit d'abord, avec le focus sur « Continuer la variante ». Choix : garder la variante puis revenir, revenir sans la garder, ou Échap.
5. **Depuis un point de la frise** : l'état actuel devient l'original enregistré, puis l'étude revient au point choisi par `rewindTo` (un seul Rétablir le rend).

**Parenté locale** :
- Les entrées de Mes looks portent `lineage` (`family`, `role`, `parentId`), facultatif, hors projet.
- La galerie affiche « Variante de « … » », « Original · n variantes » ou « Original d'un essai de variante ».
- Dupliquer une entrée ne copie pas la parenté.
- Les suffixes ne s'empilent pas : un nouvel essai depuis « X · original » redonne « X · original ».

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `apps/web-studio/src/variant-lock.ts` | Verrou (`createVariantLock`), clés comparées par famille (personnage, lumière, rendu, taille), messages, titres |
| `apps/web-studio/src/studio.ts` | `captureVariantImage(lock)` : caméra du verrou, pose de repos, rendu `variant`, restauration dans la même tâche |
| `apps/web-studio/src/look-images.ts`, `look-capture.ts` | Mode `variant` : une seule image maquillée, 1 280 px sur le bord long, indépendante du ratio courant (l'Auto le change entre deux captures) |
| `apps/web-studio/src/LookVariant.tsx`, `look-variant.css` | Bandeau d'essai (chargé à la demande), dialogue d'avertissement |
| `apps/web-studio/src/LookComparison.tsx`, `ComparisonCurtain.tsx` | Libellés et titre paramétrables, bascule **B** (aussi pour Avant / Après) |
| `apps/web-studio/src/look-library-storage.ts`, `LookLibrary.tsx` | Parenté locale |
| `App.tsx`, `StageMenu.tsx`, `MobileMoreMenu.tsx`, `HistoryTimeline.tsx`, `liquid-glass.css` | Entrées, ouverture partagée avec Mes looks (`openedLook`), verre du bandeau |
| `tests/op08-variant.test.ts` | Verrou, refus, titres, capture `variant` (11 tests) |
| `scripts/op08-variant-drive.mjs` | Parcours complet dans le vrai studio, IndexedDB réel, sans capture d'écran |

## Commandes (via Portly, serveur Vite du studio sur :5194)

```sh
P=/Applications/Portly.app/Contents/Resources/portly-cli
$P temp "npx vitest run tests/op08-variant.test.ts" --path "$PWD" --timeout 15m
$P temp "node scripts/op08-variant-drive.mjs" --path "$PWD" --timeout 20m                # bureau, WebGPU compute
$P temp "PROFILE=mobile node scripts/op08-variant-drive.mjs" --path "$PWD" --timeout 20m # 390 × 844, tactile
$P temp "PAINT=cpu node scripts/op08-variant-drive.mjs" --path "$PWD" --timeout 20m      # repli CPU sur WebGPU
```

## Résultats du pilote

Chaque profil tourne dans un contexte Chrome jetable, sans fenêtre et avec `reducedMotion: reduce`. L'empreinte comparée couvre les produits, les calques, les gestes et les champs Float32 (`scalar`, `material`, réserves). Le titre est exclu.

| Contrôle | Bureau WebGPU | Mobile tactile | Repli CPU |
| --- | --- | --- | --- |
| Échec d'écriture au départ : étude inchangée, aucune entrée, export `.makeup` (ZIP) | validé | validé | validé |
| Archive de l'original = étude au départ | validé | validé | validé |
| Départ (Réessayer → bandeau actif) | 184 ms | 297 ms | 174 ms |
| Image gardée en mémoire (original) | 1 280 × 800, 4,1 Mo | 591 × 1 280, 3,0 Mo | 1 280 × 800, 4,1 Mo |
| **Comparer sans rien changer** (après une rotation de caméra) | **0 pixel différent** | **0 pixel** | **0 pixel** |
| Après quatre passages de rouge sur la bouche | 995 px (0,10 %), écart max 29/255, lignes 0,68–0,77 de l'image | 2 552 px, max 29 | 1 106 px, max 42 |
| Rideau au clavier (flèche) puis bascule B dans les deux sens | validé | validé, plus appui tactile | validé |
| Lumière seule : look identique (JSON) et comparaison refusée avec la raison | validé, puis « Reprendre la lumière » et comparaison identique au premier relevé | look identique et refus validés ; lumière remise par le pilote | validé |
| Annuler et rétablir la bouche : archive de l'original intacte | validé | validé | validé |
| Revenir à l'original : avertissement, focus sûr, Échap garde la variante, retour exact | validé | validé | validé |
| Garder les deux : deux entrées liées, ZIP, lues par `decodeProject` ; variante rouverte depuis Mes looks identique | validé (7,31 et 9,07 Mo) | validé | validé |
| Depuis un point de la frise (6 gestes → visage nu) : original = état d'avant, comparaison, retour exact sans avertissement | validé | non exécuté | validé |
| Bandeau visible, capsule libre, boutons non recouverts, cibles ≥ 44 px | 560 × 139 en (440, 76) | 366 × 191 en (12, 66) | — |
| Erreurs de page | 0 | 0 | 0 |

**Surcoût mémoire.**
- Une image de l'original reste en mémoire pendant l'essai : 4,1 Mo sur bureau, 3,0 Mo sur mobile.
- Une seconde image de taille égale existe tant que la comparaison est ouverte.
- Les archives restent dans IndexedDB et ne sont relues qu'au retour à l'original.
- L'écart de tas JS relevé (−74 à +15 Mo) suit le ramasse-miettes : il ne qualifie rien.

## Contrôles du dépôt

Via Portly, charge du Mac autour de 12 (au-dessus du seuil de 4 : les temps ne qualifient rien).

| Contrôle | État | Détail |
|---|---|---|
| `typecheck` | validé | — |
| `build` | validé | — |
| `tests/op08-variant.test.ts` + `tests/look-capture.test.ts` | validé | 11 tests OP-08 |
| Pilote `op08-variant-drive.mjs` bureau GPU, mobile tactile, CPU | validé | 0 erreur de page |
| Budget JS (`check:performance`) | validé | initial 788 712 / 800 000 o gzip, total 1 921 038 / 1 940 000 o |
| Pipelines au chargement | en échec, externe | 43 / 42, même chiffre qu'OP-06, dû à `avatar-tshirt-v1` d'une autre session ; +0 OP-08 (aucun pipeline au démarrage, la variante n'est chargée qu'à la demande) |
| `lint` | en échec, externe | `scratch-site-probe.mjs` vide, non versionné, hors OP-08 |
| `format:check` | en échec, préexistant | `ViewAngles.tsx`, `flow-kernel.generated.ts`, non modifiés |
| Suite Vitest complète (`--maxWorkers=2`) | en échec, externe | 2 530 réussis / 23 échecs : 22 dans `avatar-surface` (62 017 triangles au lieu de 59 426, +2 591 du t-shirt non commité d'une autre session), 1 délai de 5 s dépassé dans `jewelry.test` sous charge (connu) |

## Limites

- **Refus plutôt que comparaison approchée.**
  - Si le personnage, un réglage de rendu ou la taille de la fenêtre ont changé, il faut revenir aux réglages du départ.
  - Seule la lumière a un bouton de retour.
  - Un téléphone qui pivote change la taille : la comparaison est alors refusée.
- **Pose de repos.**
  - Visage, tête et mèches sont mis au repos pendant les deux captures.
  - La physique des mèches repart du repos après chaque capture : petit saut visible seulement si « Animer les mèches » est actif.
  - Le balancement des bijoux n'est pas figé. Il n'a pas été mesuré avec le mouvement des bijoux actif ; le pilote utilise la réduction de mouvement.
- **Historique perdu au retour.** « Revenir à l'original » passe par `loadProject` : l'historique d'annulation de la variante est perdu, ce qui est annoncé par l'avertissement quand elle n'est pas gardée.
- **Un essai à la fois.** « Garder les deux » termine l'essai ; un nouvel essai crée un nouvel original.
- **Couverture du pilote.**
  - Le départ depuis la frise n'a été joué que sur bureau (WebGPU et CPU).
  - Sur mobile, le pilote remet la lumière par l'API, sans le bouton de retour.
- **Aucun essai sur téléphone physique.**
- **Matrice P0.** F-008 / T-001 : la comparaison original / variante ne modifie pas le look (empreintes identiques). Orbite et trois lumières restent à qualifier dans OP-07 et OP-09.

## Retour arrière

Annuler le commit de ce lot. Le champ `lineage` est facultatif : l'ancien code l'ignore à la lecture et les entrées restent ouvrables. Aucun format de look ou de projet n'a changé.
