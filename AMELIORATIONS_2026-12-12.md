# Makeup Lab 3D · 120 pistes d’amélioration

**12 décembre 2026 · Inventaire produit et technique pour Opus**

[Feuille de route, preuves et consigne de départ](ROADMAP_2026-12-12_OPUS.md)

Le fil conducteur proposé est simple. Une personne doit pouvoir essayer une idée, corriger un détail et retrouver son travail intact sur un autre visage. La première nouveauté visible que je recommande est **« Essayer une variante »**. On garde l’original, on tente une autre bouche ou un autre liner, on compare à éclairage fixe et on choisit.

## Comment lire la liste

Chaque identifiant correspond à une amélioration indépendante. **Socle** indique un risque à traiter ou à mesurer. **Usage** indique une extension des fonctions actuelles. **Exploration** demande d’abord un prototype ou une décision de produit. La feuille de route sélectionne les actions à lancer et indique les dépendances. Les pistes restantes forment une réserve, sans engagement de livraison.

Le studio a déjà trois familles d’étapes, quatre groupes dans « Plus », des suggestions de zone en rotation, des favoris, un brouillon, une bibliothèque, des calques, un historique visuel, un coach, des défis, des effets FX, un mode Shooting, des exports et l’essayage photo et caméra. L’étagère 3D a déjà quitté l’interface principale. Les propositions ci-dessous partent de ces acquis.

## A · Fiabilité et qualité des versions — Socle

- **A01** Séparer dans les tests le nombre de triangles de peau, des accessoires et de la scène complète. Vérifier indépendamment les quatre rayons anatomiques, même si le total change.
- **A02** Vérifier les dépendances de chaque coupe SAFE-Hair avant de la proposer. Produire les masques de couverture manquants de manière reproductible et tester une ressource absente.
- **A03** Compléter la simulation des préférences de mouvement dans les tests de pose. Couvrir appui, allocation tardive, reprise et second doigt.
- **A04** Faire échouer un pilote qui reçoit un profil inconnu ou n’exécute aucun scénario. Afficher les profils réellement joués.
- **A05** Construire une matrice des exigences, tests, versions, appareils et preuves manquantes. Distinguer une mesure ancienne d’une recette du build actuel.
- **A06** Tester chaque écran d’échec au démarrage avec une action utile, y compris adaptateur absent, modèle incomplet et réseau coupé.
- **A07** Tester la perte du périphérique GPU pendant peinture, import, export et rejeu. Proposer une reprise à partir de la dernière étude valide.
- **A08** Produire un diagnostic local exportable avec versions, capacités, étapes et erreurs expurgées. Exclure portraits, repères, chemins privés et contenu du look.

## B · Vitesse, mémoire et autonomie — Socle

- **B01** Attribuer le poids gzip aux modules et aux données, y compris les workers. Mesurer séparément la mise à jour des dépendances et les modifications locales.
- **B02** Réduire les gros blocs de géométrie des bijoux par encodage compact sans perte ou mutualisation. Comparer octets transférés, décodage, normales et rendu.
- **B03** Mesurer à froid et à chaud le temps jusqu’au premier trait visible, avec détail réseau, décodage, compilation et allocation.
- **B04** Garantir qu’un premier appui pendant le chargement donne un seul trait au bon endroit, ou une annulation explicite si le contexte change.
- **B05** Qualifier dix minutes de travail en 1080p. Distinguer rotation, dépôt, estompe, historique et repos pour isoler les saccades.
- **B06** Mesurer après vingt changements de visage et de coupe les textures, buffers, workers et objets encore vivants. Traiter les allocations qui s’accumulent.
- **B07** Stabiliser la qualité automatique par paliers mesurés. Préserver la résolution du geste puis restaurer les détails au repos sans oscillation.
- **B08** Comparer KTX2, ASTC et textures de référence sur matériel compatible. Prévoir un retour transparent à la source vérifiée en cas de format indisponible.

## C · Projets, historique et confiance — Socle

- **C01** Montrer l’heure du dernier brouillon réellement écrit. En cas d’échec persistant, signaler le risque et proposer Réessayer ou Exporter sans interrompre le geste.
- **C02** Indiquer l’espace disponible quand le navigateur le fournit et le poids des études. Proposer un nettoyage choisi, sans suppression automatique.
- **C03** Garder deux générations de brouillon avec rotation atomique si le quota le permet. Revenir à la dernière archive valide après interruption.
- **C04** Détecter deux onglets modifiant la même étude. Préserver les deux versions quand une écriture est devenue obsolète.
- **C05** Ajouter « Essayer une variante » depuis un point de l’historique, avec une copie nommée, une origine identifiable et un retour en un geste.
- **C06** Offrir une corbeille locale pour les looks, avec taille, restauration et vidage explicite.
- **C07** Sauvegarder et restaurer plusieurs études sélectionnées. Vérifier chaque archive, afficher les doublons et laisser choisir avant toute écriture.
- **C08** Présenter avant import un résumé du projet et des incompatibilités. Un fichier refusé doit laisser l’étude, le brouillon et l’historique intacts.

