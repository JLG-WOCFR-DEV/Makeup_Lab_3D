# Étalement normalisé — surface-flow-v1

Ce modèle ajoute un nivellement diffusif autonome des films humides au dépôt
`surface-film-v1`. Il reste un prototype en coordonnées UV, sans calibration
sur des cosmétiques réels. Ses constantes sont versionnées : changer les
équations ou les coefficients exige un nouveau nom de modèle.

## État et bilan

Les canaux du checkpoint `paint-f32-v1` restent P, B, V et W : pigment,
liant, véhicule et véhicule + matière libérée. L’épaisseur normalisée est
H = P + B + V. Le bilan total est la somme de P + B + W divisée par l’aire
de l’atlas en pixels. Il inclut la matière sortie du film par séchage ou gomme.
Ce sont des quantités normalisées, sans unité de masse mesurée.

Le transport conserve les sommes de P et B, ainsi que le bilan P + B + W,
aux arrondis Float32 près. Le séchage réduit V et laisse W inchangé.
La quantité de matière actuellement sur la peau peut donc diminuer pendant
que le bilan total reste constant. Ce dernier ne remplace pas la quantité
déposée ou la réserve du pinceau.

## Flux et stabilité

Pour chaque couche et chaque cellule, les quatre faces cardinales échangent
avec une cellule de la même région. Toutes lisent le champ précédent ; les
résultats sont écrits dans un second buffer avant copie. Aucun flux ne franchit
un bord de l’atlas, une cellule hors masque ou une frontière de région.

La cellule la plus épaisse est le donneur. Pour une face, la fraction transportée
de chacun de ses canaux P, B et V est :

```text
wet = clamp(V_donneur / max(H_donneur × fractionV_initiale, 1e-20), 0, 1)
k   = min(0,24, D × résolution² × wet² / 30)
f   = k × abs(H_cellule - H_voisine) / max(H_donneur, 1e-20)
```

Le donneur perd ces fractions, la receveuse les gagne. W suit uniquement le
flux de V : la matière déjà libérée reste à sa position comptable. Une cellule
ne cède jamais plus de 4 × 0,24 de sa matière pendant un pas. Cette borne
assure la positivité en arithmétique exacte. Les tests vérifient aussi la
positivité des champs Float32, les coins, les bords et les bilans numériques.

Après le transport, V est multiplié par `exp(-tauxSéchage / 30)`.
Le séchage et la composition optique gardent les paramètres de
`surface-film-v1` ; le champ scalaire historique n’est pas transporté.

| Famille | D normalisé en UV²/s | Valeur des produits standards |
| --- | --- | --- |
| Poudre | 0 | 0 |
| Crème | 2e-6 × spread × (1 − 0,8 × viscosity) | 2,16e-7 |
| Gloss | 8e-6 × spread × (1 − 0,8 × viscosity) | 2,72e-6 |

La poudre et un film sans véhicule restent immobiles. La mobilité diminue
avec la viscosité et le séchage. La borne de stabilité peut réduire le
coefficient effectif aux paramètres les plus mobiles : il ne s’agit pas d’une
garantie de convergence vers une équation physique mesurée.

## Chronologie portable

`MakeupLook` v0.4 ajoute :

```json
"simulation": {
  "model": "surface-flow-v1",
  "tick": 1200,
  "flowEvents": [
    { "tick": 300, "enabled": true },
    { "tick": 1200, "enabled": false }
  ]
}
```

Un tick représente 1/30 s. L’état au tick n utilise le dernier événement de
tick ≤ n pour l’intervalle suivant. Avant le premier événement, l’étalement
est désactivé. Les intervalles actifs sont toujours intégrés par pas unitaires ;
les intervalles inactifs conservent le séchage analytique historique.

Les événements sont strictement ordonnés, non futurs, limités à cent.
Les commutations au même tick sont regroupées. L’horloge reste bornée à
108 000 ticks, soit une heure simulée. Le schéma autonome est
`packages/domain/schemas/makeup-look.v0.4.schema.json`.

Une nouvelle étude utilise v0.4 avec étalement actif au tick zéro. Les imports
v0.1 à v0.3 gardent leur solveur. Cocher « Étalement des films » sur une ancienne
étude crée un événement au temps courant, sans modifier ses champs ni son passé.
Décocher arrête le transport et conserve le séchage. La pause fige les deux.

## Rejeu et reprise

Sur un même backend, les pas actifs groupés ou unitaires suivent le même ordre.
Le rejeu JSON reconstruit les équations versionnées. Les arrondis d’un intervalle
inactif analytique peuvent différer de ceux de plusieurs avances de lecture ;
le JSON ne promet pas une restauration bit pour bit des champs. Le conteneur
`.makeup` conserve ces valeurs exactes et ses événements sans changer le format
du checkpoint. Voir `PROJECT_FORMAT.md`.

Dans le navigateur, import JSON, annulation, rétablissement et avance manuelle
v0.4 sont asynchrones. Les appelants attendent leur promesse. Le travail cède
la main entre tranches d’au plus trente ticks actifs ; les commandes et le
temps logique sont verrouillés, le rendu continue. Le moteur de remplacement
est préparé avant de libérer le précédent. Le cache de checkpoints périodiques
pour accélérer les longs historiques reste à réaliser.

Le chemin WebGPU possède les champs de référence et un buffer de travail
supplémentaire vec4 ; aucune copie CPU peinte n’y pilote la simulation.
À 1024² et six calques, le buffer supplémentaire représente 1 396 736 octets.
Le repli CPU utilise des champs pleins et un espace de travail réutilisé.
Les nombres de diagnostics sont des estimations de buffers, pas des mesures
de mémoire vidéo totale.

## Portée et références

Cette méthode s’inspire du bilan de flux aux faces décrit dans la
[documentation numérique FiPy du NIST](https://pages.nist.gov/fipy/en/3.4.5/numerical/discret.html).
FiPy n’est pas une dépendance du projet. Cette référence justifie le principe
de discrétisation ; elle ne valide ni les coefficients ni le réalisme cosmétique.

Le modèle n’inclut pas gravité, capillarité mesurée, géodésiques, mélange chimique
entre produits, prélèvement par le pinceau ou métrique physique uniforme sur
le visage. Le mapping frontal MetaHuman reste expérimental. Une comparaison
avec des références visuelles et des profils mesurés reste nécessaire.

Preuves reproductibles : `tests/flow.test.ts`, test d’archive v0.4 dans
`tests/project.test.ts`, `scripts/flow-qualification.html` et
`scripts/flow-studio-proof.html`. Résultats dans le rapport du 24 octobre.
