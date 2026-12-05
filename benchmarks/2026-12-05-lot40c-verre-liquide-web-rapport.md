# Lot 40c — verre liquide réfractif sous les îlots du plein écran web

Date : 5 décembre 2026. Branche `t3/lot40c-verre-liquide-web`, partie de `c6d281b` (intégration des lots 40a/40b et 40d).

## Objet

Le plein écran à îlots du lot 40a posait des îlots CSS translucides (`backdrop-filter: blur`) au-dessus du visage. Le lot
40c remplace ce flou, quand c'est possible, par une vraie réfraction de l'image de scène, en reprenant le modèle
`studio-glass-v1` du studio natif (lot 40d, `crates/makeup-render/src/glass/`).

## Ce qui est livré

### Modèle partagé avec le natif

- `apps/web-studio/src/studio-glass-model.ts` contient les constantes `GlassOptics::studio_v1` (réfraction 9, biseau 14,
  grossissement 1,035, chroma 0,18, flou 3,5, spéculaire 0,38, ombre 0,28, liseré 1,6). On y trouve aussi l'échelle
  0,82 de `layout.rs`, la lumière (-0,55, -0,83, 5·s, 9·s), le bloc uniforme `GlassUniform` de 560 o (35 vec4, au plus
  8 formes) et l'empreinte conservatrice `glassFootprintContains`.
- `tests/studio-glass.test.ts` relit `mod.rs`, `layout.rs` et `glass.wgsl`. Il vérifie que les constantes et les
  littéraux des formules sont identiques des deux côtés, puis contrôle l'empaquetage et l'empreinte.

### Passe TSL (`studio-glass.ts`, chunk paresseux)

