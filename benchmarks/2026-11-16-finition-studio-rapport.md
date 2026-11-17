# Finition du studio — 16 novembre 2026

Ce lot répond aux retours sur le front, le pli du nez, le mascara, les styles Smoky et Douyin et l’encombrement de l’interface. Il prolonge la correction de capacité v0.15 et la surface continue v0.16 ; ces correctifs restent présents.

## Comportement livré

- La bordure polygonale du front et des tempes rejoint progressivement la peau. Le centre de l’outil peut dépasser l’ancien bord lorsque son empreinte reste en contact. L’estompe v2 agit aussi sur un film sec et conserve la matière hors contact sur le pinceau.
- Les deux poches externes des ailes du nez disposent d’un raccord de coordonnées ; les cavités des narines restent exclues. Un geste peut commencer dans la zone auparavant refusée.
- Le mascara au goupillon accroche une fibre réelle voisine et suit son coiffage et sa déformation. Il ne dépose pas sur la peau si aucune fibre visible n’est trouvée.
- L’estompeur indique le produit actuellement travaillé. Les trousses vides pour l’étape affichent comment choisir un produit puis « Ajouter à la trousse » ; l’apparition des outils est vérifiée après cet ajout.
- Le titre « Atelier / La matière prend forme » et l’étiquette MetaHuman sont retirés du visage. Le niveau graphique et les FPS se trouvent à gauche d’annuler/rétablir. Le bouton ouvre Rendu sans changer la qualité ; les réglages restent dans DialKit.

Le format v0.17 ajoute des marqueurs aux nouveaux gestes. Les UV sources, assets, masques canoniques, anciens gestes et champs ne sont pas réécrits. Une ancienne étude conserve son rendu à l’ouverture ; la finition s’active au premier nouveau geste compatible et reste annulable. Le cas réel du nez a été qualifié avec une ancienne étude v0.14. Les formats antérieurs ne sont pas migrés implicitement.

## Vérification des moteurs

Les rapports détaillés sont `2026-11-16-front-estompe-rapport.md`, `2026-11-16-nez-rapport.md` et `2026-11-16-mascara-contact-rapport.md`.

| Parcours | Résultat |
|---|---|
| Front sec, trois appuis réels, trois moteurs | Passage réussi ; saut visible initial réduit d’environ 86 % dans la scène témoin |
| Conservation, archive, undo/redo, ancien rendu | Champs et historique vérifiés ; retour au rendu ancien pixel-identique |
| Précision CPU/GPU de l’estompe | Écart maximal 2,38 × 10⁻⁷ |
| Deux poches du nez, trois moteurs | Un geste par côté, ancien préfixe intact, rechargement ancien/nouveau correct |
| Mascara, trois moteurs | 288/288 contacts par moteur, deux calques de cils seulement, peau/globes/arrière refusés |
| Géométrie | Neuf avatars ; UV/maillages d’origine préservés |

Le lot de régression racine couvre 146 tests sur 17 fichiers. Le premier lancement donne 142 réussites et quatre dépassements du délai de 5 s dans `layer-allocation` et `surface-contours`, sans échec d’assertion. Le relancement isolé de ces deux fichiers avec un délai CLI de 20 s réussit : 18/18. La configuration et les assertions ne sont pas modifiées. Les preuves ciblées supplémentaires de prélèvement et de mapping sont décrites dans les rapports spécialisés.

TypeScript et le build de production passent. React Doctor local termine avec les deux erreurs préexistantes dans `ShelfPanel.tsx` et 24 avertissements, comme avant ce lot ; aucun nouveau diagnostic ne subsiste dans `GraphicsStatus`. Aucun score distant n’est demandé.

## Interface et hébergement

Les parcours réels utilisent des profils vierges, en 1440 × 900 et 390 × 844. L’aide de trousse vide, l’ajout du premier produit, l’accès aux outils, la position de la barre graphique et l’ouverture de Rendu passent sans erreur. Les six cartes de styles et les douze produits Soft glam sont disponibles ; la coiffure Afro compressée et les dix-sept choix de coiffure sont également contrôlés.

Preuves locales : `output/gpt-sites/2026-11-16-finition/`. L’étude courante de l’utilisateur et son onglet ne sont pas modifiés.

Le Worker conserve les 355 objets R2 déjà publiés et tous les chunks du Site précédent, en plus du nouveau build. Les anciennes copies intégrées des scripts antérieurs sont retirées du manifeste pour borner sa taille. Aucun asset Epic supplémentaire n’est téléversé. Le dépôt racine n’est ni committé ni poussé ; seul le checkout dédié du Site est publié.

## Limites

Le raccord du nez comble les poches mais hérite des replis de la projection frontale ; ce n’est pas un nouvel atlas anatomique bijectif. La retouche du film est un modèle normalisé, sans calibration cosmétique. Le mascara validé améliore le contact et l’enduction existante, sans nouvel effet volumateur. La recette de chaque style reste expérimentale et n’est pas proposée comme un look automatique qualifié.

## Six recettes finales et publication

Le bundle final comprend le front, le raccord du nez et le contact du mascara. Les essais utilisent Neutre et WebGPU compute dans des profils vierges. Les six recettes draft5 donnent **56/56 étapes avec dépôt ou estompe, zéro refus, zéro ancre indisponible et zéro erreur navigateur**.

| Style | Étapes | Gestes enregistrés |
|---|---:|---:|
| Clean girl | 8/8 | 48 |
| Smoky classique | 11/11 | 58 |
| Old Hollywood | 8/8 | 124 |
| Latte | 8/8 | 45 |
| Soft glam | 12/12 | 108 |
| Douyin | 9/9 | 98 |

Le Smoky renforce la racine externe : luma 35,2 yeux ouverts / 67,1 fermés, contre 41,7 / 75,8 pour la recette précédente. Le Douyin obtient un centre à 45,2 contre 67,1 aux bords ; l’écart centre/bords de rouge moins vert passe de 9,66 à 32,23. Ces mesures décrivent des régions de cette scène fixe, pas un score de qualité universel. Les estompes utilisent réellement v2 et portent de la matière.

Les gros plans de fond de teint ne montrent plus la barre polygonale du front ni la poche non maquillée du nez. Les ombres anatomiques restent visibles. Les résultats complets et les limites stylistiques sont dans `2026-11-16-intensite-styles-rapport.md`.

GPT Site **version 7 publiée** : https://makeup-lab-3d.jewoc.chatgpt.site. Détails et identifiants dans `2026-11-16-sites-finition-rapport.md`.
