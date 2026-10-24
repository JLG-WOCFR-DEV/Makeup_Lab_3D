# Mouvement discret des coiffures — 24 octobre 2026

## Résultat

Les trois coiffures Epic existantes s’animent dans le Studio. Le premier quart
de chaque carte et le sommet du crâne restent ancrés. Une flexion progressive
libère les pointes, avec deux oscillations lentes et un déphasage spatial entre
mèches. Le carré est discret, le mi-long plus souple ; la masse attachée du
chignon est fortement amortie, les mèches de son groupe libre restent mobiles.

Le réglage **Animer les mèches**, sous Coiffure, fige la pose courante sans saut.
Le choix explicite est mémorisé sous `makeup-lab-hair-motion-v1`, indépendamment
de l’étude. Sans choix, `prefers-reduced-motion` désactive l’animation. Un changement
de préférence système est suivi tant qu’aucun choix explicite n’est fourni.
Une page masquée suspend l’horloge ; la reprise ne rattrape pas le temps écoulé.

## Implémentation

`apps/web-studio/src/hair-motion.ts` construit quatre déformations relatives,
une fois au chargement. Les composantes connexes des cartes définissent les
mèches. Sur les trois GLB qualifiés, V-min correspond au départ de la carte et
V-max à son extrémité ; chaque rectangle UV est normalisé séparément. Ce procédé
est spécifique à ces assets, pas un importeur universel de grooms.

Les amplitudes de base en mètres avant normalisation du visage sont 0,0015
(carré), 0,0022 (mi-long), 0,0013 (chignon). Un mode secondaire vaut 22 % du premier.
Les phases, l’atténuation de la couronne et les poids par mèche réduisent ces
valeurs. Les tests sur toutes les positions et six phases bornent le déplacement
total à moins de 3 mm. Ce sont des paramètres visuels, pas une calibration physique.

Three.js 0.186.1 applique les morph targets et leurs variations de normales sur
GPU. Seuls quatre poids changent par image ; aucun buffer de sommets n’est envoyé
à chaque frame. Les raycasts natifs prennent les mêmes morph targets en compte,
puis le masque de couverture des fibres continue de filtrer les cartes.
Les ombres utilisent le même maillage déformé. Les volumes de culling sont élargis
pour les combinaisons positives et négatives des modes. Le repos, les UV, la peau
et les textures Epic restent inchangés ; les ressources appartiennent à l’avatar.

L’horloge de présentation est distincte du séchage et de MakeupLook. La pause de
matière, l’import et la capture de projet n’arrêtent donc pas les cheveux.

## Vérifications

- Build TypeScript/Vite réussi ; **87 tests / 12 fichiers réussis**. Rapport
  `2026-10-24-hair-motion-tests.json`. Un premier passage sous forte charge a
  dépassé les délais de tests ; le passage complet séparé des preuves navigateur
  réussit sans relever les timeouts.
- Tests sur les trois GLB : racines fixes à toutes les phases, pointes mobiles,
  déplacement < 3 mm, géométrie au repos et UV inchangés, bornes de visibilité
  conservatrices. Un rayon retrouve une carte déformée avec poids négatifs.
- Horloge testée à 30 et 60 Hz, suspension, pause et interruption longue.
- Le harness isolé `scripts/hair-motion-proof.html` ne lit ni n’écrit l’étude
  courante. Il vérifie le changement effectif des pixels, la pause exacte,
  la préférence système, le JSON du look et les hashes des deux buffers Float32.
- Les trois parcours réussissent : `hair-motion-gpu.json`, `hair-motion-cpu.json`
  et `hair-motion-webgl.json` (préfixe `2026-10-24-`). Chaque coiffure en pause
  donne **zéro pixel différent** entre les deux captures. Look et champs restent
  identiques au sein de chaque parcours ; les hashes CPU/GPU ne sont pas supposés
  bit à bit identiques entre moteurs.
- Chrome 155 intégré, macOS, canvas 780 × 650, DPR 1. Médiane observée proche de
  60 FPS ; p95 WebGPU autour de 17,4–17,7 ms. Le début du parcours WebGL2 atteint
  99,4 ms au p95, puis 17,6–17,7 ms. Ces essais courts incluent des captures et
  ne remplacent pas un profilage 1080p ou une mesure GPU/VRAM.
- Trois vidéos WebM issues du vrai canvas dans `output/playwright/`, avec une
  page `hair-motion-preview.html`. Le Studio utilisateur conserve ses 32 gestes.
- React Doctor 0.9.18 termine en analyse locale complète, sans API de score :
  aucune erreur et trois avertissements (complexité de `App`, deux chargements
  séquentiels des assets qui bornent volontairement la mémoire). Aucune alerte
  sur le module de mouvement ou son contrôle dans l’inspecteur. Le dossier sans
  référence Git ne permet pas le mode différentiel. Rapport
  `2026-10-24-hair-motion-react-doctor.json`.

## Limites

Animation procédurale légère, sans simulation du groom Unreal, collisions
cheveu-cheveu, vent interactif ni réaction à une animation de tête. Les tangentes
de fibre restent celles de l’asset ; les normales suivent la flexion approximée.
Le P0 et le rendu photoréaliste complet ne sont pas déclarés terminés.
