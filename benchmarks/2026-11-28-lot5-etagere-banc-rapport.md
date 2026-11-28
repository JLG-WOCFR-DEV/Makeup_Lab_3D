# Lot 5.4 — Banc `shelf-ui-proof` adapté à l'étagère actuelle — 28 novembre 2026

Demande : terminer le lot 5, sujet 5. Le banc visait l'ancien rail de l'étagère (`.shelf-rail`, bouton « Ouvrir l'étagère »), supprimé par le parcours par étapes du 14 novembre.

## Fait

`scripts/shelf-ui-proof.mjs` suit maintenant l'interface réelle :
- ouverture par « Parcourir l'étagère 3D » (panneau des produits, étape de maquillage), au-dessus de 800 px ;
- le rail d'étapes (`.step-rail`) remplace l'ancien rail : il disparaît quand l'étagère est ouverte et reprend sa place à la fermeture ;
- fermeture vérifiée par le choix d'un produit de la trousse, par Échap (rayon puis étagère) et par « Peindre » ; le mode focus (F) masque l'étagère et le rail ;
- les cadences sont mesurées par `requestAnimationFrame` (90 images, médiane), l'ancien compteur `.fps` n'existant plus ; le niveau graphique est relevé sur `.graphics-status` ;
- un bilan final (`passed`, `failed`, `smallTargets`) : chaque contrôle booléen doit être vrai, aucune cible de moins de 44 px, aucune erreur de page.

Le reste du parcours est inchangé : quatre tailles (1440, 1100, 900, 390 px), rayons, planche des neuf rayons, pinceaux, trousse, pagination du navigateur 3D de l'inspecteur. Profil Chrome vierge et sans écran, aucune action Enregistrer, aucun accès à l'étude IndexedDB.

## Vérifié

Lancé via Portly sur le serveur « studio » existant (5194, non redémarré), sortie `output/lot5-shelf-ui/` :
- **réussi** : aucun contrôle en échec (ouverture, rail masqué puis rétabli, choix, Échap, focus, Peindre, liste conservée et étagère absente à 390 px, pagination remise à 1), aucune cible sous 44 px, aucune erreur de page, aucun débordement horizontal ;
- cadence étagère ouverte : 40 images/s à 1440 × 900, 60 à 1100 et 900 px (charge du Mac 13 à 17, valeur indicative) ;
- première exécution : le bilan signalait à tort des « petites cibles » (`String.prototype.small` lu sur les libellés) ; le filtre est corrigé et le bilan recalculé sur le rapport produit.

## Laissé ouvert

- Le banc tourne contre le serveur de développement : un bundle figé éviterait les rechargements d'autres sessions.
- Aucun contrôle de l'ordre de tabulation dans l'étagère.
