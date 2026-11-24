# Pose de travail, regard, perle, cheveux et contacts

Suite du prototype `2026-11-23-eyeliner-boucle-articulee.md` et de la liste relue le même jour. Les cinq points sont
implémentés. Banc : `scripts/makeup-poise-bench.mjs` (`resume,glance,pearl,hair,contact`), vrai Studio, contexte Chromium
vierge, temps simulé à 60 images/s par appel direct de `Studio.frame()` : la charge du Mac ne change ni les positions ni les
compteurs. Les « avant » ont été relevés sur le code du 23 novembre avant toute modification
(`output/makeup-poise/avant/report.json`), sauf mention contraire. MakeupNeutral, WebGPU.

## 1. Reprise du trait — `work-pose-v1`

Un appui reçu pendant une transition (paupière, clignement, regard, tête) attend la pose de travail au lieu de figer ce qui
bouge : ses échantillons gardent leur heure, la transition est accélérée quatre fois, et le tracé est projeté ensuite.
Attente bornée à 250 ms ; un appui plus court que la transition prend la pose immédiatement. Le délai ajouté au premier
appui hâtif est d'environ 0,1 s, nul quand la pose est prête. Tête et regard reviennent au centre pendant que la paupière
se ferme. Près du pinceau, une expression en cours s'arrête où elle est.

Même segment au zoom maximal, décalage du repère de peau par rapport à la première pose (pixels CSS) :

| Contact | Avant | Après |
| --- | --- | --- |
| Premier appui immédiat, souris / stylet / doigt | aucun geste déposé | déposé, ≤ 0,09 |
| Pause 200 ms | 29 à 30, paupière à 63 % | ≤ 0,09, paupière à 100 % |
| Pause 350 ms | 24 à 29 | ≤ 0,09 |
| Pause 600 ms | 0,4 à 3,2 | ≤ 0,09 |
| Pause 2 s, souris | 3,2 | 0,002 |
| Pause 2 s, stylet / doigt | aucun geste déposé (œil rouvert) | 0,06 / 0,12 |
| Retour après 3 s, appui à 130 ms | aucun geste déposé | ≤ 0,16 |

Dérive pendant le dépôt : 0 pixel dans les 21 contacts, avant comme après. Doigt et stylet gardent la pose entre deux
contacts ; bouger la souris rend le comportement souris.

## 2. Déclenchement du regard

Seul un dépôt d'un produit qui ferme les yeux prépare le regard. Il est abandonné par estompe, gomme, annulation, rétablir,
effacement, chargement, geste interrompu, second doigt, changement d'outil, de produit, de vue ou d'avant/après. Le banc
compte les regards réellement partis : dépôt 1 ; les huit autres cas 0. Au tactile, la paupière reste close tant que l'étape
dure, et aucun regard ne part à sa sortie.

## 3. Perle perceptible

La tête suit le regard par un ressort critique (aucun dépassement) : 0,65° en vie courante, jusqu'à 4° après un trait
(3,4° mesurés), uniquement pinceau retiré. La chaîne dispose de 4° et la perle de 8°, avec un amortissement plus faible en
bout de chaîne. Même geste réel, puis retrait :

| Amplitude crête à crête, pixels | Avant | Après |
| --- | ---: | ---: |
| Perle / lobe, cadrage habituel (2,2 px/mm) | 0,45 | 2,7 |
| Perle / lobe, gros plan (9,4 px/mm) | 2,2 | 13,8 |
| Perle / chaîne, gros plan | 0,38 | 2,5 |
| Tête fixe | 0 | ≤ 0,03 |

Après l'arrêt de la tête, chaîne et perle bougent encore environ 0,45 s. Vidéos à vitesse réelle :
`output/makeup-poise/apres/perle-*.mp4`. Au cadrage habituel, le mouvement de la perle seule par rapport à la chaîne reste
sous un demi-pixel : on y voit la boucle osciller, pas les deux articulations.

## 4. Cheveux et ombres

