# Makeup Lab 3D — bilan et propositions d’amélioration

Revue du 24 octobre 2026 (Claude), réalisée sur le code de `apps/web-studio` et
`packages`, les rapports de `benchmarks/`, le cahier des charges, les ADR et une
session dans le studio servi par Portly (`?avatar=metahuman`, WebGPU, Apple
Metal 3). Aucun code n’a été modifié et rien n’a été enregistré dans IndexedDB.

Objectif visé par l’utilisateur : la meilleure application de maquillage
visuelle en temps réel, avec physique, peau ultra détaillée, lumière très
réaliste, pigments qui se mélangent naturellement, interface ludique pour
s’entraîner et simulation de produits réels.

---

## 1. Bilan

### Ce qui est solide

- **Fondations rares pour un prototype web.** Peinture WebGPU compute
  autoritaire, référence CPU et repli WebGL2 qualifiés sur le vrai moteur ;
  perte de GPU gérée ; preuves reproductibles dans `benchmarks/`.
- **Modèle matière déjà riche.** Réserve finie de l’outil (`finite-brush-v1`),
  pigment/liant/véhicule avec séchage (`surface-film-v1`), étalement conservatif
  (`surface-flow-v1`), prélèvement par l’estompeur (`brush-pickup-v1`). Les bilans
  de masse sont testés. Peu d’applications de maquillage ont ce socle.
- **Rejeu déterministe.** Les gestes sont un journal versionné, rejoué à tick
  quantifié : c’est la base idéale pour les tutoriels, le timelapse et le
  scoring (voir §3.5).
- **Portabilité du look.** L’atlas canonique MediaPipe 468 rend le look
  indépendant de l’avatar ; le passage au MetaHuman l’a prouvé.
- **Avatar crédible.** Textures Epic, normale neutre, SRMF, hair cards LOD0
  animées, éditeur de morphologie locale. Visuellement, le visage est déjà
  nettement au-dessus d’un avatar générique.
- **Rigueur de versionnement** : formats v0.1 → v0.5 lisibles, `.makeup`
  Float32 sans perte, imports bornés dans un worker.

### Écarts avec la vision

| Axe | État actuel (constaté dans le code) | Écart principal |
|---|---|---|
| Lumière | `HemisphereLight` + 2 `DirectionalLight`, ombre PCF 2048², ACES, fond uni (`studio.ts:96-163`). Aucune IBL/HDRI, pas d’AO. | Le gloss et la peau n’ont rien à refléter : sans environnement, les matières brillantes paraissent « mortes ». |
| Peau | PBR + normale neutre + F0 Epic. Pas de SSS, pas de second lobe spéculaire, pas de micro-détail ni de duvet. | Rendu encore « cire » aux oreilles, au nez et aux ombres terminatrices. |
| Yeux | Un seul matériau, rugosité 0,15 (`avatar-surface.ts:196`). | Pas de cornée réfractive, de ménisque lacrymal ni de reflets crédibles. |
| Pigments | Composition `mix(couleur, teinte_du_calque, alpha)` par calque, teinte fixe par produit (`gpu-paint.ts:201-202`). | Aucun mélange de pigments : deux produits se **superposent** par alpha, ils ne se mélangent pas. |
| Produits | 3 produits codés en dur (`packages/domain/src/index.ts`), calques = produit × région, paupières refusées par le parseur. | Trousse trop petite pour s’entraîner ; pas de fond de teint, fard, liner, highlighter, contour. |
| Pinceau | Empreinte circulaire à espacement fixe (`stamps.ts`) ; l’angle est enregistré mais ne déforme pas l’empreinte. | Pas d’applicateurs différenciés (éponge, doigt, pinceau biseauté, crayon). |
| Historique | Annuler/rétablir reconstruit un atlas GPU et rejoue tout le journal (`studio.ts:534-617`). | Coût O(n) par annulation ; en onglet masqué, un annuler est resté bloqué plus de 45 s pendant ma session (le `setTimeout(0)` de `yieldPhysics` est fortement ralenti en arrière-plan). |
| Interface | Propre, accessible (cibles 44 px, aria), mais vocabulaire technique (« 90 UV », « Correspondance expérimentale »). Rotation = outil exclusif. Zone autorisée signalée seulement en texte. | Pas encore « fun » ni pédagogique : aucun objectif, retour ou progression. |
| Architecture | `studio.ts` = 49 Ko, une classe qui gère rendu, entrée, historique, IO, cheveux et visage. Modules `physics-engine`, `optics-engine`, `render-three`, `ar-engine` du cahier non créés. **Le dossier n’est pas un dépôt git.** | Risque élevé à chaque évolution ; difficile de brancher de nouveaux modèles. |

