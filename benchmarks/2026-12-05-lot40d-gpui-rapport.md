# Lot 40d — studio natif GPUI plein écran à îlots et verre liquide `studio-glass-v1` (5 décembre 2026)

Branche `claude/lot40d-gpui`, base `main` `da770d2` (Lot 39b). Conception de référence : `DESIGN_INTERFACE_2026-12-05.md` (plein écran à îlots, capsule d'outil toujours visible). Contrat qualité du verre : feuille de route Liquid Glass de la Blob Suite (lecture seule). Aucune ligne n'est reprise de la référence jeantimex, dont la licence n'est pas clarifiée : le shader est une réimplémentation.

Périmètre respecté : `apps/web-studio/` et les formats `MakeupLook` / `.makeup` ne sont pas touchés ; `Cargo.lock` inchangés ; versions GPUI / NSH / wgpu verrouillées inchangées ; `#![forbid(unsafe_code)]` partout ; `display_p3: false` conservé.

## 1. Mise en page plein écran à îlots (`apps/desktop-gpui/src/layout.rs`)

- La vue 3D occupe toute la fenêtre (`ObjectFit::Fill`) ; la cible de rendu suit le rapport de la fenêtre (`render_extent` : côté court 512, côté long ≤ 1024, soit `819 × 512` en 1280 × 800) dans le `DynamicRenderTarget` pré-alloué 1024² (`set_viewport`, **`allocs = 1`**, aucune réallocation à l'ouverture d'un îlot ou au redimensionnement).
- Îlots calculés de façon déterministe par `compute_islands()` et partagés entre GPUI et les formes de verre : statut (glisser de fenêtre), rail d'étapes en pilule verticale (6 étapes), îlot haut droit (annuler, rétablir, réinitialiser, options, plein écran), dock d'outils, tiroir d'options (épinglable, sous l'îlot haut droit), capsule, liste des étapes, menu contextuel. Toutes les cibles font au moins 44 px.
- Le tiroir d'options et le menu contextuel façon Photoshop (clic droit bref `< 5 px`, `< 350 ms`, clampé, `Échap`) deviennent des îlots ; le panneau gauche du Lot 39a est fermé par défaut.
- Preuve : l'ouverture du tiroir, de la liste des étapes et du menu contextuel ne relance pas le rendu 3D (`rendus_3d_constants=true`) ; seul le verre est recomposé.

## 2. Capsule d'outil bas centre (`state.rs`, `ui.rs`)

- Toujours visible : étape, pastille + nom + fini du produit (réserve si entamée), outil (`Déposer`, `Estomper`, `Effacer`, `Rotation`), diamètre estimé (≈ mm), symétrie miroir, ouverture de la liste des étapes.
- Mémoire par étape (`StepMemory` : outil et produit) ; les étapes non peignables (Visage, Bijoux, Rendu) forcent `Rotation`. La peinture filtre les dépôts par produit actif.
- Interactions : clic sur un segment (étape → liste, produit → produit suivant, outil → outil suivant), molette sur la capsule (taille), glisser horizontal (taille), raccourcis `Tab` (étape), `[` / `]` (taille), `M` (miroir), `R` (recadrer), `⌘Z` / `⇧⌘Z`.

## 3. Plein écran système macOS

- Touche `F` et bouton de l'îlot haut droit → `Window::toggle_fullscreen()` ; l'état suit `is_fullscreen()` à chaque rendu (retour par `Échap`/feu vert/`F` propre). Le profil NSH déclare `fullscreen_primary` (collection behavior `FullScreenPrimary`) sur macOS.
- Non couvert par la capture fenêtre masquée (une fenêtre plein écran serait visible) : vérifié par compilation et par le chemin de redimensionnement commun (`sync_window`).

## 4. Verre liquide réel `studio-glass-v1` (`crates/makeup-render/src/glass/`)

