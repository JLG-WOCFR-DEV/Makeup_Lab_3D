# Lot 4 — Totaux matière, textures GPU et recette mobile

La galerie, le brouillon et les transitions sont dans `04febe5`. Cette suite réduit les transferts de diagnostic, qualifie une variante de textures GPU et prépare le banc sur téléphone. Le démarrage à froid et la qualification sur appareils physiques restent ouverts.

## Totaux matière WebGPU

Le noyau réduit les champs par groupes de 512 cellules dans chaque tuile. Le CPU reçoit 32 octets par groupe et pondère ses sous-totaux par l’aire UV des cellules. Les quantités alimentent les diagnostics au calme. Les fibres et la sauvegarde lisent les champs complets du moteur. L’ancien calcul par tranches sert de référence numérique.

Sur Soft Glam, avec 3 824 361 cellules, la lecture de diagnostic passe de 76 487 220 à 239 616 octets, soit environ 319 fois moins. La comparaison couvre pigment, liant, véhicule et matière libérée, à l’ouverture et après neuf secondes de séchage. Elle passe aussi sur un ancien dépôt scalaire et sur trois résolutions de tuiles (512, 768 et 2 048). Le seuil combine une tolérance absolue de `1e-10` et une tolérance relative de `5e-7`. Le pilote vérifie également le checkpoint d’une trousse vide et l’allocation de son premier calque avec les réserves d’outil. [Pilote GPU](../scripts/gpu-totals-drive.mjs)

## Couleurs KTX2

`?textures=ktx2` essaie les deux cartes sRGB du visage et des yeux. Le décodeur Basis est livré avec le bundle. Le studio vérifie la taille et les SHA-256 des jumeaux et l’identité des sources référencées. Le chemin de secours utilise les jumeaux WebP sans perte puis les PNG. Les normales, le SRMF, les dents et les autres cartes suivent leur chemin habituel.

