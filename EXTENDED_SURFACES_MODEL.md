# Cou, duvet et cils — extended-surfaces-v1

MakeupLook v0.10 ajoute `p1-regions-v4` et `atlas-density-v3` pour une **nouvelle étude vide**. Les formats v0.1 à v0.9 restent lisibles avec leurs masques et leurs résolutions. Aucun projet ouvert n’est converti automatiquement.

## Atlas et matière

Les codes 1–9 sont conservés. Le cou (10) et les deux franges de cils (11–12) occupent trois rectangles inutilisés de l’atlas canonique, décrits dans `packages/domain/src/surface-cosmetics.ts`. Le test compare toutes les cellules déjà occupées de v3 : aucune ne change. Les trois nouveaux îlots ont une densité 2048 ; les neuf résolutions antérieures restent identiques. Les bits de restriction du geste sont ajoutés après les 23 sous-zones historiques.

Les champs, réserves et modèles de matière ne changent pas : dépôt fini, pigment/liant/véhicule, séchage, estompe et nettoyage utilisent les mêmes solveurs CPU/GPU. Les clés du cache incluent déjà le format, le masque, la densité, les produits et les contacts. Le projet conserve `paint-f32-v2` et ses contrôles d’intégrité ; les nouveaux gestes sont annulables et rejouables.

Neuf entrées de catalogue sont ajoutées : six teintes de fond de teint **Visage & cou**, un voile pour le duvet et deux mascaras. Aucun produit antérieur ni la trousse par défaut n’est modifié. Le catalogue est copié dans chaque nouveau look, comme auparavant.

## Cou

`scripts/prepare-neck-mapping.py` dérive `neck-mapping-v1` du GLB MakeupNeutral local : section de cou entre 141 et 151 cm dans le repère natif de l’export, avec exclusion du buste et du crâne. Un déroulé cylindrique est transféré aux cinq visages par les UV0 communs, jamais par les indices. Les sources Epic et les UV0/UV1 restent inchangés.

Les fichiers dérivés `neck-uv.<hash>.bin` et `neck-mapping.json` sont ignorés par git avec les autres assets d’avatar. Le chargement vérifie le hash du visage, le nombre de sommets, la taille et le SHA-256. Les coordonnées restent attachées à la peau lors de la morphologie. Les triangles traversant la couture arrière et ceux partiellement mappés sont exclus du picking et du rendu de peinture. Le cou n’inclut ni le décolleté ni une couverture sans couture à 360°.

## Duvet

Le produit porte `surfaceCosmetic: { model: 'fiber-coating-v1', kind: 'fuzz' }`. Ses calques vivent sur les joues et le teint, séparément des produits de peau. La composition lit sa couleur prémultipliée et sa couverture dans `fuzzNode()` sur GPU ou `compose().fuzz` sur CPU. Elle ne modifie aucun des trois buffers composés de peau.

Le dépôt colore et matifie la couche `sheen` du duvet existant, masquée par A de la texture SRMF Epic. La rugosité du voile converge vers 0,85. Ce duvet reste une approximation de rendu, **sans nouvelles fibres géométriques, flexion ou peignage physique** ; « Peau vivante » doit être active pour le voir. Le masque de peinture reste celui du visage : le dépôt peut être stocké dans une cellule où le masque SRMF du duvet est nul, auquel cas il n’est pas visible.

## Cils et goupillon

L'extension `fiber-groom-v2` / MakeupLook v0.12 permet de fléchir chaque cil séparément et de faire dépendre sa tenue du mascara présent. Voir [STRAND_GROOM_MODEL.md](STRAND_GROOM_MODEL.md). La version courante v0.13 ajoute les contacts et les petits paquets selon la quantité de mascara : [FIBER_CONTACT_MODEL.md](FIBER_CONTACT_MODEL.md). Les dépôts et îlots de la v0.10 gardent leurs modèles inchangés.

Le studio charge les cartes `epic-eyelash-cards-v1` déjà exportées pour chacun des cinq visages. Les hashes des fichiers et du visage sont vérifiés. Leur alpha conserve les espaces entre les fibres ; les trous n’interceptent pas le goupillon. Les cils ne participent au picking que pour un mascara et suivent les déformations locales du visage.

Chaque côté possède un îlot indépendant. Le mapping normalise les positions neutres X/Y de sa frange avec une marge de 1 %, puis reste fixé aux sommets. Il correspond aux cartes Epic installées ; ce n’est pas un mapping de groom Unreal ou de futurs styles de faux cils.

Le mascara porte `surfaceCosmetic: { model: 'fiber-coating-v1', kind: 'mascara' }`, famille crème, régions limitées aux cils. La couleur et la rugosité composées sont appliquées uniquement aux fragments couverts des cartes, jamais aux globes oculaires ni aux paupières. Le goupillon garde le contact elliptique orientable introduit avec les cosmétiques sourcils v0.9. Dans v0.10, il dépose le gel sourcils ou le mascara sans déplacer les poils ni créer de volume géométrique supplémentaire.

Extension du 3 novembre : [fiber-groom-v1](FIBER_GROOM_MODEL.md), dans MakeupLook v0.11, oriente les cartes de cils et de sourcils au passage du goupillon. Les racines restent fixes et le dépôt reste indépendant. Les anciens gestes v0.10 conservent leur comportement.

## Aides d’application

À la demande de l’utilisateur, aucune émission colorée de zone ne s’ajoute au mode **Matières**. Le curseur dessine seulement le contour du contact, avec centre transparent. La pastille nomme la zone effectivement visée ; une restriction est facultative et se retire avec « Toutes les zones du produit ». La vue **Régions anatomiques** reste une consultation explicite. Les cadrages **Cou** et **Yeux** complètent les vues existantes ; ils ne changent ni les champs ni les réglages de rendu mémorisés.