### Prouvé vs approximé (rappel honnête)

Prouvé : bilans de masse, équivalence CPU/GPU, persistance, conventions UV et
normales, trois backends. Approximé : toute la physique est normalisée et non
calibrée ; mapping MetaHuman → canonique expérimental ; aucun chiffre 1080p/60 FPS
prolongé ; composition optique paramétrique, pas colorimétrique.

---

## 2. Principe directeur

Ne pas réécrire. Chaque amélioration de comportement arrive comme **nouveau
modèle versionné** (ex. `pigment-km-v1`, MakeupLook v0.6), comme les modèles
précédents, sans réinterpréter les anciens gestes. Le rendu (lumière, peau,
yeux) est un réglage indépendant du look, comme « Détails de peau ».

---

## 3. Propositions par axe

### 3.1 Lumière ultra réaliste

1. **IBL HDRI avec PMREM** (priorité 1). Environnements : studio softbox,
   fenêtre lumière du jour, bureau fluorescent, coucher de soleil, ring light,
   miroir de loge à ampoules, soirée/club. C’est l’ajout au meilleur rapport
   effet/coût : le gloss, les yeux et le sébum deviennent immédiatement crédibles.
2. **Lumières surfaciques** (`RectAreaLight`, LTC) pour softbox et ring light,
   avec reflet visible dans les yeux (catchlights) et sur le gloss.
3. **Ombres douces** (PCSS ou VSM) et **AO** (pass GTAO du post-traitement
   WebGPU de Three) : plis du nez, coins de bouche, creux des paupières.
4. **Tone mapping « Khronos PBR Neutral »** en mode « Vérité couleur » pour juger
   les teintes, AgX en mode « Photo ». ACES décale les rouges et saturés —
   problématique pour un rouge à lèvres.
5. **Température de couleur et exposition** réglables, avec comparateur
   multi-lumière côte à côte (« ton look en plein jour / au bureau / le soir »).
   C’est un vrai geste de maquilleur, et un exercice pédagogique.
6. Sortie **Display-P3** quand l’écran le permet, pour les rouges saturés.

### 3.2 Peau ultra détaillée

1. **Diffusion sous-cutanée** : SSS en espace écran séparable (Jimenez) ou peau
   pré-intégrée, plus transmission pour les oreilles et les ailes du nez.
   Repli : wrap lighting teinté.
2. **Spéculaire double lobe** (comme le shader peau Epic) et masque de cavité
   pour éteindre le spéculaire dans les pores.
3. **Micro-normale tuilée** haute fréquence (pores), atténuée avec la distance,
   pilotée par région (pores plus marqués sur le nez et les joues).
4. **Duvet (vellus)** via `sheen` : c’est lui qui rend la poudre visible de profil.
5. **Le maquillage modifie la peau, pas seulement sa couleur** — l’idée la plus
   différenciante :
   - l’épaisseur de film aplatit la micro-normale (une crème couvrante comble les
     pores, une poudre les accentue en s’y logeant) ;
   - le fond de teint réduit la translucidité SSS (effet « masque » d’un produit
     trop couvrant) ;
   - la poudre matifie et diffuse ; le sébum (nouveau champ temporel) refait
     briller la zone T au fil du temps.
