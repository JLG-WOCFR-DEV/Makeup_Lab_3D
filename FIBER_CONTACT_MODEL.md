# Contacts entre poils et paquets de mascara — fiber-groom-v3

Les nouveaux passages de goupillon sur gel sourcils ou mascara portent `fiber-groom-v3` dans MakeupLook v0.13. Le journal v1/v2 reste lisible ; ses coefficients ne changent pas. Le parseur exige un préfixe historique ordonné : v1, puis éventuellement v2, puis v3. L'activation conserve les champs, le masque, la densité, les réserves et le checkpoint `paint-f32-v2`.

## Géométrie

`StrandGroom` calcule la pose individuelle avec les coefficients v2, y compris sa tenue au temps du look. `FiberInteractions` ajoute ensuite des contraintes de contact uniquement aux régions ayant un geste v3 dans un calque visible. Seule la section racine reste ancrée ; la première section libre peut fléchir pour desserrer les voisinages denses. Les tubes gardent leurs UV, indices, diamètres et racines ; positions, normales, tangentes et bornes suivent la pose finale.

Chaque segment libre est une capsule, dont le rayon provient des sommets réels du tube dans le repère de la tête. Un arbre de boîtes englobantes élimine les paires éloignées. Sa topologie est construite une fois, puis ses boîtes sont remises à jour après chaque projection. La distance entre segments, et non seulement entre sommets, détecte aussi un croisement au milieu de deux segments. Les paires sont parcourues dans un ordre stable. Le correctif numérique `fiber-contact-dense-v1` alterne deux passes de séparation et une projection exacte de chaque longueur de segment, pendant 8 à 128 itérations. La sur-relaxation de 1,25 accélère la convergence ; un contact déplace chaque point d’au plus un demi-rayon combiné, même près d’une extrémité. Après la remise à longueur, le voisinage est reconstruit et la séparation est mesurée sur la pose finale. La répulsion vise une marge de 5 % du rayon. L’arrêt accepte au plus 4,5 % de résidu sur ce rayon avec marge : il reste donc au moins 0,275 % de jeu sur les rayons réels, et aucune pénétration réelle n’est acceptée. Les rayons réels, sans marge, servent aux diagnostics `remainingContacts` et `maxPenetration`.

Les tableaux de capsules et de paires sont réutilisés ; le tri numérique natif conserve les mêmes identifiants stables. Après la première passe, les paires entre deux fibres immobiles sont écartées et seules les longueurs des fibres déplacées sont reprojetées. Un contrôle global obligatoire valide tout arrêt : une paire omise pendant cette optimisation ne peut pas être oubliée dans le résultat. L’ordre de projection demeure déterministe.

Les racines ne sont jamais déplacées pour résoudre un conflit. Le court raccord entre la racine et la première section reste hors des capsules de contact, comme dans la version initiale ; des implantations superposées peuvent donc rester à cet endroit. Le plafond de 128 itérations ne garantit pas l’absence de pénétration pour toute géométrie possible ; `converged` et le résidu final signalent les cas non résolus. Les tests denses qualifient les parties libres, y compris la première section mobile et le maillage Float32 effectivement rendu. Il n'y a pas de détection continue des collisions au cours d'un déplacement rapide, ni de collision avec l'œil ou la peau dans ce modèle.

## Petits paquets de cils

Les groupes sont déterministes, par proximité des racines et direction des brins, au plus quatre membres. Leur rayon de voisinage est borné à 22 % de la longueur du brin le plus court. Les deux yeux et les rangées supérieure/inférieure sont séparés ; il n'y a pas de chaînage transitif en une grande touffe.

La couverture mécanique vient du liant réellement présent via `groom-coating.ts`, avec le même lecteur CPU/GPU qualifié pour v2. Le gel ne crée pas de paquets. Pour le mascara, le rapprochement dépend de la couverture locale et de celle des voisins ; les cils sans matière ne sont pas attirés. L'attraction augmente progressivement vers la pointe, jusqu'à 92 % de la cible centrale, puis la séparation conserve le volume des brins. La matière sèche conserve le regroupement puisque son liant reste présent. Le séchage renforce légèrement l'adhérence normalisée.

