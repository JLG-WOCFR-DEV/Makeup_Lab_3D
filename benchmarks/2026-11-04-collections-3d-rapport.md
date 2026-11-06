# Collections, applicateurs 3D et pose libre — 4 novembre 2026

**Mise à jour du 5 novembre :** la revérification WebGPU laissée incomplète
ci-dessous est terminée sur Chrome for Testing, ainsi que les deux replis et
l'interface réelle. Voir `2026-11-05-collections-webgpu-rapport.md` et ses
mesures ; les constats du 4 novembre restent conservés comme historique.

## Résultat

L'inspecteur de droite propose neuf collections : blush, rouges à lèvres,
teint, poudres/lumière, fards/liners, gloss/baumes, sourcils, mascaras et faux
cils. Les 74 produits du catalogue sont accessibles, avec six objets 3D par
page. Cliquer un objet ou son bouton permet de l'inspecter, puis de choisir
un produit déjà dans la trousse ou d'ouvrir le compositeur avec ce produit.
Les faux cils utilisent les trois styles existants sur la rangée supérieure ;
le haut et le bas restent réglables séparément dans DialKit.

Douze applicateurs 3D suivent la pointe sur le visage. Les manches sont à
42 % d'opacité et les fibres à 22 %, sans ombres ni interception du picking.
Le contour reste visible ; aucune surbrillance de région n'est réintroduite.

Les nouvelles trousses utilisent `skin-application-v1`, MakeupLook v0.14 :
maquillage sur les huit régions de peau du visage/cou, rouges/gloss/baumes
sur les lèvres, mascara sur peau et cils. Les produits enregistrés restent
inchangés. Voir `SKIN_APPLICATION_MODEL.md`.

## Contrôles

- TypeScript et build Vite réussis. L'avertissement existant sur la taille du
  bundle principal demeure ; la scène de collection est chargée à la demande.
- Tests des 74 variantes : source historique inchangée, parsing v0.14,
  régions, paramètres, diamètre et applicateur recommandés conservés.
- Dépôt CPU 1024² sur front, cou et cils ; archive et rejeu bit à bit.
- Construction/libération des neuf types de présentoirs et des douze outils,
  transparence, absence d'ombre et point de contact contrôlés.
- Campagnes ciblées : 30 tests catalogue/routine/surfaces ; 46 tests
  projet/contact/prélèvement/rendu du gel ; 22 tests historique/coiffage.
  Ces campagnes se recoupent et ne constituent pas une exécution de la suite
  complète. Les tests du budget et du buffer entrelacé ont été rejoués après
  leurs corrections.
- React Doctor local, sans score ni envoi : zéro erreur sur les trois
  composants de collection/compositeur, une alerte conservée sur le gestionnaire
  du dialogue natif préexistant. L'analyse initiale d'App signalait aussi sa
  complexité préexistante.
- Parcours UI isolé : sélection du rouge carmin, ajout du mascara à une
  trousse vide, pose d'un style de faux cils. Présentoir tournant,
  pagination et boutons de sélection. Disposition mobile corrigée pour
  occuper toute la largeur, sans débordement horizontal ; cibles de 44 px.

La première qualification passe sur les trois moteurs (écart maximal des
champs GPU/CPU : 4,90 × 10⁻⁷ ; CPU sur WebGPU et WebGL2 : 0). Après les
corrections du buffer et du budget, le parcours final WebGL2 passe aussi
avec le gel sur la peau. La nouvelle exécution WebGPU reste bloquée en
compilation/rejeu dans le navigateur intégré, puis ses commandes CDP
expirent ; cette dernière réexécution n’est donc **pas qualifiée**.

Les mesures des moteurs sont conservées dans
`2026-11-04-collections-3d-mesures.json`. Les captures locales de revue sont
dans `output/collections-review/` (ignoré par git).

## Corrections révélées par les essais

L'ajout concurrent de l'UV de paupière animée faisait passer la peau à neuf
buffers de sommets, au-delà des huit de WebGPU. `neck-mapping.ts` entrelace
`neckUV`, `neckPaintValid` et `facePaintValid` dans un seul buffer. Les données
natives, les valeurs du mapping et ses règles de validité sont conservées ;
un test vérifie aussi l'écriture indépendante du drapeau de paupière.

La combinaison mascara + blush + gel + rouge + gloss occupait 2 074 467
cellules et dépassait les 2 000 000 autorisées par le format de checkpoint.
`applicationKit` vérifie maintenant ce budget en plus des six produits,
trois produits de peau et 32 calques. Les coûts sont qualifiés contre les
îlots immuables : peau 608 634, mascara 684 279, lèvres 86 460 cellules.
Les contrôles d'import et leurs limites restent inchangés. Le test interdit
la combinaison trop lourde avant mutation du Studio.

## Reproduction et limites

Construire `scripts/build-collections-proof.mjs` via un travail temporaire
Portly, puis servir `output/collections-harness` sur une origine isolée.
La racine exécute le parcours réel, avec `?paint=cpu` ou `?backend=webgl` pour
les replis. `/ui/` contient le build figé de l'interface. Le harness adapte
`requestAnimationFrame` et `scheduler.yield` à des timers pour le navigateur
masqué ; l'ordonnanceur du produit n'est pas modifié.

Aucun enregistrement ni import par sélecteur de fichier n'a été exécuté sur
l'étude principale. La preuve numérique n'écrit pas dans IndexedDB.
Les objets sont procéduraux et génériques ; aucune marque ni nouvel asset
Epic n'a été téléchargé. Le mapping reste expérimental, limité aux surfaces
existantes du visage/cou. Ce travail n'est ni une mesure 1080p, ni une
qualification complète du P0.
