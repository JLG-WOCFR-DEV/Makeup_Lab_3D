# Application libre sur la peau — 4 novembre 2026

`skin-application-v1`, MakeupLook **v0.14**, élargit les zones des produits des
nouvelles trousses. Les études existantes gardent leurs produits, régions,
gestes et solveurs. Le catalogue source et sa trousse historique sont inchangés.

## Contrat

`skinApplicationProduct()` copie un produit du catalogue avec un identifiant
`<source>-free` et un marqueur `application` contenant `model`,
`sourceProductId` et `zone`. Le look reste autonome : ses paramètres et régions
sont archivés avec lui, sans résolution du catalogue au rejeu.

| Zone | Régions autorisées |
| --- | --- |
| `skin` | Joues, paupières, peau du visage, sourcils et cou : huit régions |
| `lips` | Lèvre supérieure et lèvre inférieure uniquement |
| `mascara` | Les huit régions de peau et les deux régions de cils |

Rouges, gloss et baumes de lèvres gardent la zone `lips`. Le mascara dépose son
pigment sur la peau ; sur les cils il conserve aussi son effet de couverture et
le coiffage au goupillon. Le gel de sourcils garde son matériau de fibres sur
les sourcils et compose une brillance transparente sur la peau. Le voile de
duvet conserve son effet de sheen existant. Les constantes des modèles de
matière, transfert, séchage, écoulement et coiffage ne changent pas.

Les faux cils sont les trois styles de fibres déjà présents dans le rendu.
Leur sélection depuis la collection les place sur les cils ; elle ne peint
pas la peau. Ce choix reste une préférence de rendu, hors MakeupLook et
`.makeup`, comme les contrôles DialKit de cils existants.

## Compatibilité et budgets

- Depuis `layer-allocation-v1` (`LAYER_ALLOCATION_MODEL.md`), une étude v0.14
  peut recevoir de nouveaux produits ; le reste de cette section vaut pour le
  remplacement de la trousse.
- Seule une étude vide peut changer de trousse. Aucun import, chargement ou
  historique ne convertit les anciens produits vers la pose libre.
- Les nouvelles trousses gardent six produits maximum et le plafond de
  32 calques. L'élargissement des régions limite les produits de peau à trois,
  avec des produits de lèvres supplémentaires dans les budgets existants. La
  combinaison doit aussi rester sous les 2 000 000 cellules du format de
  checkpoint ; le compositeur vérifie ce coût avant de remplacer la trousse.
- Depuis le 7 novembre, les nouvelles études v0.14 créent `p1-regions-v5` et
  `atlas-density-v4` (joues élargies, `benchmarks/2026-11-07-joues-rapport.md`).
- La v0.14 reprend `p1-regions-v4`, `atlas-density-v3` et `paint-f32-v2` ; ni
  les canaux, ni les checkpoints, ni la version du conteneur projet ne changent.
- Tous les promoteurs de version conservent la v0.14. Les anciens schémas
  refusent le nouveau marqueur. Les régions et associations sont validées
  avant toute mutation du Studio.
- Le cache d'historique couvre déjà le produit entier et la version du look.

« Peau » désigne les surfaces actuellement mappées du visage et du cou.
Le mapping reste expérimental ; cette évolution ne crée pas un mapping de
corps entier, d'oreilles ou d'arrière du crâne.

## Représentations 3D

`ProductCollections` donne accès à neuf collections et à tous les produits du
catalogue. Une scène Three.js WebGL distincte affiche six objets par page,
avec rotation au pointeur et boutons accessibles. Elle n'effectue un rendu
que sur changement ; ses ressources sont libérées à la fermeture. Les objets
sont des modèles procéduraux originaux représentant leurs conditionnements.

`LiveBrush` réutilise les douze modèles d'applicateurs, place leur pointe sur
l'empreinte et rend les manches à 42 % d'opacité, les fibres à 22 %. Il ne
participe ni aux ombres, ni au picking, ni au solveur. La caméra, le mode
Avant, les vues techniques et les opérations de projet le masquent. Le
contour de l'empreinte reste visible sans surbrillance colorée de région.

Voir `benchmarks/2026-11-04-collections-3d-rapport.md` pour la qualification.