Les constantes de ce modèle sont dans `FIBER_CONTACT`. Elles ne décrivent pas une formulation mesurée. La matière n'est ni déplacée ni créée par la projection géométrique ; les budgets et solveurs de dépôt restent inchangés. Masquer un calque, réduire son opacité ou retirer du mascara modifie le regroupement via les champs courants.

## Worker et reproduction

Dans le navigateur, `FiberContactJob` exécute la projection dans un worker : un calcul en vol et une seule demande suivante, remplacée par la pose la plus récente. Les buffers transférés ne contiennent que la géométrie dérivée et les valeurs locales de couverture/humidité. Aucune donnée n'est envoyée sur le réseau. Les tests hors navigateur utilisent le même solveur synchrone.

Le goupillon continue de déformer les brins sans attendre le worker. Pendant un nouveau calcul, la dernière correction disponible accompagne cette pose ; la réponse exacte remplace cet aperçu après stabilisation. Une réponse périmée n'est jamais appliquée à un nouveau journal, une autre morphologie ou un autre style. La libération termine le worker et annule les demandes en attente. Un échec du worker est exposé dans les diagnostics et utilise le solveur local de repli.

Le cache couvre la pose, la matière et les attributs de section complets. Une section peut garder le même centre tout en changeant d'orientation : les seules positions de centres ne suffisent pas à valider un résultat. La réutilisation ne doit pas mélanger des centres d'une pose avec les normales d'une autre. À l'arrivée du résultat, tous les attributs concernés sont restaurés depuis cette pose avant projection, même pour un brin désormais immobile : cela efface les anciennes corrections de l'aperçu.

Le résultat stabilisé est dérivé du look et de la matière au temps sauvegardé, sans dépendre du nombre de frames. Aucun état de worker, sommet ou groupe propre à l'avatar n'entre dans le fichier `.makeup`. Pause/import/historique figent le temps ; annuler, changer de forme ou de style invalide les calculs concernés. La preuve navigateur attend séparément la relecture GPU et les contacts.

Ce sont des contraintes géométriques, pas une simulation complète de forces, friction, inertie ou capillarité. Les fibres restent procédurales et guidées par les cartes Epic. Les performances du studio complet et le plus grand journal admissible restent à qualifier.

## Correctif des zones denses du 3 novembre

Voir `benchmarks/2026-11-03-collisions-denses-rapport.md`. Le calcul précédent arrêtait la séparation après huit itérations, conservait une première tangente rigide et ne mesurait pas les collisions recréées par la remise à longueur. Le correctif change la résolution numérique v3, sans toucher aux coefficients d’adhérence, aux diamètres, aux champs de produit ni au format v0.13. Les poses v3 sont recalculées avec ce correctif à la lecture ; v1/v2 ne passent toujours pas par ce solveur.

## Accélération du 4 novembre — Lani

La projection dispose d'un noyau WebAssembly local, compilé en Float64 strict depuis `packages/fiber-contact-kernel/lib.rs`. Les paramètres, les capsules, l'ordre des paires et le critère d'arrêt restent ceux de `fiber-contact-dense-v1`. La référence JavaScript reste accessible et sert de repli si WebAssembly est indisponible. `ContactReport.backend` identifie le chemin réellement exécuté.

Le module est chargé paresseusement une seule fois dans le worker. Aucun état de contact d'une pose précédente n'est réutilisé pour changer le résultat. Les coordonnées et diagnostics sont comparés bit à bit à la référence, notamment sur les quatre poses coûteuses de Lani. Voir `packages/fiber-contact-kernel/README.md` pour la reconstruction et `benchmarks/2026-11-04-lani-collisions-rapport.md` pour les mesures.

La préparation réutilise les vecteurs et les tableaux de lissage des poils. Le paquet de travail est figé dès sa mise en attente, avant toute modification d'aperçu ; seule sa copie transférable est détachée. Le test de visée déjà effectué pour le survol sert également au geste courant. Ces changements ne modifient ni les échantillons de geste, ni l'ordre des calculs, ni les attributs stabilisés.

La reconstruction visuelle utilise ensuite `FiberReconstruction` pour appliquer par lot les centres et orientations déjà résolus aux sommets, normales et tangentes. Le noyau de reconstruction ne modifie pas le solveur de contacts et ne dépend pas de sa cadence. Les attributs sources de chaque réponse et l'invalidation des aperçus restent inchangés ; lire `benchmarks/2026-11-04-lani-reconstruction-rapport.md`.
