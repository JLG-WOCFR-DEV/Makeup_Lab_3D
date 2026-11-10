# Cheveux : cheveux courts de la lisière — 9 novembre 2026

Troisième lot issu de `2026-11-09-cheveux-references-pistes.md`. Il traite la partie de **R4** que v14 n’avait pas couverte : les baby hairs et une densité progressive à l’implantation. C’est un réglage de rendu, hors MakeupLook, hors projet et sans effet sur l’étude. Les cartes Epic, les fibres `hair-fibres-v1/v2` et leurs hashes ne changent pas.

## `hair-baby-hairs-v1` et `hair-shading-v15`

**`hair-shading-v15`, « Fibres · lisière naturelle »** = v14 avec, en plus, une géométrie de cheveux courts à la lisière. Aucun nœud de shader ne change : v15 lit les mêmes uniformes que v14. Les drapeaux de version des matériaux sont désormais dérivés du numéro de modèle (`from(n)`), avec les mêmes valeurs qu’avant pour v10–v14.

**Où naissent les poils.** Un premier essai partait des racines des cartes frontales, comme les fibres de lisière v1. Il échoue : sur la plupart des coupes, ces racines sont à la raie, sous la masse. Le rendu ne changeait que de 123 pixels en vue de face, uniquement à la raie (image de différence du banc).

La version retenue construit une **carte sphérique de couverture**, de pas 0,009 rad (≈ 0,8 mm) :
- azimut ±1,95 rad depuis l’avant, angle polaire de 0,55 à 1,72 rad ;
- une cellule est couverte par les triangles de cartes à moins de 5 mm de la peau du profil neutre (`hair-profile.json`), hors pointes de mèche (au-delà de 60 % de la longueur). Une frange posée sur le front ne crée donc pas de fausse lisière à ses pointes ;
- une cellule couverte dont la voisine 3 mm plus bas (vers le visage) est libre appartient à la lisière.

**Forme des poils.**
- Ils naissent sur cette bordure, entre 1,5 mm sous les cartes et 3 mm devant.
- Direction : celle des cartes de la cellule (gradient de V, de la racine vers la pointe), tirée à 35 % vers le visage, avec ±0,55 rad d’ouverture et ±1,5 rad de boucle.
- Longueur 3–12 mm, rayon 18–30 µm effilé, posés de 0,12 à 0,8 mm au-dessus de la peau.
- Un poil allongé de plus de 15 % par un saut du profil de peau (oreille, bord de grille) est écarté.
- Au plus 720 par coupe ; 671 à 755 mesurés sur les 16 coupes. Le plafond est un budget global, si bien que quelques coupes le dépassent de quelques poils sans que cela pose problème.

**Liaison.** Chaque poil est lié au point de carte le plus proche de la peau dans sa cellule : `binding` et flexions interpolées à ce point. Il suit l’ajustement au visage (`face-hair-fit-v1`), au crâne (`hair-skull-fit-v1`), les contacts des bijoux et le mouvement des mèches, comme les fibres. Les poils sont montés après les fibres de lisière v1, qui restent en tête de `fibreMeshes`.

**Comportement.**
- **Pinceau** : les baby hairs n’interceptent jamais le picking ; le maquillage du front passe dessous.
- **Ombres** : ils sont retirés des passes d’ombre échantillonnées des fibres denses, dont le poids les aurait comptés trois fois. Sans échantillonnage, ils projettent normalement.
- **Variation** : graine dans [0 ; 0,5[, donc hors du tri des frisottis v14 et un peu moins de mélanine que la moyenne, comme les cheveux fins de lisière.
- **Quantité** : la quantité de fibres règle aussi les baby hairs (0 % les masque), mais ni le mode ni le détail caméra ne les réduisent.

Préférence `makeup-lab.hair-shading.v11` : v14 sous v10, v13 sous v9 et v12 sous v8 adoptent v15, et une comparaison explicite reste respectée.

## Contrôles

Mesures dans `2026-11-09-cheveux-v15-mesures.json` ; planches dans `output/hair-v15-proof/` (non versionné). Le banc `?probe=` écrit maintenant aussi une image de différence amplifiée entre les deux premières variantes, avec le nombre de pixels changés.

- **Placement** : sur long lisse, queue de cheval et carré en vue de face, la différence v14/v15 suit l’arc de la lisière et les tempes (679 à 1 030 pixels sur 960 × 800). En gros plan sur la queue de cheval : 2 480 pixels, de fines mèches courtes visibles à la lisière et aux tempes.
- **Moteurs** :

| Moteur | Peinture | Pause | Retour v14 | Retour v15 | v14 ≠ v15 | Champs |
| --- | --- | --- | --- | --- | --- | --- |
| WebGPU | WebGPU compute | 0 octet (3 passages sur 4, voir ci-dessous) | 0 | 0 | 1 212 octets | inchangés |
| WebGPU | CPU | 0 | 0 | 0 | 1 212 | inchangés |
| WebGL2 | CPU | 0 | 0 | 0 | 1 308 | inchangés |

- **Échec isolé** : un passage WebGPU compute sur quatre a signalé « Pause non identique en v15 ». Ni les deux relances sur long lisse ni la relance de la commande identique ne l’ont reproduit. La même session a connu deux pertes passagères du GPU de Chrome sans écran (« Instance dropped », WebGL nul). Le défaut n’est pas expliqué ; il reste à surveiller.
- **Coût** : 33 → 37 appels de dessin (un maillage de baby hairs par maillage de cartes), environ 35 000 triangles. Le relevé 1080p (v14 ≈ 20,8 ms, dont un bloc aberrant à 103 ms ; v15 ≈ 17,1 ms) ne permet pas de distinguer de surcoût dans le bruit de cette session.
- **Tests** : `hair-baby-hairs.test.ts` (17 cas) vérifie, pour les 16 coupes :
  - valeurs finies ;
  - hauteur au-dessus de la peau dans les bornes ;
  - longueurs ;
  - aucune graine retirée par v14 ;
  - mouvement inférieur à 3 mm ;
  - cartes intactes ;
  - visibilité en v15 seulement, absence de picking, ombres échantillonnées et libération.

  Les tests de modèles et de migrations sont mis à jour.
- **Suite complète** : lancée sur un Mac très chargé, elle a donné 1 372 réussis et 108 échecs, dont 31 délais dépassés de 5 ou 10 s et **une vraie régression**. `hair-fibres.test.ts` attendait 1 200 fibres et en comptait 1 930 : les maillages de baby hairs étaient visibles dès le montage, avant tout réglage. Ils sont maintenant masqués au montage, sauf en v15.
- **Après correction** : les 18 fichiers en échec, relancés avec `--maxWorkers=1 --testTimeout=120000 --hookTimeout=120000` en ligne de commande, sans changer la configuration, donnent **867 réussis sur 867**. Seul reste `zz-probe-lips.test.ts`, une sonde d’une autre session qui attend `PROBE_OUT`. Typecheck et `npm run build` réussissent.

## Limites

- La peau de référence est le profil neutre (grille 64 × 32). Sur un autre visage, les poils suivent la carte qui les porte, pas la peau réelle : quelques dixièmes de millimètre d’écart restent possibles.
- Le motif est déterministe par cellule. Il n’y a ni coiffage, ni densité réglable, ni réglage d’épi.
- Ils sont discrets en vue d’ensemble, car ils sont plus fins qu’un pixel. Leur effet se voit surtout de près.
- La nuque et le dessous des oreilles ne sont pas traités. Les coupes très couvrantes (franges épaisses) placent la lisière au bord des cartes posées près de la peau, ce qui ne correspond pas toujours à l’implantation réelle.
