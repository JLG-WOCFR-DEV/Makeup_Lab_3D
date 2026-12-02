# Lot 29 — Mode Défi, score CIELAB et carte thermique (2 décembre 2026)

Feuille de route : `ROADMAP_2026-12-02_OPUS_CHATGPT.md`, lot 29. Branche de worktree `t3/challenge-mode-cielab-score`, depuis `e72dc94`.

## Ce qui est livré

| Fichier | Rôle |
| --- | --- |
| `packages/paint-engine/src/challenge-score.ts` | `challenge-score-v1` : moteur pur et déterministe. Réduction d'une composition d'atlas en grille 128², CIEDE2000, quatre axes, grille d'écarts de la carte thermique, conseils par axe. |
| `apps/web-studio/src/challenge-sample.ts` | Composition CPU des looks comparés dans un atlas jetable : cible de style rejouée depuis son journal publié, `.makeup` ou gestes JSON de référence, étude ouverte depuis son checkpoint. |
| `apps/web-studio/src/challenge-heatmap.ts` | `challenge-heatmap-v1` : surimpression d'affichage seule, sur le modèle de `zone-outlines-v1`. |
| `apps/web-studio/src/ChallengeMode.tsx`, `challenge.css` | Panneau non modal chargé en `React.lazy` : cible, chronomètre, « Évaluer mon look », score détaillé, conseils, carte thermique, records. |
| `apps/web-studio/src/challenge-records.ts` | Records locaux `makeup-lab.challenges.v1` (inscrite dans `storage-keys.ts`), hors look et projet. |
| `Studio` (`studio.ts`) | `captureChallenge()`, `challengeRegions()`, `showChallengeHeatmap()`, `hideChallengeHeatmap()` ; `snapshot.challengeHeatmap`. |
| Entrées | `StylesPanel` : « Lancer un défi » et « Relever le défi » sur chaque style ; `⌘K` → « Lancer un défi ». |
| Preuves | `tests/challenge-score.test.ts` (13 tests), `scripts/challenge-drive.mjs` (parcours réel sans écran, trois moteurs). |

## Choix de mesure

Le score compare les **champs** dans l'espace UV canonique, pas une capture d'écran. Les deux looks sont composés par
`PaintAtlas.compose(look, …, overlay = true, 'pigment-km-v1')`, puis recomposés sur la peau de référence de l'atlas avec la
formule Kubelka-Munk de la composition directe (R + T·b / (1 − R·b)). La « même pose neutre et le même éclairage » de la
feuille de route sont donc identiques par construction : le score ne dépend ni du visage, ni de la caméra, ni de l'ambiance.
La couverture d'un texel est max(couverture des pigments, brillance du gloss).

La grille de 128² (cellules de 8 texels) tolère un léger décalage. Chaque cellule prend le groupe majoritaire de ses texels :
teint (visage, peau périphérique, cou), joues, paupières, lèvres, sourcils ; les cils ne sont pas notés.

| Axe | Points | Formule |
| --- | --- | --- |
| Couleurs et carnation | 30 | Par région maquillée dans la cible : ΔE2000 entre la couleur moyenne (pondérée par la couverture) de l'étude et celle de la cible ; 1 − ΔE / 20. Région non maquillée dans l'étude : 0. |
| Placement et couverture | 30 | IoU souple Σ min / Σ max des couvertures, par région maquillée dans l'une ou l'autre, pondéré par la racine de la surface. |
| Symétrie | 20 | Joues, paupières, lèvres, sourcils : écart Σ\|a − b\| / Σ(a + b) entre cellules miroir (u ↔ 1 − u) de l'étude, rapporté à celui de la cible. |
| Fondu et bords | 20 | Dureté Σ\|∇c\|² / Σ\|∇c\| (rapportée à la couverture maximale) de l'étude, divisée par celle de la cible ; 1 − \|log₂ r\| / 2. r > 1 : bords trop nets ou plaques ; r < 1 : contour trop flou. |

Une étude vide contre une cible maquillée obtient 0 sur les quatre axes. Carte : vert = couverture et couleur proches ;
ambre = trop léger, absent ou couleur décalée (ΔE2000 > 8) ; rouge = trop chargé, bord plus dur que la cible, ou maquillage
là où la cible n'en a pas. Toute modification des constantes `CHALLENGE_SCORE` exige un nouveau modèle versionné.

Les teintes de la cible suivent la carnation du visage ouvert : les produits du journal sont remplacés par
`CARNATION_SUBSTITUTES` (même famille seulement), après le rejeu ; le placement reste celui de l'exemple. Les six exemples
rejouables restent ceux de draft17 (Neutre, carnation moyenne).

