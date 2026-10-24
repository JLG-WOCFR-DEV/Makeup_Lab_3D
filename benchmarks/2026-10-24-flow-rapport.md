# Étalement autonome des films humides — 24 octobre 2026

`surface-flow-v1` est intégré au Studio, avec MakeupLook v0.4, arrêt/reprise
horodatés, import JSON asynchrone et reprise .makeup exacte. Les anciens looks
gardent leur comportement jusqu’à une activation explicite au temps courant.
Le P0 complet reste en cours. Le modèle et ses constantes sont décrits dans
[FLOW_MODEL.md](/Volumes/Dev/Code/Makeup_Lab_3D/FLOW_MODEL.md).

## Méthode

Même environnement que les étapes précédentes : Mac mini M4, 24 Go, macOS
27.0.1 ; navigateur intégré Chromium 155, Three.js r186. Les champs WebGPU sont
relus et comparés aux champs de référence CPU. Aucun portrait personnel ni
nouvel appel cloud Epic n’est utilisé. Les fichiers et caches restent sur le NVMe.

Le cœur utilise un atlas 128² pour comparer chaque canal, la composition et
les transitions. Le vrai Studio utilise l’atlas 1024² et le MetaHuman de
59 426 triangles, peau native active. Son entrée synthétique comporte six
gestes, deux par famille, avec les paramètres standards et un rayon UV de
0,012. Une étude v0.3 est ouverte à dix secondes ; l’étalement est activé à
ce moment puis avancé de trente secondes. Ce parcours ne remplace pas l’étude
enregistrée du navigateur.

## Résultats des champs et de la reprise

| Contrôle | Résultat |
| --- | --- |
| Cœur 128², dépôts et premiers pas | Réussi |
| 30 s d’étalement, arrêt puis reprise | Réussi ; écart maximal CPU/GPU inférieur à 1e-5 |
| Couleur composée | Écart maximal 0/255 dans les états comparés |
| Surface composée | Écart maximal 1/255 |
| Gomme et rejeu des changements | Réussi |
| Checkpoint GPU rechargé | Tous les Float32 identiques |
| 600 s supplémentaires, 18 000 pas actifs | Réussi ; écart maximal 9,59e-7 |
| Borne de stabilité, quatre bords et coins | Réussi ; écart maximal 1,055e-6 |
| Compatibilité v0.1/v0.2/v0.3 | Parcours GPU historiques relancés et réussis |

Le contrôle de stabilité utilise un patch synthétique 3 × 3 à 1024² et le
coefficient maximal 0,24 par face. Il part d’un checkpoint non vide avec
journal vide pour vérifier que les champs initiaux restent autoritaires.
Les valeurs restent finies et non négatives pendant 900 pas ; les frontières
fermées conservent le bilan.

Dans le vrai Studio :

| Mesure | WebGPU compute | CPU / rendu WebGPU | CPU / rendu WebGL2 |
| --- | ---: | ---: | ---: |
| Écart maximal à la référence après +30 s | 6,501e-7 | 0 | 0 |
| Écart après continuation d’archive | 6,706e-7 | 0 | 0 |
| Écart après annuler/rétablir | 0 | 0 | 0 |
| Reprise .makeup | Bits identiques | Bits identiques | Bits identiques |
| Erreur maximale de conservation normalisée | 1,578e-12 | 8,822e-13 | 8,822e-13 |
| Durée observée de l’appel +30 s | 122,1 ms | 703,7 ms | 721,6 ms |

Ces durées incluent la préparation, les soumissions et les cessions de main
du parcours ; ce ne sont pas des durées GPU pures ni un benchmark de latence
écran. Les trois pages ont été exécutées sur la même machine, avec d’autres
travaux actifs. Aucune cadence finale ou performance 1080p n’est déduite.

Le moment radial moyen du liant du gloss passe de 55,923 à 271,719 pixels²
sur GPU. Le film s’élargit ; la somme de liant est conservée à la tolérance
indiquée. La poudre et les films sans véhicule restent immobiles dans les
tests. Décocher l’étalement immobilise le liant et laisse le véhicule sécher.

Les cartes ci-dessous visualisent le liant avec la même échelle en racine
carrée `sqrt(B / 0,06)`, bornée à un. Les teintes représentent une quantité
normalisée ; le rendu de peau est documenté séparément.

