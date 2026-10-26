# Réglages de rendu sous DialKit — 26 octobre 2026

## Changement

- Demande de l’utilisateur : utiliser DialKit pour l’interface, en conservant le comportement actuel.
- `dialkit` 2.0.2 et `motion` 14.1.0, versions exactes publiées depuis plus de deux semaines (`apps/web-studio/package.json`).
- `apps/web-studio/src/RenderDials.tsx` remplace `LightingControls.tsx` et les contrôles de coiffure, peau et pigments de `StudioInspector.tsx`. Un seul panneau DialKit en mode `inline`, avec quatre groupes : Cheveux, Éclairage, Peau, Pigments.
- « Visage » et « Afficher » restent des sélecteurs natifs : le changement d’avatar est asynchrone et le mode d’affichage relève du diagnostic.

## Comportement conservé

- Mêmes options du Studio, mêmes clés de préférence (`makeup-lab.lighting.v1`, `makeup-lab.pigments.v1`, `makeup-lab.skin-shading.v1`, `makeup-lab-hair-v1`, `makeup-lab-hair-motion-v1`). DialKit ne persiste rien (`persist` absent) : look, champs et projet inchangés.
- Une nouvelle ambiance remet sa température et l’exposition à 0 ; « Valeurs de l’éclairage » n’apparaît qu’après un ajustement.
- Cheveux seulement sur le MetaHuman ; « Animer les mèches » masqué sans cheveux ; Peau seulement si la peau native est disponible.
- Coiffure, mèches, peau et pigments étaient désactivés pendant un calcul : une modification faite pendant `busy` est annulée dans le panneau. Ce chemin n’a pas pu être déclenché dans le navigateur (le changement d’avatar ne passe pas par `busy`).
- Les touches tapées dans le panneau n’atteignent pas les raccourcis du Studio (vérifié : « S » sur un curseur ne change pas d’outil).

## Synchronisation

DialKit garde ses propres valeurs. `RenderDials` compare à chaque rendu l’état du Studio, la dernière valeur reflétée (`synced`) et les modifications en attente (`pending`) :

- un changement côté Studio gagne et met le panneau à jour ;
- une modification dans le panneau est appliquée une fois, puis attend que le snapshot la reflète (les cases de peau et de mèches suivent le snapshot, pas l’option).

## Adaptation

- Feuille de style chargée en texte, sans son `@import` Google Fonts : le Studio ne fait aucune requête externe (vérifié : zéro ressource googleapis/gstatic).
- Jetons du Studio, rangées de 44 px, boutons Oui/Non de 44 × 44 px, barre de versions et bouton de copie masqués. DialKit écrit « Off/On » en dur : le texte visible est remplacé en CSS, le nom accessible reste « Off/On ».
- Un libellé DialKit vient de sa clé : pas de point, et une majuscule reçoit une espace avant elle (« Température · K »).
- `optimizeDeps.include: ['dialkit']` : une découverte tardive par Vite ré-optimisait React et laissait les onglets ouverts avec deux copies (« Invalid hook call »).

## Vérifications

- `tsc --noEmit`, `npm test -- --maxWorkers=1` (127 tests) et build réussis via Portly.
- Navigateur intégré, canonique et MetaHuman : ambiance, exposition au clavier, réinitialisation, coiffure (y compris « Sans cheveux »), mèches, détails de peau, peau vivante, pigments ; préférences enregistrées puis remises à leur état par défaut.
- Largeurs 1 440, 1 024, 768 et 375 px : aucun chevauchement libellé/valeur, aucun débordement horizontal, toutes les cibles ≥ 44 px.
