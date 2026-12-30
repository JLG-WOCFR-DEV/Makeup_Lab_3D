# Guides qui attendent leur tour, curseurs nommés (29 décembre 2026)

Deux défauts trouvés par la recette et les essais du site, un défaut d'accessibilité noté plus tôt. Les trois sont anciens.

## Corrections

- **Guide des lumières vide.** Ouvert pendant que le studio prépare ses shaders, il affichait « Le studio n'est pas prêt » et n'essayait plus. `captureLightingPreviews()` attend maintenant la fin de la préparation (60 s au plus). Une erreur du rendu se dit toujours tout de suite.
- **« Tracer » refusé** dans la même situation, au guide de liner : `traceGuide()` attend 15 s au plus. Vu une fois sur le site d'essai, sous forte charge ; cause probable, non reproduite à volonté.
- **20 curseurs sans nom** pour un lecteur d'écran (salon, implantation, lumière, guide de liner) : un libellé qui entoure une valeur (`<output>`) nomme cette valeur, pas le curseur. Chaque curseur porte maintenant son nom, et sa valeur avec l'unité.

## Contrôles

| Contrôle | État |
|---|---|
| Recette complète sur `4f458b8`, 56 contrôles | 54 validés ; deux en échec : « traits au démarrage » (délai dépassé, vert ensuite), « ombres du visage, douceur, sources » (premier défaut ci-dessus, vert après correction) |
| Contrôles touchés, relancés après la correction | validés : types, lint, format, tests rapides, budget, accessibilité bureau et mobile, mise en page bureau, lumière déplacée, ombres et sources, salon (deux), tête et regard, symétrie, traits au démarrage, exemples de styles |
| Recette complète après la correction | validé, en trois passages ([détail](2026-12-29-trace-guide-rapide-rapport.md)) |
| Nouveaux tests | `tests/control-names.test.ts`, attente du guide dans `tests/lighting-previews.test.ts` |
| `lot6-a11y-drive.mjs` | contrôle aussi le nom de chaque champ et bouton : 0 sans nom |
| Lecteur d'écran réel, téléphone | non exécuté |

## Retour arrière

Annuler ces changements dans `studio.ts` (`settled()` et ses deux appels) et les attributs `aria-label` des quatre panneaux. Aucun format ni réglage enregistré ne change.