| Avant activation, 10 s | Après 30 s d’étalement |
| --- | --- |
| ![Carte du liant avant](/Volumes/Dev/Code/Makeup_Lab_3D/output/playwright/flow-binder-before.png) | ![Carte du liant après](/Volumes/Dev/Code/Makeup_Lab_3D/output/playwright/flow-binder-after.png) |

## Erreur trouvée et corrigée

Le premier essai réel divergeait aux bords malgré les tests CPU réussis.
Le code WGSL généré plaçait un calcul partagé d’épaisseur dans la branche
d’une face optionnelle, puis le réutilisait pour les faces suivantes. Lorsque
cette face était absente, la valeur réutilisée n’avait pas été calculée.

L’épaisseur est maintenant matérialisée par `toVar()` avant les branches.
La comparaison exhaustive, les coins du patch et le parcours 1024² passent
avec les tolérances initiales. `flow-wgsl-before-fix.txt` et
`flow-wgsl-after-fix.txt` conservent les deux programmes. Le test de dix minutes
simulées est numérique ; il ne constitue pas un essai interactif de dix minutes.

## Commandes et ressources

Le parcours CUA utilise les vrais contrôles React et une instance Studio
isolée : cocher à dix secondes, +30 s, arrêt au clavier, +30 s sans transport,
reprise au clavier, lecture puis pause. Les événements sont enregistrés aux
ticks 300, 1200 et 2100. Le libellé cliquable mesure 240 × 44 px. Le parcours
final frais ne produit aucune erreur de console.

Le montage initial du harness React brut avait besoin du préambule Vite et
d’une entrée de montage séparée du module de composant soumis à React Refresh.
Ces erreurs de harness ont été corrigées avant le dernier parcours.

![Commandes et vrai visage MetaHuman](/Volumes/Dev/Code/Makeup_Lab_3D/output/playwright/flow-controls.png)

À 1024², les six couches GPU gardent 87 296 cellules et zéro champ CPU peint.
L’espace de travail GPU ajoute 1 396 736 octets ; le diagnostic estime
7 599 104 octets de buffers/textures de peinture. Ce nombre ne mesure pas la
VRAM globale. Les trois couches matière du parcours CPU et leur espace de
travail représentent une estimation de 75 497 472 octets. L’avatar et ses
textures sont comptés séparément.

## Vérifications et limites

- `npm run build` : réussi après la dernière modification du moteur.
- `npm run typecheck` et `npm test` finaux : 71 tests réussis dans neuf fichiers.
- React Doctor : 92/100, sans régression ; scan complet car aucune HEAD Git
  exploitable ne permet un scan différentiel.
- Les vingt sommes SHA-256 de l’archive originale sont conformes.
- Les coiffures ajoutées dans le dossier restent présentes. L’étude enregistrée
  de 32 gestes a été restaurée et laissée en pause à vingt secondes, étalement
  désactivé conformément à son format historique. Aucun harness ne l’a remplacée.

Le modèle reste un nivellement diffusif en UV, avec coefficients de prototype.
Il ne simule pas une capillarité mesurée, une métrique géodésique, la gravité
ou le prélèvement par le pinceau. Une calibration et des références visuelles
restent à produire. Le mapping MetaHuman frontal, le rendu avancé de peau/yeux,
le cache d’historique, les presets de qualité, le profilage 1080p et le pont
image/vidéo restent notamment à qualifier avant de déclarer le P0 complet.

## Reproduction

Le serveur est réutilisé dans Portly, `Makeup Lab/studio`, port 5194.
Les travaux bornés de build/tests sont également gérés par Portly.

- `scripts/flow-qualification.html` : cœur GPU, comparaison CPU et compatibilité.
- `scripts/flow-studio-proof.html?avatar=metahuman`, puis `&paint=cpu` ou
  `&backend=webgl` : vrai Studio, import, historique et reprise.
- `scripts/flow-ui-proof.html?avatar=metahuman` : commandes isolées, sans IndexedDB.
- Rapports structurés : `2026-10-24-flow-{core,gpu,cpu,webgl,ui}.json`.
- Contrat des équations et de la chronologie : `FLOW_MODEL.md`.

Le principe du bilan par flux aux faces est documenté par le
[NIST / FiPy](https://pages.nist.gov/fipy/en/3.4.5/numerical/discret.html).
La bibliothèque n’est pas utilisée et cette référence ne constitue pas une
validation des paramètres cosmétiques.
