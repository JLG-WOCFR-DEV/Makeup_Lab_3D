# OP-30 · Scènes et pose tenue (`face-scenes-v1`) — 29 décembre 2026

Hors look et hors projet. Rien ne se joue sans un clic. **Où :** ⌘K › « Mode Shooting », ou menu Plus › Shooting sur mobile.

## Ce qui est ajouté

**Trois scènes**, jouées une fois, sur les 16 mouvements déjà cuits (aucun fichier ajouté) :

| Scène | Durée | Ce qu'elle montre |
|---|---|---|
| Sourire et regarder autour | 7,6 s | Regard à gauche, à droite, puis sourire franc |
| Écouter | 8 s | Sourcils levés, hochements, sourire discret |
| Se découvrir au miroir | 8,6 s | La tête tourne de 14° de chaque côté, les yeux restent sur le reflet ; petite moue, sourire |

- Les yeux partent d'abord (75 ms), la tête suit 110 ms plus tard en 0,7 s ; pendant qu'elle tourne, les yeux compensent et gardent leur cible. Un clignement accompagne tout changement de regard d'au moins 12°.
- Une scène part de la pose du moment et revient au repos exact. Un second clic l'arrête.

**Tenir une pose** : curseurs Sourire, Sourcils levés, Yeux plissés, Regard de côté, Regard vertical. La photo garde la pose. Curseurs du regard au centre : les yeux gardent leur vie, ou suivent la caméra si l'option est active.

**Un pinceau en main fait céder la pose** : le trait part toujours du visage au repos, même appuyé aussitôt. La pose revient avec l'outil Rotation ; une scène, elle, s'arrête. Toucher un curseur ou une scène passe en Rotation, et le panneau le dit.

**Mobile, portrait** : le panneau Shooting couvrait le visage. Il se pose maintenant en bas et la vue se recadre au-dessus, comme au salon de coiffure.

## Comment

`face-scenes.ts` est chargé avec le mode Shooting. Le réalisateur du visage (`FaceMotionDirector`) ne connaît qu'une interface, `FaceStage`, appliquée après la micro-vie. Constantes de `face-motion-v1` inchangées.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Types, lint, format, budget (29 pipelines, 0 en double) | validé |
| Tests rapides et lents, dont `tests/face-scenes.test.ts` (5) | validé |
| Scènes et pose tenue, neuf visages, bureau et mobile | validé |
| Contact visuel, plis et rougeurs, cheveux en mouvement, bijoux, symétrie, stabilisateur | validé |
| Salon, coupe longue et carré | validé |
| Démarrage et accessibilité, bureau et mobile | validé |
| Mise en page portrait (77), paysage (70), bureau (67) | validé après correction |
| Recette complète après ce lot | non exécuté |
| Téléphone réel, repli CPU (`?paint=cpu`) | non exécuté |

La mise en page a d'abord échoué trois fois :

- **Portrait, vrai défaut de ce lot.** Carte Shooting en bas et feuille mobile ouverte : la carte montait sous la barre haute, « Fermer » ne répondait plus. Elle rétrécit maintenant selon la place libre. Même correction, par précaution, pour la carte du salon, qui avait la même formule.
- **Paysage** (annuler à deux doigts) et **bureau** (recentrage) : échecs sur un Mac très chargé, réussis relancés seuls, sans changement de code. Un double tap en portrait a aussi échoué une fois, puis réussi. La charge est la cause probable, pas démontrée.

Le niveau de naturel des scènes n'est **pas jugé** : tout est mesuré par des nombres, aucune image n'a été regardée.

## Relevé au passage, non corrigé

Les curseurs du salon de coiffure ont un défaut que ce lot a évité pour les siens : dans un `<label>` qui contient un `<output>`, c'est le pourcentage qui porte le nom, pas le curseur. Un lecteur d'écran annonce donc un curseur sans nom. À corriger avec `htmlFor`.

## Retour arrière

Retirer `face-scenes.ts`, ses deux sections dans `ShootingStudio.tsx`, `performFace()` dans `studio.ts` et `FaceStage` / `perform()` / `stepStage()` dans `face-motion.ts`. Aucune donnée enregistrée n'est concernée.
