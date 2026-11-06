# Balancement léger des pendantes — 3 novembre 2026

## Résultat

`pendant-sway-v1` anime les gouttes et barrettes des six emplacements de lobe. Le contrôle **Le rendu → Bijoux → Animer les pendantes** fige la pose courante ou reprend le mouvement. Les modèles, tailles et métaux individuels du lot précédent sont conservés.

La puce, la tige et le premier anneau restent rigidement attachés au lobe. La partie suspendue pivote sous cet anneau, au point natif `(0, −0,0027, 0,0007)` m. Le carrier conserve l'attache barycentrique UV0 existante ; les deux maillages partagent le même métal et héritent de la même taille. Les créoles, puces et piercings ne sont pas animés.

## Modèle de mouvement

- `jewelry-motion.ts` : deux oscillations lentes par axe, phase distincte pour chaque emplacement, enveloppe de démarrage quintique sur 1,5 s. Rotation composée bornée à moins de 2,6°.
- La phase avance à l'inverse de la racine carrée de la taille : une grande pendante est plus lente. La barrette garde un rythme légèrement différent de la goutte. L'intégration de la phase conserve la pose lors d'un changement de taille ou de métal.
- `JewelryMotionClock` est indépendante des cheveux et du maquillage. Une pause, un onglet caché ou un aperçu d'éclairage ne fait pas avancer cette horloge. Reprise sans rattrapage ; interruption d'au moins 250 ms ignorée, pas plafonné à 50 ms.
- L'absence de choix explicite suit `prefers-reduced-motion`. Le choix Oui/Non est mémorisé sous **`makeup-lab.jewelry-motion.v1`**. Il reste hors MakeupLook et hors `.makeup`, et ne réécrit pas les clés de bijoux v1/v2.
- Une modification de forme déplace et oriente les attaches, sans changer la phase du balancement ni déformer le métal. Le remplacement d'un avatar repart doucement du repos.

Il s'agit d'un mouvement procédural de présentation, sans simulation des forces, des collisions avec le cou/les cheveux ou des maillons articulés individuellement. La rotation de caméra n'est pas un mouvement de tête et ne provoque pas d'impulsion artificielle.

## Géométrie et ressources

`jewelry-earrings.ts` conserve les coefficients `ear-jewelry-v1`. La géométrie est séparée en attache fixe et corps suspendu ; son nombre de triangles ne change pas. La recomposition au repos diffère de moins de 1 nm dans l'espace natif à cause du recentrage Float32 autour du pivot.

Le mouvement ne modifie aucun tampon de sommets : seuls les quaternions des maillages suspendus changent. Rendu, ombres et raycasts natifs utilisent ces transformations. Les surfaces métalliques restent non maquillables. Chaque pendante ajoute un maillage, donc une soumission de rendu ; aucun nouveau matériau n'est créé par frame. Le cache reste limité aux quatre métaux et les deux géométries sont libérées au retrait/remplacement/destruction.

## Vérifications

### Tests et compilation

Commande : `npm test -- tests/jewelry.test.ts tests/jewelry-motion.test.ts --maxWorkers=1` via Portly.

**299 tests réussis** : 291 sur les bijoux et leurs attaches, 8 sur le mouvement. Le catalogue courant comprend neuf visages et 26 commandes de forme. Les vérifications couvrent leurs deux extrêmes, les pendantes aux tailles 60 % et 150 %, les poses de repos, le picking des parties mobiles et leur libération. Le mouvement reste borné pendant dix minutes simulées ; la durée et la pose concordent à 30, 60 et 144 Hz. Pause, reprise, suspension et valeurs temporelles non finies sont contrôlées.

`npm run build` et le typecheck final passent. Seul l'avertissement existant de taille de bundle demeure. La suite complète du dépôt n'a pas été relancée pour ce lot.

React Doctor local **0.9.14**, sans API de score : **0 erreur, 11 avertissements** (complexité des composants et points existants dans d'autres modules ; aucun dans les modules de bijoux). Un premier lancement avec une ancienne version locale 0.9.8 signalait aussi deux erreurs dans `brush-model.ts` et des exports de preuve ; ces sources n'ont pas été modifiées pour contourner ces diagnostics. Les deux sorties sont conservées dans `output/`.

### Moteurs réels

Preuve isolée : `scripts/build-jewelry-motion-proof.mjs`, `scripts/jewelry-motion-proof.ts`. Aucun accès à IndexedDB ni à l'étude courante.

| Parcours | Résultat | Visages | Erreur maximale d'attache |
| --- | --- | --- | --- |
| WebGPU compute / WebGPU | Réussi | 9 | 0 |
| CPU / WebGPU | Réussi | 9 | 0 |
| CPU / WebGL2 | Réussi | 9 | 0 |

Dans chaque parcours : mouvement visible des deux styles, attaches immobiles, pause pixel-identique, reprise effective, changement de forme/annuler/rétablir sans perte de phase, taille/métal sans réinitialisation, JSON du look et champs/réserves Float32 inchangés. Le navigateur de contrôle demandait réellement la réduction de mouvement : le défaut désactivé a été observé avant activation explicite.

L'arrière-plan est testé en simulant `document.hidden` et en émettant le véritable événement `visibilitychange` dans le harness. Le rAF du harness passe par `setTimeout` afin que le navigateur intégré masqué continue à compiler/rendre les preuves. Ce n'est pas une mesure de suspension native du navigateur.

Captures et vidéos de cinq secondes dans `output/jewelry-motion-2026-11-03/` ; rapports `gpu-report.json`, `gpu-cpu-report.json`, `webgl-report.json`. Gros plans goutte/barrette et vues après morphologie inspectés. Vidéos `goutte.mp4` et `barrette.mp4` issues de la capture du canvas.

### Interface

Studio de preuve figé `build-jewelry-ui-proof.mjs`, origine locale distincte de l'étude principale. Vérification CUA :

- défaut désactivé sous réduction de mouvement ; activation explicite conservée après rechargement ;
- choix d'une goutte, avec métal Or jaune et taille 90 % conservés ;
- pause au clavier (Espace), puis réactivation au pointeur ;
- commandes Oui/Non de **44 × 44 px** au bureau et à 375 × 812 ; largeur document 360 px, sans débordement horizontal ;
- captures de l'interface inspectées dans l'outil, sans fichier de capture UI archivé.

Aucune sauvegarde, peinture ou modification de préférence n'a été faite dans l'origine principale du Studio. Serveurs de preuve temporaires arrêtés après vérification. Aucun commit ni push.