6. **Cavity map → dépôt** : la poudre se loge dans les pores et les ridules, la
   crème « migre » dans les plis (accumulation visible, comme en vrai).
7. Plus tard : normales de rides animées avec les expressions.

### 3.3 Yeux et bouche

- Cornée réfractive avec parallax de l’iris, anneau limbique, ménisque lacrymal
  humide, caroncule brillante, ombre portée des paupières sur le globe.
- Intérieur de bouche et dents avec AO pour les rouges à lèvres foncés.

### 3.4 Pigments qui se mélangent naturellement

1. **Modèle multi-pigments par texel** (`pigment-km-v1`) : au lieu d’une teinte
   par calque, chaque texel stocke des concentrations de 4 à 8 pigments de base
   cosmétiques réels — dioxyde de titane (CI 77891), oxydes de fer rouge/jaune/
   noir (CI 77491/77492/77499), laques rouges (Red 7, Red 28…), mica, bleu
   outremer. Un produit = une recette de ces pigments.
2. **Composition Kubelka-Munk** à 2 flux sur la pile de films : K/S par pigment,
   épaisseur issue du champ film, fond = peau. Mélanger un blush corail et un
   bronzer donne alors une teinte terreuse plausible au lieu d’un alpha-blend.
   En temps réel : K-M en RGB d’abord, puis option spectrale 8–16 bandes ou
   espace latent type Mixbox si la mesure le justifie (ADR-010).
3. **Mélange physique dans le transport** : l’étalement et le prélèvement
   transportent déjà la matière ; ils transporteraient le vecteur de pigments,
   et l’estompeur chargé d’un produit dépose ce mélange dans un autre.
4. **Effets nacrés et paillettes** : iridescence (couche mince) pour le mica,
   glints stochastiques multiéchelle pour les paillettes, réponse dépendante de
   l’angle — essentiel pour highlighter et fards.
5. Validation : nuancier photographié avec une mire ColorChecker sous D65,
   comparaison ΔE2000 entre swatch réel et simulé.

### 3.5 Interface fun pour s’entraîner

**Ergonomie immédiate**
- Rotation toujours disponible (clic droit, Espace + glisser, deux doigts) au
  lieu d’un outil exclusif.
- Surbrillance douce de la zone autorisée au survol, curseur qui change de
  couleur hors zone, vibration/son léger quand le pinceau se vide.
- Raccourcis : B/S/E outils, `[` `]` diamètre, 1–9 produits, F plein écran,
  M miroir.
- Mode **Focus** : panneaux repliables, viewport plein écran ; loupe macro sur
  le pinceau.
- **Mode miroir de salle de bain** (image inversée) : on se maquille en miroir
  dans la vraie vie.
- Deux vocabulaires : « Atelier » (diamètre en mm, mots de maquilleur) et
  « Labo » (UV, backends, champs).

**Apprentissage et jeu** — exploite le journal et l’atlas canonique :
- **Leçons guidées** : zone cible fantôme translucide, étapes (« tapote
  l’excédent », « estompe vers la tempe »), démonstration rejouée par le moteur.
- **Score objectif calculé sur GPU** depuis les champs : recouvrement de la zone
  cible (IoU), ΔE de teinte, **symétrie gauche/droite**, douceur du dégradé
  (gradient de densité = démarcations), excès de produit. Carte de chaleur
  « trop chargé / pas assez ».
- **Défis** : reproduire un look photo, symétrie parfaite, estompe sans
  démarcation, look qui tient sous 3 lumières, défi du jour.
- **Morphologies** : l’éditeur de visage sert d’exercice (« adapte le contour à
  ce visage rond »).
- **Expressions** : faire sourire l’avatar pour vérifier le blush sur les
  pommettes ; cligner pour voir un liner.
- **Timelapse** : rejouer le journal en accéléré et l’exporter en vidéo.
- Progression optionnelle (niveaux, badges), sans cacher le mode libre.

### 3.6 Simulation de produits réels

