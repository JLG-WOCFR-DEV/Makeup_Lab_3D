# OP-04 · Brouillon vérifiable, première passe (12 décembre 2026)

Lot OP-04 de [la feuille de route Opus](../ROADMAP_2026-12-12_OPUS.md), première passe : état du brouillon, Réessayer et Exporter. Le travail part de l’étape 1 ([rapport OP-01 à 03](2026-12-12-op01-03-base-fiable-rapport.md)). Rien n’est commité.

## Constat de départ

`use-study-recovery.ts` écrivait un brouillon après 2 s sans modification. Il ne transmettait aucun état à l’interface :

- un échec (quota, stockage indisponible) était avalé, puis retenté 60 s plus tard ;
- une écriture refusée parce qu’un autre onglet avait un brouillon plus récent passait pour un succès. Le hook mémorisait la clé comme écrite.

## Changement : `draft-status-v1`

- **`study-recovery.ts`** : une classe sans React, avec des accès injectés (clé, horloges, capture, écriture). Elle reprend la logique historique, avec la même période calme de 2 s, le même délai de 60 s après un échec, la même pause pendant un appui ou dans un onglet masqué, et l’abandon d’une capture devenue périmée. Elle publie un état :

  | État | Libellé dans l’interface | Quand |
  |---|---|---|
  | `idle` | rien, puis « Brouillon à HH:MM » | aucune modification, ou tout est dans le brouillon |
  | `pending` | « Modifications en attente » | modifications pas encore écrites |
  | `saving` | « Enregistrement du brouillon… » | capture, encodage ou écriture en cours |
  | `failed` | « Brouillon non enregistré » + Réessayer + Exporter .makeup | l’écriture a échoué ; le message nomme le quota plein ou le stockage indisponible |
  | `conflict` | « Brouillon plus récent ailleurs » + Remplacer + Exporter .makeup | un autre onglet a écrit un brouillon plus récent |

  - L’heure est celle de la capture. Elle ne s’affiche qu’après la validation de la transaction (`oncomplete`).
  - Une écriture lente qui se termine après une nouvelle modification met à jour l’heure, mais l’état reste « en attente ».
  - Un échec reste affiché jusqu’au prochain brouillon validé.
  - Après un conflit, plus aucune écriture automatique : seul Remplacer écrase le brouillon de l’autre onglet. Avant, l’onglet le réécrivait à chaque modification.
- **`use-study-recovery.ts`** : le hook branche la classe sur le studio et renvoie `{ status, retry, active }`.
- **`DraftIndicator.tsx`, `draft-indicator.css`** : l’état s’affiche dans la barre d’état, en bas à droite.
  - En plein écran à îlots, il forme son propre îlot au-dessus de la barre d’état, plus haut que le sommet de la capsule, qui reste libre.
  - Seuls l’échec et le conflit sont annoncés aux lecteurs d’écran (`role="status"`), détail compris.
  - Les boutons gardent les 44 px de la barre d’état.
- **`ProjectFiles.tsx`** : `downloadProjectFile()` est extrait de l’export .makeup existant et partagé avec l’indicateur. L’export ne passe pas par IndexedDB.
- **`App.tsx`** : trois lignes et le bloc de l’indicateur, sans autre changement.

Aucun format, aucune clé de stockage ni aucune base n’a changé. La base `makeup-lab-look-library` et l’entrée `recovery` restent identiques.

## Preuves

**Tests unitaires** (`tests/study-recovery.test.ts`) : 9 tests, tous verts.
- période calme ;
- appui et onglet masqué ;
- quota plein, avec Réessayer ;
- nouvelle tentative automatique après 60 s ;
- écriture lente puis modification ;
- capture périmée ;
- conflit : ni réécriture, ni écrasement après une nouvelle modification ; Remplacer écrit ;
- libération ;
- messages d’erreur.

**Navigateur** (`scripts/op04-draft-drive.mjs`, Chrome sans fenêtre, contexte jetable, IndexedDB réel, studio r188 sur le serveur 5194). Gestes réels au pointeur sur la joue. Résultat **OK** à 1440 px et à 1280 px en plein écran à îlots :

