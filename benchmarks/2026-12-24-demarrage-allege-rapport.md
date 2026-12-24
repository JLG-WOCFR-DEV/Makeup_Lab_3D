# Démarrage allégé (24 décembre 2026)

Demande : « allège le démarrage ». Le JS initial était à 572 o de son plafond.

| | Avant | Après | Plafond |
| --- | --- | --- | --- |
| JS initial (gzip) | 799 479 o | 666 297 o | 800 000 o |
| JS total (gzip) | 1 756 129 o | 1 758 623 o, long dégradé compris | 1 940 000 o |
| Pipelines au démarrage | 42 | 42 | 42 |

## Ce qui change

DialKit et `motion` (environ 130 Ko) ne servent qu'aux réglages. Ils quittent le premier fichier :

- `StudioInspector` charge `RenderDials` à la demande ; `BrushPalette` fait de même avec ses cinq curseurs (`BrushDials.tsx`).
- `dialkit-sheet.ts` réserve au démarrage la place de la feuille de style, `dialkit-styles.ts` la remplit ensuite. L'ordre
  des styles ne change donc pas.

## Contrôles

- Quinze écrans comparés entre l'ancien et le nouveau fichier (bureau et mobile, mise en page classique) : 0 écart de
  position, de style ou de texte, aucune erreur. La mise en page plein écran n'a pas été comparée ainsi.
- Temps d'accès au pinceau, quatre passages alternés, Mac chargé : 3,3 à 4,0 s avant, 3,3 à 3,7 s après. **Aucun gain de
  temps démontré** sur ce Mac ; le gain est en poids téléchargé.
- `lot6-render-detail-drive`, `lot6-a11y-drive` et `lot40-layout-drive` : en échec, aux mêmes points sur la version d'avant.
  Ces pilotes cherchent des éléments d'interface déplacés ou retirés depuis ; à remettre à jour dans un lot à part.

## Règle

Ne pas réimporter `dialkit` ni `motion` statiquement depuis un module du démarrage.

## Retour arrière

Remettre les imports directs de `RenderDials` et des curseurs de `BrushPalette`, puis la feuille de style dans `RenderDials.tsx`.