1. **Catalogue en données** (JSON versionné + schéma), plus de `PRODUCTS` codé en
   dur : famille, recette pigmentaire, base (eau/silicone/huile/cire), finition
   (mat/satin/nacré/métal/paillettes), couvrance, temps de séchage, tenue.
2. **Nouvelles familles**, chacune comme modèle versionné :
   fond de teint liquide (couvrance, sous-ton), anticernes, poudre libre,
   bronzer/contour, highlighter, fards à paupières (débloquer les régions
   paupières), eyeliner feutre/gel/crayon, crayon lèvres, rouge liquide mat (qui
   sèche et peut craqueler — le modèle film le permet), tint/stain absorbé par
   la peau, gel sourcils, spray fixateur.
3. **Applicateurs** avec modèle de contact propre : pinceau kabuki, biseauté,
   éponge humide (tamponnage, absorption d’une part du produit), doigt (chaleur,
   plus d’étalement), éponge sèche, crayon (pointe rigide). Textures de poils,
   empreinte orientée par `angleRad` et l’inclinaison du stylet.
4. **Résolution adaptative de l’atlas** : 1024² pour tout le visage suffit aux
   joues mais pas à un trait d’eyeliner. Tuiles virtuelles à densité plus forte
   autour des yeux et des lèvres (le découpage en tuiles de `layout.ts` est un
   bon point de départ).
5. **Données réelles** : les listes INCI sont publiques en UE ; calibrer à partir
   de swatches mesurés. Les marques et visuels de produits sont des marques
   déposées : utiliser des produits génériques « inspirés » tant qu’aucun
   partenariat n’existe. Note : le cahier place le catalogue de marques hors P0.
6. **Tenue dans le temps** : sébum, transfert par contact (lèvres qui se
   pressent), estompage spontané, oxydation de la teinte d’un fond de teint.

### 3.7 Cheveux de qualité AAA (ajout du 26 octobre 2026)

Aujourd’hui : cartes Epic LOD0 (`epic-hair-cards-v1`), reflet anisotrope
approché, alpha-to-coverage, ombre PCF binaire et quatre morph targets de
flexion. C’est crédible de loin, mais pas au niveau d’un jeu AAA : mèches
parfois en « rubans », reflets plats, pas de diffusion dans la masse, silhouette
dure, aucune dynamique réelle.

Pistes, de la plus rentable à la plus lourde :

1. **BSDF capillaire physique** en TSL : modèle de Marschner (lobes R, TT, TRT)
   avec approximation de multi-diffusion (« dual scattering », proche du modèle
   Hair d’Unreal). La direction des fibres vient de l’atlas Tangent existant. La
   couleur devient physique (absorption eumélanine/phéomélanine) au lieu d’une
   teinte RGB.
2. **Ombres volumiques** : deep opacity maps ou ombres de fibres, pour
   l’auto-ombrage dans la masse, au lieu du masque binaire ; ombre douce des
   cheveux sur le front et les joues, utile pour juger le maquillage.
3. **Silhouette et transparence** : transparence indépendante de l’ordre
   (weighted blended OIT ou couches triées) et antialiasing temporel, pour des
   pointes fines sans crénelage ; petits cheveux de silhouette et duvet.
4. **Fibres réelles (strands)** : export du groom Epic en courbes (Alembic)
   après accord sur les conditions de licence, rendu de fibres GPU généré par
   compute WebGPU, et LOD adaptatif strands ↔ cartes selon la distance.
5. **Dynamique** : simulation de mèches guides (position-based dynamics,
   collisions tête/épaules), interpolation des fibres depuis les guides, à la
   place des seules morph targets.
6. **Personnalisation** : couleur par mélanine, racines, mèches, reflets
   teints, pour travailler l’harmonie maquillage/cheveux.
7. **Qualification** : comparer aux rendus Unreal de MakeupNeutral (Path
   Tracer ou Lumen) sous les mêmes vues et ambiances, avec un budget GPU
   mesuré à 1080p et des profils Éco / Standard / Ultra.