## D · Mobile, navigation et accessibilité — Usage

- **D01** Mesurer les gestes nécessaires pour reprendre une teinte, changer d’outil et annuler. Proposer dans la capsule un seul raccourci facultatif vers la dernière action utile.
- **D02** Rendre le placement des commandes réversible pour la main gauche ou droite. Tester pouces, encoches, clavier virtuel et paysage court.
- **D03** Proposer une loupe décalée au-dessus du doigt pour les lèvres et l’eyeliner. Conserver le point de contact réel pendant le zoom.
- **D04** Éviter les traces accidentelles en passant d’un doigt à deux. Tester les contacts décalés, les annulations système et le retour à un doigt.
- **D05** Garder la position de défilement, le produit et le cran de feuille par étape. Revenir au bon élément après fermeture d’une modale.
- **D06** Donner un accès tactile explicite à toute action disponible par survol, pression longue ou raccourci. Vérifier les cibles de 44 px et les chevauchements.
- **D07** Vérifier au clavier et au lecteur d’écran l’annonce de la zone, de la teinte, du statut du projet et du focus. Fournir une alternative au glissement seul.
- **D08** Tester zoom de texte, contraste variable du verre, opacité, mouvement réduit et perception des couleurs. Doubler les codes colorés d’un nom ou d’une forme.

## E · Précision du geste et applicateurs — Usage

- **E01** Grouper les recharges automatiques d’un appui pour qu’Annuler retire le geste perçu. Conserver le détail physique et les anciens journaux.
- **E02** Afficher une alerte progressive avant la limite des 2 000 gestes et proposer une copie de travail. Ne jamais tronquer l’historique en silence.
- **E03** Prototyper une réserve constante versionnée pour les longs aplats. Comparer régularité, masse déposée et longueur de journal avec le mode actuel.
- **E04** Permettre une courbe de pression personnelle et un essai à blanc au stylet. Mesurer l’inclinaison disponible et prévoir le comportement sans capteur.
- **E05** Enregistrer ses propres préréglages de pinceau avec taille, débit, charge et stabilisation. Signaler les incompatibilités avec le produit choisi.
- **E06** Adapter le lissage à la vitesse sans arrondir la pointe d’un trait. Mesurer retard du curseur et erreur sur une courbe de référence.
- **E07** Montrer l’empreinte sur la peau courbe, y compris pour un pinceau biseauté. Comparer le contour annoncé au dépôt réel.
- **E08** Ajouter un guide de liner ajustable par trois points avec aperçu, symétrie facultative, édition indépendante des côtés et annulation unique.

## F · Calques et retouches — Usage

- **F01** Isoler temporairement un calque puis restaurer exactement les visibilités précédentes.
- **F02** Verrouiller un produit ou une région pour éviter les retouches accidentelles. Expliquer pourquoi le pinceau est bloqué.
- **F03** Dupliquer une zone sur une variante et y essayer un autre produit sans toucher au côté opposé.
- **F04** Lier temporairement les deux côtés pour régler l’opacité ou remplacer une teinte, avec un aperçu des zones affectées.
- **F05** Ajouter un masque non destructif peint à la main. Distinguer cacher, effacer la matière et prélever au coton.
- **F06** Donner un nom aux groupes de produits et filtrer les calques visibles, peints ou actifs sous le pointeur.
- **F07** Prévisualiser un changement d’ordre de finition sur une copie. Définir quels produits peuvent être déplacés sans réinterpréter un mélange physique.
- **F08** Comparer deux variantes à pose, cadrage et lumière verrouillés, avec rideau et touche de bascule instantanée.

## G · Anatomie et portabilité — Socle

