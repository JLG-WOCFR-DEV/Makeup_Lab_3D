# Projet .makeup — makeup-project-v1 et v2

Le fichier conserve un `MakeupLook` et un état numérique exact de ses champs.
Il ne contient ni maillage d’avatar, ni texture native de peau, ni portrait, ni vidéo,
ni landmarks de caméra. L’avatar reste une ressource séparée du studio.
Cette note complète les contrats historiques sans les modifier.

## Archive

ZIP avec quatre entrées obligatoires et aucun chemin supplémentaire :

| Entrée | Contenu |
| --- | --- |
| `manifest.json` | `format: makeup-project-v1` ou `makeup-project-v2`, tailles et SHA-256 des trois autres fichiers ; profil de forme en v2 |
| `look.json` | MakeupLook v0.1 à v0.16, validé par le parseur du domaine |
| `paint.json` | `format: paint-f32-v1` ou `paint-f32-v2`, disposition, horloge, gestes, hash du masque, canaux, encodage et réserve si présente |
| `paint.bin` | Champs Float32 sans perte, little endian |

L’émetteur utilise ZIP STORE, sans compression. Le lecteur accepte aussi
DEFLATE. Il refuse les entrées dupliquées, les chemins inconnus et les versions
non reconnues. Les hashes détectent une corruption ; ce ne sont pas des signatures
d’auteur. Limites : fichier et contenu décompressé à 48 Mio pour les looks jusqu'à
v0.14, 96 Mio pour v0.15/v0.16 (depuis le 15 novembre 2026), descripteurs à 64 Kio,
puis validation des tailles, des nombres flottants et du bilan matériel.
La v0.15 étend seulement la capacité à 64 calques et 4 000 000 de cellules ;
les versions précédentes restent à 32 calques et 2 000 000 de cellules.
Le plafond ZIP global est vérifié avant décompression, puis celui de la version
du look avant allocation des champs Float32. Voir `LAYER_ALLOCATION_MODEL.md`.
Le lecteur ZIP du navigateur s’exécute dans un worker terminé au bout de dix
secondes si nécessaire ; une lecture refusée conserve l’étude ouverte.

## Champs et disposition

Les tuiles rectangulaires suivent l’ordre des calques du look. Chacune possède
`id`, `regionCode`, `x`, `y`, `width`, `height`, `offset`. La disposition est
recalculée depuis le masque canonique au chargement ; elle doit être identique.
Le SHA-256 du masque doit correspondre au masque courant du studio.

Pour N cellules, le format `paint-f32-v1` de `paint.bin` contient exactement 20 × N octets :

1. N valeurs Float32 little endian du champ scalaire historique.
2. N groupes de quatre Float32 little endian : pigment, liant, véhicule,
   véhicule + matière libérée.

Le format `paint-f32-v2`, requis par MakeupLook v0.5, conserve ce préfixe
inchangé et ajoute huit Float32 par produit, dans l’ordre de `look.products` :
L/P/B/V portés sur l’estompeur, puis L/P/B/V retirés par nettoyage. Les valeurs
de l’outil sont des intégrales UV normalisées, distinctes des densités du visage.
Sa taille exacte est `20 × N + 32 × nombreProduits` octets. Le descripteur
`brush` contient `model: brush-pickup-v1`, `productIds`, `cleanCount` et les huit
noms de canaux. La capacité portée, les valeurs et le nombre de nettoyages sont
contrôlés avant toute mutation. Voir `PICKUP_MODEL.md`.

Les anciennes versions gardent `paint-f32-v1`. Le lecteur refuse une réserve
dans ce format historique ou un état v0.5 sans sa réserve v2. La version du
checkpoint ne détermine pas celle du conteneur ZIP.

Les gestes de coiffage v0.11/v0.12 conservent leur marqueur dans `look.json`.
La géométrie des poils est reconstruite depuis ce journal et, pour la tenue
individuelle v0.12, depuis les champs matière au temps sauvegardé. Aucun buffer
de sommets n'est archivé. Voir `STRAND_GROOM_MODEL.md`. La v0.13 ajoute les contacts
entre brins et les petits paquets de mascara ; leurs groupes et résultats de worker
sont également reconstruits, sans nouveau buffer dans l'archive. Voir `FIBER_CONTACT_MODEL.md`.

## Forme du visage

Le manifeste `makeup-project-v2` possède exactement `format`, `files` et
`faceProfile`. Celui-ci contient `model: local-face-shape-v1` (onze paramètres),
`local-face-shape-v2` (seize) ou `local-face-shape-v3` (vingt-six), avec l’ensemble
exact des paramètres bornés de sa version décrit dans `FACE_SHAPE_MODEL.md`.
Les modèles historiques sont lus sans migration implicite. Un préréglage conserve
ses valeurs, sans identifiant de portrait. Le profil reste séparé de `look.json`.
Les quatre entrées ZIP et leurs hashes restent identiques ; le manifeste est
borné à 64 Kio. La validation du profil précède toute mutation du Studio.
Les hashes détectent une corruption, sans authentifier les choix de forme.

