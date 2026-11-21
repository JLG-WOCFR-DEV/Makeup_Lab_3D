# Old Hollywood refait — 21 novembre 2026

Demande de l’utilisateur, jugeant le style raté. Il a fourni une capture du studio et deux références : un portrait des années 50, et un trait ailé noir avec une bouche rouge.

## Défauts de la recette draft7 (rejouée en base)

- **Paupière fermée** : le liner formait une large bande brune et brillante sur la paupière, au-dessus des cils, avec une bande de peau entre les deux.
- **Virgule** : elle partait d’abord vers le bas, puis remontait (crochet), et elle était détachée du trait.
- **Yeux ouverts** : l’aile n’était qu’une rayure fine, loin de l’œil.
- **Rendu** : le liner crème (`specular` 0,45) brillait, et la paupière restait luisante.

**Cause principale.** Les chemins du trait reprenaient ceux du smoky, environ 0,005 en v au-dessus du bord de paupière. Ils partaient de (0,2916 ; 0,6406), alors que le coin externe canonique (repère 33) est en (0,2801 ; 0,6244). L’aile démarrait donc au milieu de la paupière.

## Recette draft8

14 étapes, MakeupNeutral, WebGPU :

1. Teint, fondu et poudre, inchangés.
2. Contour froid, inchangé.
3. Rose léger sur le haut des pommettes.
4. Paupière matifiée au beige rosé.
5. Creux à peine ombré au taupe.
6. Sourcils au crayon brun foncé, trois passes.
7. `hollywood_trait` : eyeliner crème noir collé au bord de paupière. Les chemins sont relevés sur les repères 33, 246, 161, 160, 159, 158, 157 et 173, avec un décalage de 0,0018 en v. Le trait est fin au coin interne (rayon 0,004) et plus épais vers l’extérieur (0,0055).
8. `hollywood_aile` : aile pleine en triangle, peinte **œil ouvert** (une aile tracée paupière fermée se déforme en fourche à l’ouverture). Elle part du coin externe à environ 34°, vers la queue du sourcil, et s’effile à la pointe (rayon 0,003).
9. Fixation au fard noir mat (`fard-noir`, deux passes) : le noir est plus profond et le vernis du liner disparaît, par la réponse matière `cosmetic-surface-v1`.
10. Mascara, deux passes.
11. Crayon lèvres rouge.
12. Rouge carmin, deux couches.

## Résultat

- Les 14 étapes sont jouées, sans aucun point d’ancrage refusé ni erreur.
- Yeux ouverts, une aile noire nette part du coin externe et remonte.
- Yeux fermés, le trait suit la racine des cils et se prolonge en virgule continue, sans bande brune ni reflet.
- Nouveau journal rejouable : `old-hollywood.look.json`, v0.18, 129 gestes. Les six exemples s’ouvrent (`style-examples-drive`), et la suite complète passe (1 792 tests).

Captures : `output/look-templates-hollywood-2026-11-21/`. La base draft7 est dans `base/`, les essais dans `v8a` à `v8c`, et la version retenue est `v8c`.

## Limites

- **Sourcils** : le crayon brun foncé assombrit peu les sourcils clairs du Neutre. Les sourcils sombres et fournis des références relèvent de la teinte et du style de sourcils, qui sont des réglages de rendu hors look.
- **Aile** : elle reste plus fine que sur la deuxième référence.
- **Joues** : le rose est discret, et la bouche n’a pas de reflet satiné marqué.
- **Portée** : un seul visage et un seul moteur.