- `glass.wgsl` + `mod.rs`, sans dépendance GPUI : réutilisable tel quel par le studio web (WebGPU). Uniforme `GlassUniform` de **560 o** (`bytemuck::Pod`, documenté dans le module) : en-tête (dimensions actives, nombre, activé), lumière (direction, décalage et flou d'ombre), teinte, puis **≤ 8 formes** de 64 o (centre, demi-tailles, rayon, type `RoundedRect`/`Pill`/`Squircle` en SDF L2/L4, opacité, pression, réfraction, biseau, grossissement, aberration chromatique, flou, spéculaire, ombre, liseré).
- Passe plein écran : copie exacte de la scène hors empreinte (`return base` au bit près), profil de bord dans le biseau (normale par différences centrées), réfraction + grossissement, aberration R/B, flou Vogel 8 lectures bilinéaires, teinte, spéculaire orienté lumière, ombre douce.
- Ressort `GlassSpring` (pression, étirement, décalage ; sous-pas 240 Hz, sous-amorti) appliqué à la capsule sur appui / glisser / relâchement ; animation par `request_animation_frame`, arrêtée au repos et désactivée sous « réduire les animations ». Les autres îlots s'estompent à 25 % pendant un geste de peinture.
- Repli opaque (bouton Verre liquide / Opaque, `.solid-ui`) : bloc désactivé = copie de la scène au bit près, îlots à fond opaque.

## Mesures (Apple M4, Metal, release sauf mention)

Charge du Mac élevée pendant les mesures (load average 13 à 18, autres sessions) : les temps sont des temps murs CPU autour de soumission + attente, pas des horodatages GPU.

| Mesure | Valeur |
|---|---|
| Verre 1280×800, disposition courante 5 formes (lots de 24 passes) | **0,394 ms** par passe, copie incluse |
| Verre 1280×800, pire cas 7 formes (42 % de l'écran) | 0,521 à 0,613 ms par passe, dont copie plein écran 0,072 à 0,294 ms ; surcoût du verre 0,319 à 0,449 ms |
| Passe isolée avec soumission et attente | 0,64 à 0,88 ms |
| `--headless-check` : plein écran 819×512, 5 formes | verre 0,683 ms (soumission comprise), rendu 3D 4,190 ms, `allocs_plein_ecran=1` |
| `--headless-check` 512² (référence 39b) | 4,534 ms GPU, `allocs=1` |
| Binaire release | **24 600 640 o** (39b : 24 529 200 o, +71 440 o) |

La cible « < 0,5 ms à 1280×800 » est atteinte pour la disposition courante et pour le surcoût du pire cas ; le pire cas copie comprise la dépasse sous forte charge.

## Validation (Portly)

- `crates/makeup-render` : `cargo fmt --check`, `cargo clippy --all-targets -D warnings` vert, test `glass_pipeline` (release) : désactivé = scène au bit près ; **0 pixel modifié hors empreinte** sur 588 981 ; 351 122 / 435 019 pixels modifiés sous les formes ; pression = 28 607 px de capsule modifiés.
- `apps/desktop-gpui` : `cargo fmt --check`, **14/14** tests unitaires (dont `fullscreen_view_and_glass_keep_scene_bit_exact_outside_islands`, `capsule_steps_remember_tool_and_product_per_step`), `cargo clippy --all-targets -D warnings` vert (seul l'avertissement futur préexistant `block v0.1.6`), build release, `--headless-check`.
- Preuve de capture fenêtre masquée GPUI `1280 × 800` (`tests/gpui_capture.rs`) : 5 îlots, `hors_ilots_identiques=341 907` pixels identiques avec et sans verre, empreinte modifiée 48 794 / 77 421, tiroir 51 753 px, liste des étapes 27 970 px, ressort 19 785 px, menu 57 926 px, rendus 3D constants à l'ouverture des îlots. Captures (non versionnées) dans `output/lot40d-gpui/` : `01-plein-ecran-verre.png`, `02-tiroir-et-etapes.png`, `03-capsule-ressort.png`, `04-repli-opaque.png`.

## Limites

- Mémoire par étape en session seulement (pas de préférence persistée) ; le produit se change par cycle dans la capsule, sans nuancier complet.
- Plein écran système non exercé en capture automatique (une fenêtre visible volerait le focus).
- Le verre réfracte l'image 3D seule : le texte et les contrôles GPUI sont dessinés au-dessus, non réfractés.
- Temps mesurés en temps mur sous forte charge ; pas de requêtes d'horodatage GPU.