Les nouveaux projets incluent ce profil, même neutre. Le lecteur conserve v1,
qui restaure sa forme neutre historique. Un import de gestes JSON conserve la
forme déjà ouverte ; cet export ne contient que le maquillage. Aucun profil
de caméra, maillage, photographie, rig ou identité DNA n’est ajouté.

Le quatrième canal est un bilan conservé pendant le séchage. Ce n’est ni une
couleur, ni directement la matière libérée. Tous les champs sont finis et
non négatifs. L’horloge et le nombre de gestes doivent correspondre au look.
Le prototype refuse les valeurs supérieures à 10⁶ par cellule et un bilan
inférieur au véhicule au-delà de la tolérance numérique documentée dans le code.

À 1024², les six calques courants occupent 87 296 cellules, soit 1 745 920 octets
de champs. Ce nombre n’inclut pas les autres ressources GPU et ne mesure pas
la VRAM. Le Float32 évite la quantification des champs qu’un export half-float
introduirait ; l’ancien contrat conceptuel r16f n’est pas réinterprété.

## Capture et reprise

La capture termine le geste actif et gèle brièvement le temps logique et les
commandes pendant la copie des champs. Le rendu continue. Les deux buffers GPU
sont relus ensemble ; le repli CPU est compacté dans la même disposition. Le
budget du pinceau et les ticks restent dans le look. Le temps reprend après
la sauvegarde s’il était en lecture ; l’import se place en pause.

Une reprise .makeup valide initialise directement les champs du nouveau moteur.
Elle ne rejoue pas le journal. Celui-ci reste éditable et sert aux annulations
et rétablissements suivants. Ces actions rejouent encore le journal complet ;
un cache périodique de checkpoints pour accélérer undo/redo reste à réaliser.
Une carte sauvegardée préserve les valeurs numériques ; elle ne garantit pas
des pixels identiques sur toutes les cartes graphiques ou versions de rendu.

Les imports JSON conservent leurs solveurs et sont reconstruits par rejeu.
La v0.4 conserve aussi les événements d’étalement. Les canaux et le format
`paint-f32-v1` restent identiques ; les buffers de travail du solveur ne sont
pas archivés. Voir `FLOW_MODEL.md`. Import/rejeu et historique v0.4 sont
asynchrones et cèdent la main entre tranches de simulation.
La v0.5 conserve également les nettoyages horodatés et ancrés dans l’historique.
Son import exact restaure la matière portée et retirée ; le rejeu JSON la
reconstruit depuis des estompeurs vides. Le travail asynchrone cède aussi la
main pendant un long geste en pause, sans changer l’ordre des empreintes.
`look.checkpoints` reste vide dans les schémas historiques ; le checkpoint exact
est une ressource du conteneur .makeup, sans changer le sens du format v0.3.
Les futures évolutions de canaux, de disposition ou d’équations doivent porter
un nouveau nom de format ou de modèle.

## Stockage du navigateur

Depuis le 4 novembre, les nouvelles trousses peuvent contenir les produits
`skin-application-v1` de MakeupLook v0.14. Leurs régions et paramètres sont
conservés dans le look ; aucune migration des produits enregistrés n'est faite.
Le conteneur `.makeup` v2 et les buffers `paint-f32-v2` restent identiques.
Voir `SKIN_APPLICATION_MODEL.md`. Les présentoirs et applicateurs 3D ne sont
pas archivés ; les faux cils restent une préférence de rendu existante.

Enregistrer écrit l’archive dans IndexedDB `makeup-lab-projects`, store `studies`,
clé `current`. La promesse se termine après le commit de transaction. Une
écriture refusée ne remplace pas la sauvegarde précédente. Un autre onglet du
même navigateur et de la même origine utilise la même étude enregistrée.

La restauration lit d’abord cette archive. En son absence, l’ancien JSON
`makeup-lab.look.v0.1` peut être restauré. Son entrée reste intacte ; une nouvelle
capture est écrite dans `current` sur action Enregistrer. Si une archive
présente est corrompue, elle est signalée sans restaurer silencieusement un
ancien look à sa place. L’effacement de tous les gestes ne supprime pas le
fichier enregistré. L’export .makeup permet de conserver une copie indépendante
des données du navigateur, qui peuvent être supprimées ou évincées.

**Mes looks** utilise une base IndexedDB distincte, `makeup-lab-look-library`.
`entries` contient les titres, dates et vignettes. `archives` contient les
archives `.makeup`. Les opérations sur une copie écrivent les deux stores
dans la même transaction. Renommer change le titre de la galerie et le titre
rétabli à l’ouverture. Les vignettes restent dans IndexedDB.

Le brouillon automatique utilise la clé `recovery` de cette base. Après
au moins deux secondes sans modification de l’étude et hors geste actif,
le studio capture les champs exacts et encode l’archive dans un worker.
Pendant le séchage en lecture, le temps seul déclenche au plus un brouillon
par tranche de trente secondes. La capture la plus récente est prioritaire
entre onglets. À la réouverture, **Mes looks → Reprendre** permet de restaurer
le brouillon après confirmation. Enregistrer continue de gérer `current`.

## Vérifier

