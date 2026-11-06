# Aperçus des éclairages sur le look courant — 2 novembre 2026

## Comportement

Le guide calcule désormais ses quinze portraits depuis le Studio ouvert :
personnage, morphologie, peau, yeux, sourcils, coiffure, bijoux et calques de
maquillage visibles. Les portraits de référence ne sont plus utilisés par
l’interface de production. Ils restent disponibles pour l’ancien générateur
hors ligne et le contrôle isolé de mise en page.

Les images sont renouvelées à chaque ouverture et par « Actualiser les
aperçus ». Elles conservent l’angle et le zoom de la caméra. Les côtés inutiles
du plateau large sont recadrés ; toute sa hauteur est conservée. Une vue de
près permet donc de comparer les lèvres ou les yeux. Le rendu est toujours
celui du maquillage, même si « Avant » ou une vue de diagnostic était active.

L’ambiance courante garde sa température et sa correction d’exposition. Les
autres reprennent leurs valeurs de départ, comme le bouton « Utiliser cet
éclairage ». Le tone mapping et les ombres de contact restent ceux du studio.

## Capture et conservation

- `Studio.captureLightingPreviews()` utilise la scène et les champs GPU/CPU
  autoritaires. Aucun rejeu, duplication d’avatar ou second moteur de rendu.
- Verrou logique pendant le lot : temps de matière et mouvement des cheveux
  figés. Options, caméra, résolution et état de lecture sont restaurés.
- Deux **frames d’animation distinctes** par ambiance. Deux appels à
  `render()` dans une même frame ne suffisent pas : les passes de Three et
  les ombres réutilisent leur cache par frame. La preuve a détecté ce cas
  avec des portraits papillon et clamshell identiques ; la capture finale
  s’insère dans la boucle de rendu existante.
- Une copie temporaire du canvas couvre le plateau pendant le calcul. Elle
  est retirée après la première frame normale restaurée, pour éviter le
  défilement des éclairages derrière le dialogue.
- Portraits WebP de **384 × 480**, en mémoire seulement. Le rapport de pixels
  du moteur est temporairement réduit à la résolution utile. Aucun portrait
  n’entre dans IndexedDB, les préférences, le projet, le look ou un service
  distant. Les chaînes d’image sont libérées au démontage du guide.
- Signal d’annulation et file séquentielle : fermeture, réouverture rapide,
  StrictMode et erreur du callback libèrent le verrou. Une page masquée peut
  suspendre les frames ; fermer le guide annule aussi une frame en attente.

## Correction révélée par le parcours de peinture

Un premier dépôt avec un pinceau de contact convertit le look en v0.8 et crée
la réserve `GPUPickup`. Les diagnostics tentaient de lire son attribut avant
qu’un noyau GPU ne l’ait initialisé :
`WebGPUAttributeUtils.getArrayBufferAsync → GPUPickup.readback`, erreur
`Cannot read properties of undefined (reading 'size')`.

`GPUPaintAtlas.configureSimulation()` initialise maintenant cette **nouvelle
réserve vide** avec son noyau `reset`. Ce chemin n’a pas de checkpoint et ne
touche aucune réserve existante. Les modèles et constantes de transfert
restent inchangés. La reproduction a été faite sans ouvrir le guide ; les
logs temporaires du diagnostic ont été retirés.

## Vérifications

- Tests éclairages, recadrage/réglages d’aperçus et contacts : **15/15**.
- `npm run build` : TypeScript et Vite réussis, job Portly `tmp_f1b271d0`.
  Avertissement Vite de taille des bundles inchangé.
- React Doctor local sans service de score : zéro erreur, neuf avertissements
  dans les composants existants, aucun dans le guide ou le module d’aperçus.
- `scripts/lighting-live-proof.ts` : Studio jetable avec Vivian maquillée,
  quatre gestes de contrôle, puis un vrai premier dépôt de contact ;
  quinze ambiances distinctes ; champs scalaire, matière et réserve conservés
  bit pour bit ; options/caméra/résolution/lecture restaurées.
- Calques masqués, morphologie modifiée et passage à Aoi changent les images.
  « Avant » + UV donne le même portrait maquillé, puis retrouve son affichage.
  Annulation après la première image et erreur contrôlée libèrent le verrou.
- Les aperçus et la restauration ont été qualifiés sur WebGPU compute,
  CPU sur WebGPU et CPU sur WebGL2. La régression du premier dépôt et la
  conservation de la réserve ont ensuite été revérifiées sur WebGPU compute.
- Les durées des rapports ne constituent pas un benchmark : les onglets de
  contrôle peuvent être ralentis en arrière-plan par le navigateur.

Reproduction : compiler `scripts/build-lighting-live-proof.mjs` via Portly,
servir le résultat `output/lighting-live-proof` sur 127.0.0.1 via un serveur
temporaire Portly. Ouvrir la page, puis les variantes `?paint=cpu` et
`?backend=webgl`. Attendre « Vérification réussie » et `passed: true` dans
chaque rapport. Le harness n’accède à aucune étude enregistrée.

Preuves locales ignorées : `output/lighting-live-webgpu.json`,
`output/lighting-live-cpu.json`, `output/lighting-live-webgl.json`,
`output/lighting-live-react-doctor.json`.

Contrôle final dans l’onglet habituel `http://localhost:5194/` : quinze
vignettes et portrait principal en données mémoire, tous de 384 × 480 ;
coiffure et réglages du personnage ouverts repris ; un seul canvas de scène
après le lot (couverture temporaire retirée). Guide laissé ouvert, sans
appliquer une autre ambiance. Capture : `output/lighting-current-look-studio.jpg`.