- **G01** Rejouer dix trajectoires sur chaque visage, de face et de profil. Mesurer les dépôts hors masque, y compris commissures et bord des cils.
- **G02** Suivre le même point entre œil ouvert et fermé, sourire et repos. Distinguer glissement UV, déformation normale et dérive du tracé.
- **G03** Vérifier les coutures aile du nez, mâchoire, cou, tempe et lisière sous plusieurs angles. Quantifier couverture, discontinuité et double dépôt.
- **G04** Mesurer la largeur physique du même pinceau sur des zones très déformées. Tester une compensation locale qui conserve la quantité déposée.
- **G05** Automatiser les contrôles gauche/droite avec miroir, changement de visage, UV1 inversé et vue arrière.
- **G06** Définir un mode diagnostic qui colore uniquement les UV repliés ou ambigus et indique l’îlot choisi par le raycast.
- **G07** Faire voyager le même look entre deux topologies puis vers la projection photo sans repeindre. Mesurer les erreurs par région.
- **G08** Ajouter des cas extrêmes de morphologie avec mouvements combinés et contraintes de non-intersection sur yeux, lèvres, dents et accessoires.

## H · Matières, teintes et rendu — Usage

- **H01** Étalonner poudre, crème et gloss à gestes identiques. Mesurer couverture, diffusion, brillance, temps de séchage et réponse à la pression.
- **H02** Contrôler le bilan de pigment, liant et véhicule après dix estompes, prélèvement et séchage. Comparer CPU, GPU et noyaux Rust pertinents.
- **H03** Étendre les recettes étalonnées aux neuf visages sous trois éclairages. Repérer les teintes qui disparaissent ou écrasent le relief.
- **H04** Isoler l’effet de la résolution d’atlas sur les paillettes de paupière. Comparer nombre, énergie et stabilité en mouvement sur deux looks témoins.
- **H05** Vérifier les halos et reflets mouillés en rotation, derrière une mèche et sur la pommette. Corriger les scintillements sans augmenter globalement l’intensité.
- **H06** Comparer le rendu de peau en gros plan avec et sans pores, duvet et sébum. Moduler leur visibilité selon la couvrance et la distance.
- **H07** Améliorer le raccord rouge, gloss et bord humide de la lèvre en mouvement. Préserver les plis fins sans colorer les dents.
- **H08** Unifier les commandes de rendu de l’ambiance FX avec DialKit. Garder l’accès depuis l’Atelier et vérifier le retour exact à l’éclairage initial.

## I · Personnage, coiffure et accessoires — Usage

- **I01** Mesurer les trous du carré court par transmittance de l’atlas sur plusieurs têtes, angles et niveaux de détail. Suivre séparément trous géométriques et transparence.
- **I02** Tester une correction locale de la raie et de la bande frontale, versionnée, avec garde contre les cheveux qui avancent sur le visage.
- **I03** Tester contact cheveux, oreille, cou, épaules et boucles pendant un mouvement rapide. Réserver la sonde de collision au diagnostic.
- **I04** Stabiliser mèches fines et cheveux bouclés en mouvement. Mesurer scintillement, traînées temporelles et variation de volume au changement de qualité.
- **I05** Comparer, sur une même coupe autorisée, cartes et mèches natives à densité perçue comparable. Mesurer temps, mémoire et coût de préparation.
- **I06** Prévoir des coiffures supplémentaires par texture et longueur avec essais sur toutes les morphologies, provenance et droits de diffusion documentés.
- **I07** Proposer plusieurs états de présentation du buste et de la tenue, avec couleurs neutres pour juger le teint. Écarter les vêtements du raycast cosmétique.
- **I08** Prototyper des retouches asymétriques du visage et des sourcils avec limites, réinitialisation par côté et contrôle des attaches des bijoux.

## J · Photo et caméra — Socle

- **J01** Vérifier l’arrêt des pistes et du worker après refus, fermeture, veille, changement de caméra et erreur tardive. Contrôler les requêtes sortantes.
- **J02** Instrumenter la chaîne acquisition, détection, projection, composition et affichage. Compter les images distinctes, les pertes et l’âge du résultat.
- **J03** Conserver la trame la plus récente pendant le calcul, comparer plusieurs résolutions de suivi et préserver l’export avant/après de la même trame.
- **J04** Tester cinq séquences comprenant rotation, sourire, bouche ouverte, clignement et perte puis retour du visage. Mesurer dérive et tremblement.
- **J05** Masquer le rendu quand la confiance est insuffisante ou quand plusieurs visages rendent le choix ambigu. Expliquer comment reprendre.
- **J06** Prototyper des masques d’occlusion pour lunettes, main et mèches avec mesure des faux masquages sur les paupières.
- **J07** Offrir sur un cliché un ajustement manuel local de quelques points lorsque la détection échoue, sans les enregistrer dans le projet.
- **J08** Permettre de figer la compensation de lumière et de doser séparément teint, yeux et lèvres. Rendre explicites les finis que l’essayage ne reproduit pas.