## Mesuré

### Tests unitaires (`tests/challenge-score.test.ts`, 13 tests)

- CIEDE2000 : six paires de la table de Sharma, Wu et Dalal à 10⁻³ près.
- Visage synthétique : look identique **100/100** et carte entièrement verte ; visage nu **0/100**, sans case verte ; une seule
  joue → symétrie des joues < 0,05, côté gauche nommé ; disque net contre blush estompé → dureté × > 1,3, conseil
  « estompez », cases rouges ; lèvres plus foncées → ΔE > 5, ΔL\* < 0, conseil « trop foncée », placement intact ;
  débordement sur le teint → placement du teint à 0, conseil « déborde », cases rouges ; déterminisme et convention de lignes
  de la carte.
- Exemple réel Clean girl rejoué sur CPU : identique 100, visage nu ≤ 15 (0), moitié des gestes entre 30 et 90 (61,3 au
  calibrage, 92,3 à 85 % des gestes).
- Records : meilleur score, temps du record, essais, égalité battue au chronomètre, borne de 40 cibles, entrées invalides
  ignorées, lecture/écriture de `makeup-lab.challenges.v1`, stockage absent ou JSON corrompu.

### Calibrage sur les exemples (CPU, Node)

| Étude → cible | Total | Couleurs / Placement / Symétrie / Fondu |
| --- | --- | --- |
| Clean girl → Clean girl | 100 | 30 / 30 / 20 / 20 |
| Visage nu → Clean girl, Latte, Smoky | 0 | 0 / 0 / 0 / 0 |
| Moitié de Clean girl → Clean girl | 61,3 | 20 / 18,9 / 10 / 12,3 |
| 85 % de Clean girl → Clean girl | 92,3 | 29,9 / 24,2 / 19,5 / 18,8 |
| Latte → Clean girl | 63,9 | 24,9 / 10,1 / 19,3 / 9,7 |
| Smoky → Latte | 45,5 | 12,8 / 7,9 / 13,3 / 11,5 |

### Parcours réel (`scripts/challenge-drive.mjs`, bundle figé, Chrome for Testing sans écran, profil jetable)

`?example=clean-girl&step=makeup`, `⌘K` → « Lancer un défi » → cible → « Évaluer mon look ». Charge du Mac 15 à 25 : les
durées sont indicatives.

| Moteur | Identique | Réévaluation | Autre cible (Smoky) | Témoin | Carte visible | Carte masquée | Pinceau |
| --- | --- | --- | --- | --- | --- | --- | --- |
| WebGPU / WebGPU compute | 100 (2,2 s) | 100 (0,39 s) | 42,1 (3,4 s) | 0/255 | 15 211 px | **0/255** | carte éteinte, maillage retiré |
| WebGPU / CPU | 100 (2,6 s) | 100 (0,87 s) | 42,1 (3,7 s) | 0/255 | 15 211 px | **0/255** | idem |
| WebGL2 / CPU | 100 (1,9 s) | 100 (0,36 s) | 42,1 (3,4 s) | 0/255 | 15 212 px | **0/255** | idem |

- La cible est rejouée sur CPU, l'étude vient du moteur autoritaire (champs GPU sur WebGPU compute) : le score reste 100.
- « Carte masquée » compare l'image après affichage puis masquage de la carte à l'image d'avant toute carte, à caméra, pose
  et mouvements figés ; le témoin (deux images successives sans carte) est aussi à 0/255. Sans carte demandée, aucun maillage
  de surimpression n'existe dans la scène (`challenge-heatmap-v1` absent du graphe), et le module n'est chargé qu'à la
  première carte affichée.
- Un appui de pinceau (`pointerdown`, outil Déposer) éteint la carte, retire le maillage et repasse le bouton à
  `aria-pressed="false"`.
- Aucune cible du panneau sous 44 px ; aucune erreur de page ni de console.
- Captures : `output/challenge-drive/<moteur>-sans-carte.png`, `-carte-thermique.png`, `-panneau-*.png`, rapports JSON.

### Budgets (`npm run check:performance`)

| | `e72dc94` | Lot 29 | Plafond |
| --- | --- | --- | --- |
| JS initial gzip | 792 176 | 792 725 (+549) | 800 000 |
| JS total gzip | 1 916 792 | 1 927 340 (+10 548) | 1 940 000 |
| Pipelines au chargement | — | 39 (3 inutilisés) | 42 (4) |