Les 18 cartes des neuf visages locaux ont été encodées et validées avec Khronos KTX-Software 4.4.2, en UASTC avec mipmaps et Zstandard. Elles sont régénérables avec `KTX=/chemin/ktx node scripts/prepare-ktx2-colors.mjs`. Les dérivés restent dans le répertoire d’assets ignoré par Git. [Générateur](../scripts/prepare-ktx2-colors.mjs) · [KTX-Software 4.4.2](https://github.com/KhronosGroup/KTX-Software/releases/tag/v4.4.2)

Pour MakeupNeutral, les deux cartes totalisent 3,69 Mio en KTX2 contre 2,76 Mio en WebP sans perte. Sur le Mac M4, WebGPU les a chargées en ASTC 4×4. Leurs niveaux transcodés totalisent 10,67 Mio contre une estimation de 42,67 Mio pour les mêmes niveaux RGBA8. Ces valeurs portent sur deux textures. L’empreinte du processus et la VRAM globale demandent une mesure séparée.

Le test Soft Glam compare les SHA-256 du look et des deux champs exacts en chemin sans perte, avec les deux cartes ASTC et après altération volontaire d’un fichier KTX2. Les trois jeux de hashes sont identiques. L’altération de la carte de peau rétablit sa version sans perte et la carte des yeux reste compressée. [Pilote KTX2](../scripts/avatar-ktx2-drive.mjs)

Sur les captures à pose figée, l’écart maximal par canal a une moyenne de 0,67 sur 255 de face et de 0,79 au cadrage des yeux. Les maxima ponctuels atteignent 22 et 21 sur 255. Les deux captures WebP de contrôle donnent un écart nul. [Comparateur de pixels](../scripts/perf-made-up-pixels.mjs)

## Démarrage

La géométrie et les cartes du visage sont demandées en parallèle. Une trousse vide alloue les tampons nécessaires au checkpoint et prépare les noyaux de peinture à l’allocation du premier calque. Les variantes mesurées utilisent le même avatar et le même niveau d’éclairage. La préparation asynchrone du rendu complet reste sur le chemin du premier affichage. [Pilote à cache froid](../scripts/load-shaders-drive.mjs)

Deux passages alternés sur Mac M4 avec Chrome for Testing, WebGPU compute, viewport 1 440 × 900 @1,5, profil vierge et sel WGSL. La machine était sous forte charge partagée.

| Variante | Studio interactif | Pipelines créés | Pipelines inutilisés |
| --- | ---: | ---: | ---: |
| Référence `04febe5` | 8,64–8,79 s | 56 | 14 |
| Finition par défaut | 8,51–8,86 s | 46 | 4 |
| Finition avec KTX2 | 11,66–11,70 s | 46 | 4 |

Le garde-fou des pipelines passe et la cible de 4 s reste ouverte. La variante KTX2 reste optative en raison du poids transféré, de l’écart sur les pixels et du coût de transcodage.

## Banc mobile sur 10 minutes

Construire le bundle instrumenté et le servir sur une origine de preuve dédiée. Le serveur ci-dessous écoute sur `127.0.0.1`. Pour un téléphone, utiliser une origine HTTPS de test de confiance sur le réseau local et donner accès à la page et au studio sous la même origine. Les assets MetaHuman restent locaux au dispositif de recette.

```sh
portly temp 'PERF_OUT=output/lot4-mobile npx --no-install vite build --config scripts/perf-qualification.vite.config.mjs' --path "$PWD" --timeout 30m
portly wait ID_DU_BUILD
portly temp 'node scripts/perf-static-serve.mjs 5283 output/lot4-mobile apps/web-studio/public scripts/mobile-lot4' --path "$PWD" --timeout 30m
```

Ouvrir `/mobile-lot4.html` dans Safari sur iPhone puis dans Chrome sur Android milieu de gamme. Noter le modèle, la version du système, le navigateur, le niveau de batterie et les conditions ambiantes. Commencer à température ambiante, avec une luminosité fixe. Garder la page au premier plan, tracer dix courts gestes sur la joue et tourner le visage chaque minute. Exporter le JSON à la fin et relever la mémoire du processus et la chauffe au début, au milieu et à la fin avec les outils de la plateforme. Pour la latence tactile physique, filmer le contact du doigt et le premier changement visible au ralenti.

Le JSON relève chaque seconde la cadence, le p95 du temps par image, la résolution, les octets d’atlas estimés et le tas JavaScript quand le navigateur l’expose. Il contient aussi les intervalles entre un appui tactile et deux rappels d’animation, un indicateur navigateur. Le relevé signale les passages en arrière-plan. `?seconds=8` permet un essai court identifié dans le JSON. [Page de mesure](../scripts/mobile-lot4/mobile-lot4.html)

Un essai de huit secondes a vérifié la mesure, un geste de peinture et l’export sur Chromium avec viewport tactile et WebKit sur Mac en CPU/WebGL2. Aucun téléphone physique n’était disponible. La durée de dix minutes, la mémoire du processus, la chauffe et la latence tactile physique restent à mesurer.

## Vérifications de code

Le build de production et les pilotes WebGPU, KTX2 et démarrage passent. Sur les 146 tests ciblés, 145 ont passé la série initiale. Le test de rejeu CPU à travers l’archive a dépassé sa limite de cinq secondes pendant les mesures. Il a passé ensuite en isolation sur `04febe5` et sur la version finale avec la limite habituelle.

## Décompte du temps mobile au premier plan (29 novembre)

Le relevé JSON v2 distingue `endedMs` (durée écoulée) et `foregroundMs` (durée au premier plan). Le compteur de dix minutes se suspend dès que la page est masquée et reprend à son retour. Le relevé exclut les échantillons masqués et les mesures tactiles qui chevauchent un changement de visibilité. La liste `hidden` conserve les interruptions pour distinguer une session continue d’une session reprise.

Le contrôle `scripts/mobile-lot4-clock-proof.mjs` charge la page réelle du banc avec une horloge contrôlée et des diagnostics simulés. Il vérifie l’export après 120 s visibles, 600 s masquées puis 480 s visibles. Après la période masquée, la progression reste à 120 s et l’export reste indisponible. Chromium et WebKit exportent ensuite 600 s de premier plan sur 1 200 s écoulées. Pour reproduire, lancer `node scripts/mobile-lot4-clock-proof.mjs` avec Playwright et ses deux navigateurs installés, ou utiliser `PLAYWRIGHT_MODULE` pour désigner une installation existante.

Sur le bundle instrumenté v38 et son vrai rendu Soft glam, le parcours court ajoute un geste de peinture et enregistre un contact tactile dans chaque moteur. Le JSON Chromium/WebGPU compute contient 8 001 ms de premier plan et celui de WebKit/WebGL2 sur CPU contient 8 159 ms. Les profils sont jetables et les deux fenêtres émulées mesurent 390 × 844. Journaux Portly `tmp_7387b362` (horloge contrôlée) et `tmp_41f8689e` (studio réel).