- `tests/project.test.ts` : restauration des champs, continuation du séchage,
  intégrité, chronologies, ZIP STORE/DEFLATE et imports invalides.
- `scripts/project-proof.html?avatar=metahuman`, avec `paint=cpu` ou
  `backend=webgl` : vingt gestes, undo/redo, ZIP, IndexedDB et rendu réel.
- `node scripts/export-project-fixture.mjs` via Portly : fichiers synthétiques
  réouvrables dans `output/project-proof`, sans donnée personnelle.

Le harness IndexedDB utilise une clé `proof-<UUID>` et la retire après son essai.
Il ne remplace pas l’étude `current`.

La bibliothèque [fflate](https://github.com/101arrowz/fflate) est figée à 0.8.3.
Voir les API officielles [ZIP](https://github.com/101arrowz/fflate/blob/master/docs/functions/zipSync.md)
et [lecture ZIP](https://github.com/101arrowz/fflate/blob/master/docs/functions/unzipSync.md).

## Gestes de surface continue (v0.16)

La v0.16 conserve le conteneur et les buffers de v0.15. Chaque nouveau geste
continu enregistre ses calques participants, le contact v2, le transfert v2
et, si nécessaire, une continuation sans double empreinte. Ces marqueurs
sont validés avant import ; les anciens gestes gardent leur solveur.
Voir `CONTINUOUS_SKIN_MODEL.md`.

## Finition des frontières et estompe (v0.17)

La v0.17 conserve les buffers, les budgets et le checkpoint de v0.16. Les
nouveaux gestes de peau peuvent porter `surface.boundary: skin-boundary-v1` ;
l’estompe continue utilise `brush-pickup-v2`. Ces marqueurs sont validés et
participent aux clés de rejeu. Le rendu et le mapping dérivé du front, des
tempes et des poches alaires externes suivent les gestes présents : annuler,
rétablir et charger restaurent donc leur activation. Aucun ancien geste ni
champ n’est réécrit à la promotion du conteneur. Les anciennes études
conservent leur rendu jusqu’à un nouveau geste compatible.
Voir `SKIN_BOUNDARY_MODEL.md` et les rapports du 16 novembre sur le front et
les contacts au nez. Les styles restent des recettes de gestes et ne sont
pas des projets automatiques préenregistrés.

## Réponse optique des produits (v0.18)

La v0.18 ajoute `surface.response: cosmetic-surface-v1` aux nouveaux gestes
continus compatibles. Ce marqueur active le coefficient spéculaire de chaque
produit et la matification d’un vernis sous un film couvrant. Il est validé et
entre dans la clé de rejeu. L’activation suit le journal ; undo, redo et les
chargements la restaurent. Les anciens looks ne sont pas migrés à l’ouverture.

Les champs Float32, plafonds, masques et checkpoints restent inchangés. La
texture CPU `finish` est une sortie de composition régénérable, jamais un
buffer du projet. Voir `COSMETIC_SURFACE_MODEL.md`.

## Changement de teinte (v0.23)

La v0.23 ajoute `shadeSwaps` (`shade-swap-v1`) aux études v0.21/v0.22, au premier
remplacement de teinte. Chaque événement garde la définition remplacée et la
définition posée, son ancrage après un geste et le nombre de nettoyages déjà
enregistrés. Le remplacement est rétroactif : `look.products` porte la teinte
courante et le journal se rejoue tel quel. Le lecteur vérifie l'ordre des
ancrages et remonte la chaîne des définitions jusqu'à la trousse d'origine.
Le conteneur, les buffers `paint-f32-v2`, les plafonds (96 Mio, 64 calques,
4 000 000 de cellules) et les checkpoints restent ceux de v0.22. Voir
`benchmarks/2026-12-01-lot6-teinte-rapport.md`.

## Largeur constante sur la peau (v0.26)

La v0.26 naît d'une étude vide v0.24, jamais d'une étude peinte. Elle garde
`paintMapping` (obligatoire), `shadeSwaps` et `faceGems`, et accepte tout ce
que porte une v0.25 : finis FX, strass, pochoirs.

Ses gestes de peau peuvent utiliser `contact.model: brush-contact-v4`. Chaque
échantillon porte alors `footprint: [uu, uv, vv]`, une matrice symétrique : le
disque unité de la peau vers l'atlas, v vers le haut, en part du rayon annoncé.
Elle est lue une fois sur le visage peint, au moment du geste. **Le rejeu ne
relit jamais le visage** : le même look donne les mêmes champs, au bit près.

- Demi-axes entre 0,2 et 1,8 ; quatre décimales ; `contact v4` exige `surface`.
- L'empreinte, l'espacement des touches et la réserve du pinceau se comptent
  dans ce repère de peau : même épaisseur de matière qu'un rond de l'atlas.
- Un échantillon sans `footprint` garde le rond de l'atlas. C'est le cas du
  cou, des oreilles, des cils, et des gestes suivis par le guide de liner.
- Les champs, les masques et les coefficients des solveurs sont ceux de v0.25.

Voir `benchmarks/2026-12-29-op26-largeur-trait-rapport.md`.