La rotation de tête est reprojetée comme un mouvement de caméra (`hairRigidMotion`) ; un changement d'échelle, un saut ou
un virage de plus de 3,4° entre deux images efface toujours l'histoire. La lumière clé est attachée à la pose de tête : la
carte d'opacité des cheveux et la carte d'ombre restent valables sans être refaites. `lockShadowCamera()` fait tourner
aussi le haut de la caméra d'ombre, que `lookAt` gardait vertical. L'éclairage direct suit donc la tête de quelques degrés
au plus, l'IBL reste fixe. Au repos, la pose est exactement l'identité. Trajectoire imposée identique (0,65°), longues
ondulations, 1080p, 150 images :

| Scène | Passes d'ombre cheveux | Ombre portée refaite | Images sans histoire |
| --- | --- | --- | --- |
| Tête animée, mèches en pause | 170 → 0 | 0 → 0 | 150 → 66 (tête immobile : pause exacte) |
| Tête animée, mèches animées | 300 → 300 (les mèches bougent) | 0 → 0 | 85 → 1 |
| Tête animée, pendante | 170 → 0 | 140 → 1 à 4 | 150 → 66 |

Scintillement sur les longueurs (RMS de la différence seconde, niveaux sur 255, mèches animées) : 1,66 avec l'ancien rejet
d'histoire reproduit dans le même passage, 1,22 avec la reprojection. Les temps par image n'ont pas été qualifiés : charge
du Mac entre 5 et 19 pendant les relevés.

## 5. Contact de la perle — `jewelry-joint-v1`

La recherche v4 traitait les cartes de cheveux comme un obstacle ferme. Avec un carré, des ondulations ou des longueurs, la
chaîne tenait à l'horizontale (chaîne à 37–87° de la verticale) et la perle était en butée 100 % du temps. Pour ce modèle, la
peau reste un obstacle ferme et les cheveux deviennent un appui souple mis en balance avec la gravité ; leur déviation
historique (≤ 2,7 mm) est inchangée. La perle a son propre repos, son propre contact et son propre débattement.

| Coiffure | Chaîne / verticale avant → après | Perle / verticale avant → après | Temps en butée avant → après |
| --- | --- | --- | --- |
| Sans cheveux, Afro | 0° → 0° | 0° → 0° | 0 % → 0 % |
| Carré court | 77–79° → 0° | 74–77° → 0° | 100 % → 0 % |
| Mi-long souple | 69–78° → 1,5–2,3° | 66–76° → 0–4,6° | 100 % → 0 % |
| Longues ondulations | 37–87° → 0,1–1,6° | 34–85° → 0,4–4,0° | 100 % → 0 % |

Aucune pénétration de la perle dans la peau. Elle revient à la verticale après le mouvement. En contrepartie, avec les
coupes denses, le métal se trouve parmi les mèches (la sonde de 0,4 mm y est saturée) et peut être caché par elles, comme un
bijou porté sous les cheveux. Ce résidu n'est pas une absence de contact. Planches : `output/makeup-poise/avant/planche.png`
et `output/makeup-poise/apres/planche.png`.

Les autres pendantes gardent `jewelry-contact-v4` et peuvent encore s'écarter fortement de la verticale sous des cheveux denses.

## Vérifications

- 1 816 tests sur 1 817 passent ; le restant, `zz-probe-lips.test.ts`, est une sonde non suivie d'un autre chantier qui exige
  `PROBE_OUT`. Compilation de production réussie.
- `eyeliner-poise-proof` (WebGPU calcul, CPU sur WebGPU, WebGL2) : dérive 0 à la souris et au doigt, mêmes coordonnées UV et
  champs identiques au bit près après reprise, rejeu et second passage ; paupière close au premier dépôt tactile.
- Reprise et cheveux rejoués sur WebGL2 : mêmes compteurs, décalages ≤ 0,17 pixel.
- Tête tournée de 3°, carré et pendante : image avec ombres conservées identique pixel pour pixel à celle dont les ombres sont
  refaites (`shadow`).

Limites : tactile et stylet synthétiques dans Chromium sur Mac, aucun essai sur tablette. Un seul visage pour le banc visuel
(les tests de contact couvrent les neuf). Amplitude de tête et amortissements sont des choix, non calibrés sur une capture.