Contraintes : les grooms et cartes restent des assets Epic non versionnés ;
toute nouvelle requête ou condition Epic doit être validée par l’utilisateur.
Les cheveux restent indépendants du MakeupLook et du format de projet.

---

## 4. Architecture et qualité

1. **Initialiser git immédiatement** (assets lourds et caches dans `.gitignore`
   ou Git LFS). Aujourd’hui aucune modification n’est réversible hors des
   rapports. C’est le premier risque du projet.
2. **Découper `studio.ts`** sans changer le comportement, vers les modules
   prévus : `render-three` (scène, lumières, matériaux), `physics-engine`
   (solveurs GPU/CPU), `optics-engine` (composition), `history` (journal,
   checkpoints), `input` (pointeur, raycast, curseur). Tests existants comme
   filet.
3. **Registre de solveurs** indexé par identifiant de modèle (`finite-brush-v1`,
   `surface-film-v1`…) au lieu des branches sur `schemaVersion` ; **registre de
   migrations** pour les conteneurs de look.
4. **Cache de checkpoints pour l’historique** (analyse déjà amorcée dans la
   passation) : instantanés GPU tous les N gestes en anneau à budget VRAM borné,
   annulation = restaurer le plus proche puis rejouer le suffixe. Remplacer le
   `setTimeout(0)` par un ordonnanceur (`MessageChannel` ou
   `scheduler.postTask`) moins ralenti en arrière-plan.
5. **État UI** : un store externe (`useSyncExternalStore` ou store léger) au lieu
   du compteur `layerVersion` et des snapshots émis à chaque mouvement de
   pointeur.
6. **Formatage automatique** (Prettier ou Biome) : les lignes de 300 caractères
   rendent la revue difficile. À faire en un seul changement isolé.
7. **Régression visuelle** : images de référence par backend, comparées en ΔE
   perceptuel avec tolérance, dans les parcours Playwright.
8. **Assets** : 82 Mo dans `dist/assets` ; passer les textures statiques en KTX2
   (Basis/UASTC pour normales) et définir des profils de qualité (Éco /
   Standard / Ultra) pour atlas, SSS, ombres et cheveux.

---

## 5. Feuille de route proposée

**Vague 1 — fondations et effet immédiat**
1. Dépôt git.
2. IBL HDRI + AO + tone mapping Neutral + température de couleur.
3. Ergonomie : rotation permanente, surbrillance de zone, raccourcis, mode focus.
4. Cache de checkpoints pour annuler/rétablir.
5. Catalogue de produits en données.

**Vague 2 — le cœur du réalisme**
6. `pigment-km-v1` : multi-pigments et composition Kubelka-Munk.
7. Peau : SSS, double lobe, micro-normale, duvet ; maquillage qui modifie
   normale, SSS et rugosité.
8. Yeux : cornée réfractive et ménisque.
9. Régions paupières + atlas adaptatif ; fond de teint, fard, highlighter.
10. Cheveux de qualité AAA (§3.7) : BSDF de Marschner et multi-diffusion,
    ombres volumiques, silhouette sans crénelage ; puis fibres réelles avec LOD
    et dynamique de mèches.
11. Découpage de `studio.ts` en modules (au fil des points 6–10).

**Vague 3 — apprendre et jouer, produits réels**
12. Leçons guidées et score GPU (symétrie, dégradé, ΔE, zone cible).
13. Expressions (blendshapes ARKit du MetaHuman) et timelapse vidéo.
14. Applicateurs différenciés, paillettes et nacres.
15. Calibration de produits réels par swatches mesurés.
16. Ensuite seulement : pont caméra P1 (les blendshapes MediaPipe peuvent aussi
    animer l’avatar en « miroir vivant », sans transmettre d’image).

Le P0 du cahier reste la référence de recette : ces propositions n’en
dispensent pas (qualification 1080p prolongée, géodésiques/coutures UV,
scénarios de perte GPU, pont image/clip).