- C'est un port fidèle de `glass_sdf` (rectangle arrondi, pilule, squircle en norme L4) et de `glass_normal` (différences
  centrées, e = 0,75). Le shader reprend aussi :
  - le biseau en smoothstep ;
  - le grossissement et l'amplitude modulés par la pression ;
  - le flou de Vogel à 8 échantillons (angle d'or 2,39996323) ;
  - l'aberration chromatique limitée au biseau ;
  - le liseré spéculaire orienté par la lumière (`facing + 0,35 · back`) ;
  - l'antialiasing d'un pixel sur la silhouette.
- **Copie exacte hors des îlots.**
  - `StudioLighting` rend la scène (pré-passe, cheveux, tone mapping, sRGB) dans une cible RGBA8 de la taille du tampon
    d'affichage.
  - Un quad la recopie ensuite vers le canevas par `textureLoad`. Comme la valeur relue est la même valeur 8 bits, tout
    pixel hors des îlots est **identique au bit près**.
  - Le canevas n'est jamais redimensionné. Changer les îlots ne modifie que des uniformes ; le shader, lui, est construit
    une seule fois, avec les 8 formes déroulées.
- **Intégration au studio.** `Studio` n'expose que deux points d'entrée :
  - le crochet `setGlass(frame)`, qui demande une image ;
  - `attachGlass(host, root)`, qui charge le chunk.

  À chaque image présentée, `frame()` demande la passe au crochet. Le crochet ne l'active jamais pendant un appui, ce
  qui évite toute compilation ou tout changement de chemin de rendu pendant un geste. Les captures (photo, portraits
  d'éclairage) retirent le verre ; il revient à l'image suivante.
- **Îlots mesurés.** Les îlots sont mesurés dans le DOM hors geste : `MutationObserver` sur les classes et les
  attributs d'ouverture, `transitionend`, redimensionnement, le tout regroupé par `requestAnimationFrame`. Liste par
  priorité : capsule, tiroir, bandeau d'étapes, îlot haut, historique, rail, vues, boutons d'historique, statut, guide.
  Sont exclus les éléments imbriqués, invisibles ou à fond transparent. Une liste modifiée redemande une image (rendu à
  la demande). Pendant un geste (`is-stroking`), les îlots passent à 25 % d'opacité comme leur CSS ; la capsule reste
  pleine.

### Conditions d'activation et repli

| Situation | Verre | Îlots |
| --- | --- | --- |
| WebGPU, niveau Moyen/Élevé/Auto, option active | oui | papier CSS 66 %, sans `backdrop-filter` |
| Option désactivée (`makeup-lab.studio-glass.v1 = off`) | non, **module non chargé** | flou CSS historique |
| WebGL2 | non | flou CSS historique |
| Niveau graphique Bas | non | flou CSS historique |
| `prefers-reduced-transparency` / `.solid-ui` | non, module non chargé | opaques (40a) |
| Anciens bancs sans option ou en Atelier classique | non (pas d'`ImmersiveChrome`) | inchangés |

Le réglage se trouve dans DialKit, « Graphismes · Verre liquide », en mode Simple. Il est activé par défaut et enregistré
sous `makeup-lab.studio-glass.v1` (par `preference-store.ts`, inscrit dans `storage-keys.ts`), hors look et hors projet.
Aucune texture ni aucun attribut n'est ajouté à la peau. Aucun format n'est modifié.

### Écarts voulus avec le natif

- **Pas de teinte.** Le natif assombrit le verre (alpha 0,40). Sur le web, chaque îlot garde la couleur de son papier
  CSS (îlots clairs à texte sombre, capsule sombre à texte clair), ce qui préserve les contrastes. Le bloc garde ses
  emplacements, remplis de zéros.
- **Pas d'ombre portée dans la passe.** Les îlots CSS ont déjà `--island-shadow` : la passe l'aurait doublée.
  L'empreinte du modèle reste calculée avec la portée de l'ombre ; c'est donc un sur-ensemble, toujours sûr.
- **Pression de la capsule à 0.** Le ressort `GlassSpring::press` n'est pas porté. Le shader garde les termes de
  pression, qui valent 0 sur le web.
- **Reflet interne doux omis.** Le terme `0,06 × spéculaire × biseau` est invisible sous le papier CSS.

Ces trois retraits, ajoutés au déplacement du chargement dans `Studio`, ont servi à tenir le budget de JS total (voir
plus bas).

## Validation

Mac Apple M4, Chrome headless (Playwright, `--enable-unsafe-webgpu,--ignore-gpu-blocklist`), serveur Vite du worktree
via Portly (port 5491), profils jetables, sans IndexedDB de l'utilisateur. Charge moyenne du Mac pendant les mesures :
3,7 à 4,1.

### Pilote `scripts/lot40c-glass-drive.mjs` : 17/17

Rapport : `output/lot40c/report.json`. Les captures `desktop-glass.png`, `desktop-no-glass.png`,
`desktop-drawer-glass.png` et `mobile-glass.png` sont dans `output/lot40c/`.

Méthode de comparaison des pixels : trois rendus successifs dans la même tâche (verre, sans verre, verre). Les deux
rendus avec verre contrôlent le déterminisme ; aucun pixel n'a varié entre eux.

| Contrôle | Résultat |
| --- | --- |
| Bureau 1440 × 900, verre actif | 7 formes, flou CSS retiré de la capsule |
| Hors empreinte (bureau) | **0** pixel différent sur 1 053 802, écart max 0 ; 22 255 pixels réfractés dans l'empreinte |
| Tiroir ouvert | 7 → 8 formes, canevas inchangé (1440 × 900), **0** pixel différent sur 753 592 hors empreinte |
| Capture photo | verre retiré pendant la capture, rétabli à l'image suivante (≈ 0,1 s) |
| Mobile 390 × 844 (ratio 3, tampon 585 × 1266) | 3 formes, **0** pixel différent sur 627 339 hors empreinte |
| Option désactivée | pas de passe, module non chargé, flou CSS conservé |
| WebGL2 | pas de passe, flou CSS conservé |
| Niveau Bas | pas de passe, flou CSS conservé |
| Erreurs console | aucune dans tous les parcours |

### Coût GPU en 1080p

Mesuré dans la fenêtre 1920 × 1080 (tampon 1920 × 1080). On prend la médiane de 12 paires alternées de 20 rendus, avec
attente de la file WebGPU.

| Configuration | Sans verre | Avec verre | Écart |
| --- | --- | --- | --- |
| 7 îlots | 8,40 ms | 8,85 ms | **+0,155 ms** (médiane des écarts appariés) |
| Tiroir ouvert, 8 îlots | 7,82 ms | 7,98 ms | **+0,175 ms** |

C'est cohérent avec le natif (0,394 ms à 1280 × 800 pour 5 formes, avec ombre et teinte). L'achèvement de la file
WebGPU indique un ordre de grandeur, pas une durée GPU isolée.

### Autres contrôles

- `npm run typecheck` : vert.
- `npm run check:performance` :

  | Mesure | Valeur | Budget ou référence |
  | --- | --- | --- |
  | JS initial gzip | 799 403 o | 800 000 o (référence `c6d281b` : 799 002 o) |
  | JS total gzip | 1 939 913 o | 1 940 000 o (référence : 1 936 881 o) |
  | Pipelines au chargement | 39 | inchangés |

  Le chunk `studio-glass` pèse 2 726 o gzip.
- `scripts/lot40-layout-drive.mjs` : 160/160 contrôles, aucune erreur ; capsule toujours visible, canevas jamais
  redimensionné.
- `tests/studio-glass.test.ts` : 4/4.
- Suite complète `npm test -- --maxWorkers=4` : 2 359 tests réussis, 1 ignoré, 3 échecs. Les 3 échecs sont ceux déjà
  connus de `tests/face-motion-pointer.test.ts`, antérieurs à ce lot.

## Limites

- Aucun essai sur un téléphone ou un iPad physique, ni sur Safari. Le verre ne s'active qu'en WebGPU.
- La teinte, l'ombre portée, le ressort de pression et le reflet interne du natif ne sont pas portés (voir les écarts
  voulus).
- **Budget.** Il reste 87 o de marge sur le JS total. Toute évolution du verre devra se compenser ailleurs.
- **Îlots.** Au plus 8 îlots réfractés ; au-delà, les suivants gardent leur papier mais perdent aussi leur flou CSS.
  Les règles CSS visent la liste de sélecteurs, pas la liste effectivement retenue.
- **Arrondis.** Un îlot à coins arrondis non pilule est approché par un rectangle arrondi au rayon de son coin haut
  gauche.
- **Mesures.** Le coût a été mesuré sous une charge de 4, à la limite fixée par `AGENTS.md` pour qualifier des chiffres.
