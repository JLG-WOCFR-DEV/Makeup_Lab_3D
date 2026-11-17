# Surface continue et couvrance progressive — v0.16

Le modèle s’active explicitement sur les **nouveaux gestes** d’une étude en pose
libre v0.14 ou v0.15. La promotion ne change ni masque, ni densité, ni geste
historique, ni champ déjà peint. Le catalogue et les constantes des modèles v1
restent inchangés. Ce modèle normalisé n’est pas une calibration de produits réels.

## Contrat du geste

`surface: { model: 'continuous-skin-v1', layerIds: [...] }` désigne un ensemble
immuable de calques d’un seul produit, incluant `layerId`. Un ensemble ne mélange
jamais lèvres et peau. Les fibres, gels de sourcils et cosmétiques de duvet restent
sur leur chemin existant. Les régions de peau sont joue, paupière, teint, sourcil
et cou ; les îlots du masque restent disjoints, et aucune ouverture anatomique
n’est remplie par ce modèle.

Le centre UV, les échantillons, les instants, la pression et l’orientation sont
communs à toutes les régions. Le centre peut être hors du masque d’un calque
voisin ; seule l’intersection de son empreinte avec ce masque reçoit de la matière.
La cible facultative d’une sous-zone reste restrictive.

`touchedSurfaceRegions(size, mask, sample, radiusUV, allowed, previousUV?)`
calcule une intersection conservative sur le masque immuable. Avec `previousUV`,
elle balaie tout le segment. Cela permet de réserver une région mince traversée
entre deux événements de pointeur, même si aucun des deux centres n’y tombe.
L’allocation doit précéder l’application ; les calques ne s’ajoutent pas à un geste
partiellement exécuté.

`surface.continuation: true` signifie que le premier échantillon reprend un point
précédent, au temps relatif zéro. Sa première estampille ne dépose, ne prélève et
n’efface rien. Les estampilles interpolées suivantes utilisent les instants
normaux. Cela permet de reprendre après une allocation ou un rechargement sans
doubler l’empreinte initiale. Un appui neuf conserve son premier contact normal.

## Dépôt

`finite-brush-v2` garde les capacités normalisées, les fractions pigment/liant/
véhicule et la dépendance débit × temps × pression × adhésion × réserve.
Le débit des outils diffus est multiplié par **0,35**. Les outils liner, lèvres,
crayon de sourcils, goupillon et les gloss gardent le facteur 1.
La vidange finale des 1 % du modèle v1 n’est pas utilisée en v2 : la fin de réserve
suit le même débit, évitant une dernière tache concentrée.

`brush-contact-v2` garde forme, aspect, orientation et espacement des empreintes.
Il porte l’exposant de décroissance des outils diffus à un minimum de **2,2** ;
les quatre outils précis précédents gardent leurs valeurs v1. Aucun pixel de
maquillage historique n’est recalculé avec ces valeurs.

`FiniteBrushPlan` intègre le noyau sur **toutes** les grilles participantes,
avec leur aire de cellule propre (`1/résolution²`), avant de décider la quantité
utilisée. Toutes reçoivent ensuite le même coefficient. Il y a une seule réserve
par geste ; partager une empreinte ne multiplie pas la matière. Le CPU ne consulte
que les masques immuables et les paramètres du geste. Les champs GPU restent
autoritaires.

## Estompe

Le marqueur de pickup reste `brush-pickup-v1` : capacités, taux et mobilité sont
conservés. `continuous-skin-v1` étend son domaine de contact :

1. sommer les poids en intégrales UV sur toutes les grilles ;
2. répartir la matière portée avec cette somme commune ;
3. rassembler toutes les demandes de prélèvement ;
4. appliquer un seul budget de capacité ;
5. retirer les quantités correspondantes sur toutes les grilles.

La version GPU utilise des blocs et deux réductions communes. Elle ne relit
aucun champ vers le CPU pour choisir le transfert. L’ordre des régions ne donne
pas priorité à la première et ne libère pas plusieurs fois la réserve. Le bilan
P/B/V/W et la matière portée/retirée par nettoyage restent conservatifs. Le flux
autonome `surface-flow-v1` reste inchangé et régional.

## Persistance et historique

Le schéma v0.16 autorise les trois nouveaux marqueurs. Il garde les plafonds
v0.15 : 64 calques, 4 millions de cellules, 32 produits, 2 000 gestes,
50 000 échantillons et archive de 96 Mio. Le parseur vérifie les références,
le produit commun, le groupe de surfaces, les régions uniques et l’absence de
cosmétique de fibres. Les lecteurs antérieurs refusent les marqueurs nouveaux.

Le checkpoint `paint-f32-v2` garde ses canaux et sa disposition. Les clés du cache
préservent les préfixes v0.14/v0.15 historiques ; chaque nouveau geste inclut le
marqueur de surface et les identités/régions de tous les calques qu’il atteint.
La configuration du moteur doit recevoir le look complet avant un geste continu.

La qualification et ses limites sont dans
`benchmarks/2026-11-16-surface-continue-rapport.md`.
