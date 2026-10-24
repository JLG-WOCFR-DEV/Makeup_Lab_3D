# Conversation 1 — Création d'une application de maquillage 3D

**Date :** 22 octobre 2026  
**Origine :** conversation en cours avec ChatGPT  
**Type :** transcription structurée à usage de passation  

> **Précision documentaire :** le message utilisateur est reproduit intégralement. La réponse de ChatGPT ci-dessous est retranscrite et réagencée en Markdown depuis le contenu visible de la conversation ; les éléments visuels et interactifs propres à l'interface ChatGPT ne sont pas inclus. Il ne faut donc pas traiter les réponses comme un export brut bit pour bit.

## Message de l'utilisateur — intégral

> J'aimerais faire une application de makeup en 3d mais presque photoréaliste et avec une gestion de la.physique pour les maquillages. Comment procéder ?

## Réponse de ChatGPT — contenu textuel

Oui. Et on peut aller nettement plus loin qu'une application classique de maquillage virtuel : créer un véritable **simulateur de maquillage 3D photoréaliste**, dans lequel les cosmétiques se comportent différemment suivant leur composition, la peau, les outils utilisés et les gestes de l'utilisateur.

Je verrais bien une application à mi-chemin entre **Procreate, un simulateur physique et un logiciel de création de personnages photoréalistes**.

L'enjeu principal n'est pas seulement de reproduire une belle peau en 3D. C'est de développer un moteur capable de simuler le dépôt de pigments, leur étalement, leur absorption apparente, les mélanges et la manière dont ils réagissent à la lumière.

### 1. Le niveau de réalisme à viser

Références visuelles initialement montrées dans la conversation : Character Creator / SkinGen (peau, pores, couches de maquillage) et Daz 3D (lèvres, pigments métallisés, carnations). Les images elles-mêmes ne sont pas jointes à cet export.

Quatre sous-systèmes nécessaires :

1. **Visage numérique réaliste** : géométrie, pores, rides, duvet, yeux, cils et animations faciales.
2. **Moteur de matériaux** : fond de teint, blush, rouge à lèvres, gloss, fard à paupières, mascara, etc.
3. **Moteur physique** : transfert de matière, pression du pinceau, frottement, viscosité, séchage et mélange.
4. **Moteur de rendu** : interaction entre lumière, pigments, film cosmétique et structure de la peau.

Un shader PBR décrit surtout l'apparence optique du produit. Pour la physique, il faut conserver un **état de matière évolutif**.

### 2. Quel moteur graphique choisir ?

| Solution | Intérêt | Orientation |
|---|---|---|
| Three.js + WebGPU + TSL | Application Web, shaders personnalisés, compute GPU, pinceaux | Choix conseillé |
| Unreal Engine + MetaHuman | Photoréalisme natif, personnages et éclairage | Alternative si le rendu seul domine |
| Blender | Modélisation, retopologie, UV, validation des textures | Outil de production incontournable |
| Rust + wgpu | Contrôle bas niveau rendu/calcul | Possible ultérieurement |

Choix conseillé : **Three.js, WebGPURenderer, TSL, compute shaders**, plutôt qu'un moteur 3D propriétaire créé intégralement. Le moteur WebGPU de Three.js est encore décrit comme expérimental ; verrouiller la version et vérifier les capacités précises. Utiliser MetaHuman ou Character Creator / SkinGen comme références ou sources de personnages selon leurs licences. Commencer par **un avatar prédéfini maîtrisé**, pas par une reconstruction webcam immédiate.

### 3. Moteur de maquillage physique

Le cœur doit être constitué de **couches de matière persistantes à la surface du visage**, et non uniquement de textures colorées.

Familles de produits détaillées :

- **Fond de teint liquide** : étalement, couverture progressive de la pigmentation de peau, accumulation dans les microreliefs, séchage ; épaisseur liée à l'opacité et à la réflectance.
- **Blush / poudres** : dépôts irréguliers dépendant pression, frottement, applicateur ; évolution de la diffusion lumineuse et de la rugosité apparente.
- **Rouge à lèvres crémeux** : adhérence aux lèvres, remplissage des microreliefs ; possibilité de superposer, étaler et effacer.
- **Gloss** : film visqueux transparent, spéculaire, épaisseur variable, accumulation dans les plis ; coulures éventuelles en cas d'excès.
- **Fards métallisés / paillettes** : micro-particules réfléchissantes avec tailles et orientations variables ; reflets dépendant de la lumière et de la pose.

Chaque produit aura sa fiche matériau : pigmentation, opacité, viscosité, adhérence, granulométrie, rugosité, épaisseur, humidité, indice de réfraction et coefficients optiques, chacun seulement si pertinent.

### 4. Projection et simulation sur un visage 3D

Pipeline proposé :

```
Geste utilisateur (pinceau, éponge, doigt)
    ↓
Raycasting sur le maillage 3D et coordonnées UV
    ↓
Simulation GPU (dépôt, transfert, étalement, séchage, mélange)
    ↓
Cartes de matière persistantes (pigments / épaisseur / humidité / relief)
    ↓
Shader optique peau + cosmétiques + éclairage
```