Les +549 octets initiaux sont les méthodes ajoutées à `Studio` et le branchement dans `App` ; le panneau (7,5 Ko gzip), le
moteur de score et la carte (1,1 Ko gzip) sont des chunks différés. Référence mesurée sur une extraction `git archive` de
`e72dc94` avec la même configuration de build.

### Vérifications

`oxlint` (aucun avertissement sur les fichiers du lot), `tsc --noEmit`, `npm run build`, `npm run check:performance`, suite
rapide complète (159 fichiers, 1 507 tests, 1 ignoré). `oxfmt --check` signale uniquement
`packages/paint-engine/src/flow-kernel.generated.ts`, inchangé depuis `e72dc94` (écart antérieur au lot). La suite lente
n'a pas été relancée : aucun de ses modules n'est touché.

## Écarté

Un worker dédié à la composition a été écrit puis retiré : il dupliquait le moteur de peinture, le catalogue et les
validateurs de looks (88 Ko gzip) et portait le JS total à 2 014 642 octets, au-delà du plafond de 1 940 000. La
composition se fait donc sur le fil principal dans le chunk du défi : le rejeu de la cible cède la main
(`replayFilmTimelineAsync`), la composition de l'atlas reste d'un tenant (environ 0,75 à 1 s à 1024² sous Node).

## Limites

- Le score note les champs et la composition de l'atlas sur une peau de référence, pas l'image rendue : la peau native de
  l'avatar, les cheveux, les fibres de cils (le mascara n'est pas noté), les reflets et les paillettes n'y entrent pas.
- La carte thermique est en grille 128² filtrée : elle situe les écarts, elle ne trace pas un bord au texel près.
- La symétrie suppose un atlas UV1 symétrique en u ↔ 1 − u ; l'asymétrie propre de la cible est retranchée.
- Les cibles de style ne sont adaptées à la carnation que par la couleur (table `CARNATION_SUBSTITUTES`) ; aucune
  adaptation à la forme des yeux. Une cible composée reste en mémoire pendant la session (par style et carnation ou par
  fichier).
- Pendant la composition (une fois par évaluation, plus le rejeu de la cible la première fois), l'interface reste figée
  environ une seconde.
- Les seuils (ΔE 20, deux octaves de dureté, seuils de la carte) sont calibrés sur six exemples synthétiques et réels, pas
  sur des jugements de maquilleuses ; un score n'est pas une mesure de qualité professionnelle.
- Le parcours n'est qualifié qu'en bureau ; la disposition mobile (`.is-mobile .challenge-card`) n'a pas de preuve dédiée.

## Corrections suite à la revue indépendante (Codex Sol)

- **Cible légèrement maquillée (`mass < present`)** : séparation de la présence réelle (`1e-6`) et du seuil nominal `present` (`2`) dans `scoreChallenge()`. Un visage nu obtient `0/100` (sans aucune cellule verte) même face à une cible très légère, et un look identique à cette cible obtient `100/100`.
- **Limite de taille avant lecture mémoire** : `ChallengeMode.tsx` contrôle `file.size > MAX_PROJECT_BYTES` avant `file.arrayBuffer()`, protège la lecture par `try/catch`, et calcule la clé de cache par `sha256` du contenu.
- **Étanchéité des régions entre masques** : le placement (IoU), la dureté des bords et la carte thermique comparent chaque région séparément (`current.group[i]` vs `target.group[i]`) sans confondre deux régions distinctes.
- **Dureté sur bandes alternées et conseil de symétrie** : `gradients()` mesure les écarts entre cellules adjacentes (détecte les bandes alternées 0/1) ; `asymmetry()` ne désigne `weakerSide` qu'au-delà de 15 % d'écart de masse, sinon `challengeAdvice()` signale un décalage de placement.
- **Cycle de vie, cache et accessibilité** : cache LRU borné à 8 cibles, numéros de série et `AbortSignal` vérifiés après chaque `await` (`fileTarget`, `styleTarget`, `evaluate`), extinction de la carte thermique sur `clear()`, `loadLook()`, `loadProject()`, `undo()`, `redo()`, `switchAvatar()` et changement de visage, fermeture par `Échap` et restauration du focus à la fermeture.
- **Vérification après corrections** : `oxlint` (0 avertissement, 0 erreur), `oxfmt --check` sur les fichiers modifiés, `tsc --noEmit`, `npm run build`, `vitest` (incluant 4 nouveaux tests de régression dans `tests/challenge-score.test.ts`) et `npm run check:performance` (JS initial gzip 792 759 octets / 800 000, JS total gzip 1 928 036 octets / 1 940 000, 39 pipelines dont 3 inutilisés).