## K · Apprentissage, styles et créativité — Usage

- **K01** Proposer un premier exercice de moins d’une minute sur une copie jetable. Terminer par le geste Annuler puis la sauvegarde volontaire.
- **K02** Transformer une étude en recette annotée et rejouable, avec étapes nommées, produits et points de reprise.
- **K03** Expliquer la différence entre le tracé attendu et le tracé obtenu par un seul conseil contextualisé sur direction, pression ou placement.
- **K04** Donner au Défi un mode entraînement sans note et une progression personnelle locale. Expliquer les composantes du score et leurs limites.
- **K05** Décliner un style en trois intensités avec recette adaptée à la carnation. Conserver la couleur originale à la demande.
- **K06** Créer des exercices spécialisés, du dégradé de lèvres à l’eyeliner sur paupière tombante, avec réussite vérifiée œil ouvert et fermé.
- **K07** Permettre de verrouiller un produit ou une harmonie dans « Inspire-moi », puis régénérer uniquement les autres propositions avec graine rejouable.
- **K08** Éditer un motif de strass par groupe, courbe, espacement et taille, avec aperçu sur les deux profils et retrait en une action.

## L · Catalogue, recherche et organisation — Usage

- **L01** Rechercher produits et teintes par nom, famille, fini, couvrance ou sous-ton, avec synonymes français et recherche sans accents.
- **L02** Proposer des équivalences quand un produit manque dans la trousse. Expliquer couleur, fini et compatibilité de zone avant remplacement.
- **L03** Comparer plusieurs teintes sur une même petite zone du visage à épaisseur et lumière fixes, sans créer de gestes permanents.
- **L04** Enregistrer plusieurs trousses locales par usage avec favoris épinglés et export limité aux produits nécessaires.
- **L05** Conserver les proportions d’un mélange de la palette pour le reprendre, le modifier et comparer les deux résultats.
- **L06** Afficher les produits réellement visibles dans un look et retrouver les études utilisant une teinte donnée.
- **L07** Ajouter dossiers ou étiquettes, tri, recherche et favoris aux études. Charger les vignettes à la demande pour les grandes collections.
- **L08** Permettre une commande unique « retrouver ce que j’utilisais » avec l’étape, l’applicateur, la teinte et le cadrage précédent.

## M · Présentation, exports et partage — Usage

- **M01** Générer une fiche de look imprimable avec palette, zones, ordre des gestes et variantes, sans inclure de portrait par défaut.
- **M02** Préparer une planche avant/après multi-éclairage avec cadrage, balance et libellés identiques entre variantes.
- **M03** Donner au Shooting une courte chronologie de poses, durées et transitions. Permettre de revoir une boucle sans modifier la scène de travail.
- **M04** Ajouter un aperçu des zones sûres pour les cadrages carré, portrait et vertical, avec choix du fond et du texte.
- **M05** Vérifier codecs, taille et mémoire avant export vidéo. Proposer une résolution inférieure ou une séquence d’images en cas d’indisponibilité.
- **M06** Rendre l’export annulable avec progression par phase, nettoyage des ressources et restauration de la pose même après erreur.
- **M07** Exporter un paquet de recette partageable hors ligne contenant le minimum nécessaire. Lister les dépendances manquantes et exclure les assets non redistribuables.
- **M08** Proposer un contrôle de cohérence colorimétrique entre aperçu, PNG, vidéo et réimport. Documenter les écarts de profil et de compression.

## N · Architecture et exploitation — Socle

- **N01** Extraire progressivement de App.tsx la coordination des modales et des commandes, puis de studio.ts un seul cycle de vie à la fois, avec tests d’intégration.
- **N02** Partager un registre d’actions entre palette, raccourcis et menu mobile. Tester la disponibilité, les états désactivés et le retour du focus.
- **N03** Partager des jeux de référence déterministes TypeScript, Rust et WASM pour les contrats qui évoluent. Comparer champs, décisions de validation et migrations.
- **N04** Vérifier les manifestes des modèles, hashes, tailles, licences, textures manquantes et doublons avant toute version candidate.
- **N05** Maintenir une commande locale de recette rapide et une campagne complète séquentielle. Faire remonter le premier échec utile et conserver les résultats bruts.
- **N06** Tester la compatibilité des anciens onglets, des liens d’exemple et des fichiers locaux après mise à jour. Préparer un retour à la version précédente.
- **N07** Consolider les consignes actuelles dans un index daté avec renvois aux décisions remplacées. Éviter qu’un ancien rapport réintroduise WebGL2 dans le studio.
- **N08** Appliquer la politique de connexions locales aux bancs pertinents et vérifier les différences développement/production. Tester le fonctionnement sans service tiers.

