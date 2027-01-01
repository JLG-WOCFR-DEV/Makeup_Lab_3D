# Réinitialiser par défaut (1er janvier 2027)

Demande : « ajoute aussi un bouton pour réinitialiser tout par défaut ». Modèle : `reset-defaults-v1`.

## Où le trouver

- Bureau : menu « … » de la barre haute, et bas du tiroir « Réglages » (hors étapes de maquillage).
- Mobile : pied du menu « Plus », et bas de la feuille « Réglages ».
- Recherche ⌘K : « réinitialiser », « origine », « zéro ».
- Absent d'un onglet d'exemple. « Tout effacer… » ne change pas : il n'efface que les gestes.

## Ce qui se passe

1. Une confirmation ; le choix sûr a le focus.
2. L'étude ouverte est rangée dans Mes looks (« Avant réinitialisation · … »). L'étude d'« Enregistrer », qui se rouvrirait seule au démarrage, l'est aussi si elle diffère. Une étude vide n'est pas rangée.
3. Les réglages sont effacés, puis la page se recharge. Si un rangement échoue, **rien n'est effacé**.

Revient à l'origine : toutes les clés de `storage-keys.ts`, anciennes versions comprises, sauf celles ci-dessous. L'accueil de la première ouverture revient aussi.

Gardé : Mes looks, brouillon automatique, coiffures du salon, et les clés de `USER_CREATIONS` (Mes pinceaux, teintes favorites et récentes, profil beauté, records des défis).

## Limites

- Les réglages effacés ne se retrouvent pas.
- Un ancien look JSON (`makeup-lab.look.v0.1`) ne s'ouvre pas depuis Mes looks : il reste en place, sauf si c'est lui qui vient d'être rangé. Il peut donc se rouvrir au démarrage suivant.
- Une étude enregistrée illisible reste en place.

## Contrôles

- **Validé** : `tests/reset-defaults.test.ts` (8 tests : clés gardées et effacées, ordre, doublon, étude vide, aucune perte si un rangement échoue).
- **Validé** : `scripts/reset-defaults-drive.mjs`, bureau et mobile, 13 contrôles chacun : options identiques à une première ouverture, visage nu, deux études rangées et rouvertes avec leurs traits, favoris et records gardés, Échap sans effet, cibles de 44 px. Ajouté à la recette complète.
- **Validé** : budget, 696 Ko au démarrage et 1 872 Ko au total ; le dialogue se charge à la demande.
- **Validé** : recette rapide et accueil mobile, 12 sur 12 (deux fichiers de tests repris avec des délais longs, Mac chargé).
- **Validé** : version construite pour la mise en ligne (`probe.mjs`, `PART=reset`).
- **Non exécuté** : recette complète, téléphone physique, page réelle dans claude.ai.

## Retour arrière

Retirer `ResetDefaultsDialog.tsx`, `reset-defaults.ts`, `USER_CREATIONS`, `removeLocalProject()` et les quatre entrées d'interface (`onDefaults`, `defaults`, ⌘K). Aucun format ni aucune clé ne change.