Lors d'un geste :

1. Identifier le point de contact 3D.
2. Projeter vers la texture du visage.
3. Transférer la matière selon pression, vitesse et charge du pinceau.
4. Mettre à jour étalement et adhérence.
5. Écrire les champs de matière.
6. Recalculer l'apparence optique.

Le résultat reste attaché au visage quand celui-ci tourne et change d'expression. Points difficiles : couture UV, limites entre matériaux, paupières mobiles, commissures, cils.

Trois niveaux de simulation pour éviter un coût excessif :

- Poudres : transfert stochastique / carte de densité.
- Crèmes / liquides : simulation surfacique 2D avec épaisseur, humidité, transport.
- Gouttes visibles : particules ou géométrie 3D additionnelles seulement si utiles.

### 5. Optique des pigments

L'alpha blending RGB standard ne représente pas fidèlement le mélange de pigments. Piste : approche **Kubelka–Munk** pour l'absorption et la diffusion lumineuse de couches pigmentées d'épaisseur variable ; modèles cosmétiques PBR et recherches en reproduction spectrale du fond de teint.

Proposition de deux niveaux : modèle approximatif rapide pour interaction, modèle d'absorption/diffusion plus poussé pour haute qualité. La fidélité colorimétrique de produits réels exige des mesures physiques, sinon il ne faut pas prétendre à une prédiction exacte.

Références citées à l'époque (titres et liens retrouvables dans le dossier technique) :

- *Physically based cosmetic rendering* (2013).
- *A Practical Approach to Physically-Based Reproduction of Diffusive Cosmetics* (2018).
- *Geometry-Aware Foundation Makeup Simulation Using Radiative Transfer Models* (2026).

### 6. Peau photoréaliste

Traiter indépendamment : géométrie / microrelief / normales, **subsurface scattering (SSS)**, rugosité spatialisée, film lacrymal, cornée et iris, cils, duvet, éclairage HDR et température de couleur. Les différentes carnations doivent être vérifiées. Produire et retoucher les assets dans Blender. Le visage serait inspecté à différentes distances et sous plusieurs sources lumineuses.

### 7. Architecture conseillée

- **TypeScript / React** : UI, produits, palette, outils, calques, sauvegardes.
- **Three.js / TSL** : visage 3D, matériaux et lumières, caméra, rendu.
- **WebGPU compute** : projection du pinceau, textures persistantes, masques et couches.
- **TSL / WGSL** : transfert, étalement, interactions, humidité, séchage.
- **Blender / glTF** : assets 3D, rig, textures, applicateurs.

Séparer la simulation, le rendu et l'UI pour pouvoir migrer plus tard une partie vers une solution native. Alerte mémoire : quatre textures RGBA16F 2048×2048 représentent environ **128 Mio**, avant double buffering et cibles de rendu. Prévoir régions actives et formats adaptés.

### 8. Découpage initial en six jalons

1. **Visage photoréaliste** manipulable, textures haute définition, SSS, studio lighting.
2. **Peinture sur la peau** : pinceau, dépôt, gomme, intensité, undo, couches.
3. **Physique des matières** : blush poudre, rouge crémeux, gloss.
4. **Réalisme optique** : épaisseur, absorption, rugosité, éclairages de comparaison.
5. **Outils avancés** : eyeliner, fards, fond de teint, mascara, applicateurs et expressions.
6. **Visages personnalisés et caméra** : morphologies, carnations, webcam.

Pour la caméra, MediaPipe Face Landmarker est envisagé (478 landmarks et 52 coefficients d'expression évoqués dans l'échange). Cette option est distincte de la simulation physique du studio.

### 9. Première démonstration envisagée

Petit studio 3D avec tête rotative, outil pinceau, palette, éclairage ajustable, macro, avant/après. **Test décisif : déposer du gloss sur les lèvres ; le film se forme sous le pinceau puis reste visuellement cohérent lorsque le visage tourne et que l'éclairage change.**

Environnement de développement de l'utilisateur : RTX 4080 ; Nikon Z6 III utilisable pour des photographies de référence sous lumière contrôlée. Le matériel est mentionné comme piste de production, sans aucune mesure de performance réalisée.

### 10. Question posée par l'assistant en fin de message

Deux décisions étaient proposées :

- **Type d'application** : studio 3D / essayage sur visage caméra / **hybride studio puis caméra**.
- **Priorité** : physique crédible / rendu photoréaliste maximal / **équilibre physique et photoréalisme**.

L'utilisateur a choisi les deux options en gras dans le message suivant.

---

**Notes de fidélité**

- Les illustrations et composants visuels ChatGPT (images de référence, diagrammes, boutons et radio options) ont été convertis en descriptions textuelles.
- Les références de citations temporaires de ChatGPT n'ont pas été exportées ; des liens explicites figurent dans `02_DOSSIER_TECHNIQUE/README.md`.
- Les propositions ici précèdent les décisions formalisées dans la conversation 2. Quand une proposition initiale diverge du cahier final, le cahier final prévaut.
