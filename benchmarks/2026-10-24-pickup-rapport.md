# Estompeur à réserve retenue — 24 octobre 2026

`brush-pickup-v1` prélève L/P/B/V sur la peau, conserve la charge entre les
gestes et la redépose dans une autre région du même produit. Le nettoyage
transfère cette charge vers un compteur retiré, sans modifier le visage ;
annuler et rétablir restaurent les deux états. Voir `PICKUP_MODEL.md`.

Les quatre preuves navigateur finales passent : noyau GPU, Studio WebGPU,
référence CPU sur WebGPU et CPU sur WebGL2. Les rapports `pickup-core`,
`pickup-gpu`, `pickup-cpu` et `pickup-webgl` de cette date contiennent les
conditions, les vérifications et les limites. Aucune erreur console.

- Écart maximal des champs CPU/GPU à 1024² : 7,719 × 10⁻⁷ ; réserve : 9,095 × 10⁻¹³.
- Bilan global Studio GPU : erreur 2,599 × 10⁻¹² ; CPU : 6,283 × 10⁻¹³.
- Checkpoint ZIP et continuation qualifiés ; aucun champ peint CPU sur le chemin GPU.
- Parcours réel de pointeur : deux gestes, nettoyage, annulation et rétablissement.
  Le bouton Nettoyer mesure 44 px de haut. Rapport `pickup-ui.json`, capture
  `output/playwright/pickup-controls.png`. Aucun accès à l’étude IndexedDB courante.
- Build et 82 tests passent (11 fichiers, un worker pour limiter la contention).
  Les 20 sommes de contrôle de l’archive initiale sont inchangées.
- React Doctor local : aucune erreur, trois avertissements visibles : complexité
  existante d’App et deux chargements de coiffures volontairement séquentiels
  pour borner la mémoire. Aucun envoi à l’API de score après refus de l’auto-review.

Les passes par blocs remplacent un premier noyau séquentiel. Le dernier relevé,
avec plusieurs preuves et projets actifs, donne des p95 d’attente de file GPU
de 38,7 / 37,1 / 22,1 ms pour des rayons .02 / .045 / .09 (neuf échantillons).
La soumission est de 0,4 / 0,9 / 0,3 ms. Ces mesures dépendent de la contention ;
elles ne qualifient ni un budget de trame, ni le 1080p pendant dix minutes.
Le relevé séquentiel conservé sert de trace de développement, pas de comparaison
contrôlée. Le scratch à 1024² occupe 327 696 octets et la réserve trois produits
96 octets ; les estimations de buffers ne sont pas des mesures de VRAM.

Le modèle reste normalisé : pas de séchage sur l’outil, ni de mélange entre
produits. Calibration, références visuelles, transport géodésique, coutures,
SSS/cornée, cache d’historique, qualification prolongée et pont image/vidéo
restent à poursuivre. Le P0 reste en cours.