| Scénario | Vérification |
|---|---|
| Normal | séquence rien → en attente → écriture → à jour ; brouillon de 3,03 Mo écrit après le geste ; heure affichée égale à celle de la base |
| Quota plein (transaction annulée par le navigateur) | « Brouillon non enregistré » ; date de la base inchangée ; un nouveau geste est enregistré ; l’échec reste affiché ; Exporter .makeup télécharge une archive ZIP de 3,04 Mo |
| Réessayer | écrit le brouillon (date plus récente) |
| Écriture lente (ouverture de la base retardée de 4 s) + nouveau geste | séquence en attente → écriture → **en attente** → écriture → à jour, jamais « à jour » avant la seconde écriture ; le brouillon final contient le dernier geste |
| Onglet masqué | 5 s en attente sans écriture, puis écriture au retour |
| Deux onglets | l’écriture lente de A perd contre B : A affiche le conflit ; le brouillon de B reste intact, même après un nouveau geste dans A ; Remplacer écrit A |
| Disposition (1280 px, plein écran) | aucun recouvrement avec la capsule, état visible et non recouvert (5 points testés) |

**Contrôles** (worktree propre : HEAD et mes seuls changements des OP-01 à 04) :

| Contrôle | Résultat |
|---|---|
| Format des fichiers touchés | ✓ |
| Lint | 0 erreur |
| Types | ✓ |
| Suite complète | 2 505 réussis, 1 ignoré, 4 échecs par dépassement des 5 s (bijoux × 3, contours du ras de cils), avec une charge du Mac de 6 à 7 due aux autres sessions |
| Les 3 fichiers en échec, rejoués seuls | 3/3 réussis |
| `check:performance` | JS initial 776 112 o gzip (+1 441 o), total 1 897 609 o (+1 425 o), 42 pipelines dont 3 inutilisés, interactif en 4,1 s : ✓ |

## Limites et seconde passe

- **Mobile plein écran** : la barre d’état y est masquée visuellement. L’échec y est annoncé aux lecteurs d’écran, mais pas affiché. Une entrée du menu « Plus » ou un îlot dédié reste à faire.
- **Fermeture de l’onglet** : non traitée. Une écriture asynchrone ne peut pas terminer pendant la fermeture. Un avertissement `beforeunload` a été écarté, car il bloquerait les pilotes qui naviguent après avoir peint. À la réouverture, Mes looks montre le dernier brouillon validé, avec sa date : il n’y a pas de fausse confirmation.
- **Onglet masqué sur téléphone** : comme avant, rien n’est écrit en arrière-plan. Sur iPhone, une page tuée en arrière-plan perd donc ce qui est « en attente ». À mesurer dans OP-11 avant de capturer à la mise en arrière-plan : la relecture GPU d’une page masquée peut bloquer.
- **Non traités dans cette passe** (seconde passe prévue par la feuille de route) : écritures concurrentes au-delà du conflit, archive invalide et import refusé. La rotation des brouillons (C03) attend une décision sur le coût en stockage.
- Le quota est simulé par l’annulation de la transaction. Dans ce cas, le message est « Le navigateur a annulé l’opération. ». Un vrai quota donne « Le stockage du navigateur est plein. », ce que vérifie le test unitaire.

## Retour arrière

- `git checkout -- apps/web-studio/src/use-study-recovery.ts apps/web-studio/src/ProjectFiles.tsx`.
- Supprimer `study-recovery.ts`, `DraftIndicator.tsx`, `draft-indicator.css`, `tests/study-recovery.test.ts` et `scripts/op04-draft-drive.mjs`.
- Dans `App.tsx`, retirer à la main l’import de `DraftIndicator`, `downloadProjectFile`, la variable `draft` et le bloc `{draft.active && …}`. Le reste du fichier appartient à d’autres sessions.
- Retirer le paragraphe `draft-status-v1` d’`AGENTS.md`.
