# Lookdev et épaisseur de peau — 30 octobre 2026

Demande : améliorer le réalisme en reprenant ce qui s’applique au studio web dans *The Silvina Project* (Şefki Ibrahim). Première étape retenue avec l’utilisateur : la méthode de lookdev (softbox seule, lumière dure mobile, trois points, contre-jour, platine), avant les cils et les sourcils. Le lookdev a aussitôt révélé un défaut de translucidité, corrigé par `skin-thickness-v1`.

## `lookdev-v1`

`apps/web-studio/src/lookdev.ts`, ambiances dans `lighting.ts`. Réglage de rendu, hors look, hors champs et hors projet ; rien n’est mémorisé entre deux sessions.

- **Quatre ambiances en pièce sombre**, ajoutées après les huit de `studio-light-v1`, qui restent inchangées :
  - Softbox seule : une boîte à lumière, sans débouchage ;
  - Lumière dure : petite source, révèle rugosité et fausse diffusion ;
  - Trois points : principale, débouchage et liseré arrière ;
  - Contre-jour : deux liserés arrière et un faible débouchage frontal.

  La clé ombrée reste alignée sur un panneau de l’environnement : reflet et ombre concordent. Les ambiances « Fenêtre, lumière du jour » et « Bureau, néons » jouent le rôle des HDRI extérieur et intérieur de la méthode.
- **Orientation et lumière tournante** (DialKit « Lookdev ») : tout l’éclairage tourne autour de l’axe vertical. L’environnement passe par `scene.environmentRotation`, que Three échantillonne selon Rᵀ·v ; la clé ombrée suit R·d. Un tour dure 16 s. À l’arrêt, la lumière revient à l’orientation choisie.
- **Platine tournante** : la caméra balaie ±0,42 π devant le visage, lumières fixes, en 20 s aller-retour. Cela reste dans la limite d’azimut du studio (±0,49 π), où la nuque et l’arrière du maillage ne sont pas montrés. La platine attend pendant un geste ou une rotation, puis reprend sans saut depuis l’azimut courant (`resumeFrom`).
- Le pas de temps est borné à 0,1 s et rien n’avance en page masquée. Les mouvements sont désactivés par défaut et ne sont activés que par l’utilisateur.

## `skin-thickness-v1`

### Défaut révélé

Sous « Lookdev · Contre-jour », le bord des paupières, des narines et des lèvres s’allumait en rouge sur un visage dans l’ombre, sur WebGPU comme sur WebGL2. La translucidité Barré-Brisebois de `skin-shading-v1` prend la courbure écran pour de la minceur. Or ces bords très courbés sont épais : derrière la paupière, il y a le globe oculaire. Les oreilles, elles, s’allumaient peu.

### Modèle

- **Calcul hors ligne** (`scripts/prepare-skin-thickness.mjs <visage>`) : depuis chaque sommet de peau, cinq rayons partent vers l’intérieur (la normale et quatre rayons inclinés de 20°). Ils traversent les tissus jusqu’à ressortir dans l’air ; la médiane est retenue, plafonnée à 25,5 mm et quantifiée au dixième de millimètre (`uint8`).
  - Les yeux et les dents comptent comme des tissus : un rayon qui sort de la peau pour entrer dans un œil ou une dent à moins de 2 mm le traverse.
  - Le calcul utilise une BVH locale, en quelques secondes par visage.
- **Fichiers** : `skin-thickness.json` et `skin-thickness.<hash>.bin` à côté du GLB de chaque visage. Le manifeste n’est pas modifié. Le studio vérifie le modèle, le SHA-256 du GLB, le nombre de sommets et le hash du fichier avant d’ajouter l’attribut `skinThickness`.
- **Rendu** : la transmission vaut exp(−t/ℓ) par canal, avec ℓ = 2,2 / 0,9 / 0,5 mm (le rouge va le plus loin) et un facteur de 1,6. Elle remplace la courbure × teinte de `skin-shading-v1`. Les lobes, la distorsion et la puissance restent ceux de `SKIN_SHADING`.
- **Sans données**, le chemin `skin-shading-v1` est inchangé. Le maquillage couvrant atténue toujours le terme (`coverScatter`).

### Résultat sur MakeupNeutral

| Zone | Épaisseur médiane |
|---|---|
| Ailes du nez (repères 115 / 344) | ≈ 5 mm |
| Oreilles | 2–6 mm |
| Paupières supérieures, lèvres, joues | > 8 mm, le plus souvent au plafond |
| Intérieur de la bouche (invisible) | < 2 mm |

En contre-jour, les oreilles s’allument en rouge orangé, les ailes du nez légèrement, et les paupières et les lèvres restent sombres. Les quatre visages presets ont la même structure ; Aoi a un peu plus de zones minces (3,6 % ≤ 2 mm, essentiellement dans la bouche).

## Vérifications

- `tests/lookdev.test.ts` :
  - les huit ambiances historiques sont gardées et les quatre ambiances lookdev ajoutées ;
  - la clé reste alignée sur un panneau, y compris après rotation (Rᵀ·R·d = d) ;
  - un tour par période, retour à zéro à l’arrêt, aucune avance en page masquée, pas borné ;
  - amplitude de la platine respectée, pause pendant un geste et reprise sans saut.
- `tests/skin-thickness.test.ts` :
  - refus d’un fichier calculé pour un autre GLB, tronqué, mal nommé ou mal quantifié ;
  - les cinq visages ont un fichier cohérent avec leur GLB ;
  - sur MakeupNeutral, oreilles et ailes du nez sont minces ; paupières, lèvres et joues ne le sont pas.
- **Studio réel**, sur WebGPU et WebGL2 :
  - les quatre ambiances s’affichent avec rotation et platine, sans erreur ;
  - à 150°, la lumière éclaire le côté droit et l’ombre est cohérente ;
  - « Lumière tournante » s’active au clic dans DialKit et ne laisse aucune clé dans `localStorage` ;
  - le contre-jour a été comparé avant et après `skin-thickness-v1`, de face puis de profil sans cheveux.

## Limites

- L’épaisseur est calculée sur la géométrie au neutre. `local-face-shape-v1` déforme peu ces zones et ne la recalcule pas.
- Les libres parcours moyens et le facteur sont des choix visuels, non mesurés.
- Pas de diffusion en espace écran ni de profil de Burley : la diffusion reste celle de `skin-shading-v1`.
- La platine ne fait pas le tour complet de la tête.