## O · Extensions à prototyper — Exploration

- **O01** Préparer un mode hors ligne sélectif avec estimation de place, choix des visages, retrait et mise à jour d’une bibliothèque locale.
- **O02** Prototyper la reprise sur un autre appareil par transfert explicite d’une archive vérifiée avec résolution des conflits.
- **O03** Mesurer le studio GPUI complet sur écran à haute fréquence et stylet physique. Comparer le délai de bout en bout avec le Web pour une tâche identique.
- **O04** Ouvrir puis réexporter une étude de référence entre Web et natif. Signaler les fonctions que le natif ne peut pas conserver avant toute modification.
- **O05** Tester un seul noyau Rust partagé supplémentaire là où les mesures révèlent un coût. Chiffrer le chargement WASM et la maintenance économisée.
- **O06** Explorer l’usure du maquillage au fil du temps et les transferts localisés par contact avec un modèle optionnel et reproductible.
- **O07** Prototyper des matières artistiques supplémentaires, par exemple un liner graphique en relief ou une nacre orientée. Comparer leur utilité et leur coût à ceux de l’Atelier FX.
- **O08** Étudier la localisation de l’interface, des tutoriels et des noms de teintes avec tests de textes longs et formats numériques régionaux.

## Répartition des pistes par lot

Les 16 lots couvrent 74 pistes, dont plusieurs à évaluer par un essai avant de décider de leur mise en œuvre. Les 46 autres restent en réserve. Les numéros OP renvoient à la [feuille de route](ROADMAP_2026-12-12_OPUS.md).

| Thème | Pistes retenues et lots associés | Réserve |
|---|---|---|
| A · Fiabilité et qualité des versions | A01, A02, A03 → OP-02 · A04, A05 → OP-01 · A06, A07, A08 → OP-05 | — |
| B · Vitesse, mémoire et autonomie | B01, B02 → OP-03 · B03, B04 → OP-06 · B05, B06, B07 → OP-06, OP-11 · B08 → OP-03, OP-11 | — |
| C · Projets, historique et confiance | C01, C02, C04 → OP-04 · C05 → OP-08 · C08 → OP-04, OP-05 | C03, C06, C07 |
| D · Mobile, navigation et accessibilité | D01, D03, D05 → OP-09 · D02, D04, D06, D07, D08 → OP-09, OP-11 | — |
| E · Précision du geste et applicateurs | E01, E02 → OP-06 · E08 → OP-15 | E03, E04, E05, E06, E07 |
| F · Calques et retouches | F01, F02, F04 → OP-10 · F08 → OP-08 | F03, F05, F06, F07 |
| G · Anatomie et portabilité | G01, G02, G03, G04, G05, G07 → OP-07 · G08 → OP-14 | G06 |
| H · Matières, teintes et rendu | H01, H02 → OP-07 · H03 → OP-07, OP-13 · H04, H05, H08 → OP-13 | H06, H07 |
| I · Personnage, coiffure et accessoires | I01, I02, I03, I04, I05 → OP-14 · I07 → OP-02 | I06, I08 |
| J · Photo et caméra | J01, J02, J03, J04, J05, J08 → OP-12 | J06, J07 |
| K · Apprentissage, styles et créativité | K02, K03 → OP-15 | K01, K04, K05, K06, K07, K08 |
| L · Catalogue, recherche et organisation | L03 → OP-10 · L05 → OP-15 | L01, L02, L04, L06, L07, L08 |
| M · Présentation, exports et partage | M01 → OP-15 | M02, M03, M04, M05, M06, M07, M08 |
| N · Architecture et exploitation | N02 → OP-09 · N03 → OP-16 · N04 → OP-02 · N05 → OP-01 · N08 → OP-12 | N01, N06, N07 |
| O · Extensions à prototyper | O03, O04, O05 → OP-16 | O01, O02, O06, O07, O08 |

## Limites de l’inventaire

Ces pistes viennent du code, des essais ciblés et des rapports locaux. Elles ne constituent ni une étude d’usage ni une liste de défauts reproduits. Pour départager deux idées, observer d’abord le même parcours avec des personnes débutantes et expérimentées, sur ordinateur et téléphone. Relever les erreurs, le temps avant le premier résultat et la capacité à revenir en arrière sans aide.
