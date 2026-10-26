# Pigments mélangés par Kubelka-Munk (`pigment-km-v1`) — 26 octobre 2026

Première étape de la vague 2 de `BILAN_PROPOSITIONS_2026-10-24.md`, réalisée
par Claude sur la branche `vague-1-eclairage`. Elle porte sur la composition
optique uniquement : aucun champ physique, geste, look ou projet ne change.

## Résultat

- **Avant.** Chaque produit d’un texel recouvrait le précédent par alpha, dans
  l’ordre des calques, c’est-à-dire l’ordre de la trousse et non l’ordre du
  geste. Deux produits sur la même joue donnaient la teinte du dernier calque.
- **Maintenant.** Les produits d’un texel forment un seul film mélangé : leurs
  coefficients d’absorption K et de diffusion S s’additionnent. Ce film est posé
  sur la peau comme une couche de Kubelka à deux flux, interréflexions comprises.
  Le résultat ne dépend plus de l’ordre des calques.
- **Un produit seul reste quasi identique à l’ancien rendu** (au plus 3/255 par
  canal en test, ΔE moyen de 0,04 à 0,35 selon le produit dans la calibration).
  Les études existantes ne changent donc pratiquement pas ; seules les
  superpositions se mélangent.
- Le réglage « Pigments » (Le rendu) choisit entre « Mélange · Kubelka-Munk »
  (par défaut) et « Superposition · historique ». C’est un réglage de rendu,
  mémorisé pour le navigateur (`makeup-lab.pigments.v1`), hors look et hors
  projet, comme l’éclairage.

Exemples, deux produits à profondeur optique égale (1,2 sur la joue, 1,5 sur la
lèvre), en sRGB :

| Mélange | Kubelka-Munk | Alpha A puis B | Alpha B puis A | ΔE entre les deux ordres alpha |
|---|---|---|---|---|
| Blush pêche + blush prune | `#b86e67` | `#a85f64` | `#c87b6b` | 15,4 |
| Blush rose + poudre bronzante | `#b36960` | `#af715e` | `#b66163` | 13,7 |
| Rouge carmin + nude rosé | `#ac5654` | `#b06660` | `#a84146` | 17,0 |
| Rouge framboise + brique mat | `#a13541` | `#9b3938` | `#a7304a` | 13,3 |

L’alpha donnait une teinte qui dépendait de l’ordre à ΔE 13–17 près. Kubelka-Munk
donne une seule teinte, entre les deux, à ΔE 6–10 de chacune.

## Modèle `pigment-km-v1`

`packages/paint-engine/src/optics.ts` (référence pure), `PaintAtlas.compose()`
(CPU) et `GPUPaintAtlas.surfaceNodes()` (TSL).

- **Profondeur optique** d’un calque au texel :
  `τ = 2,3·quantité + absorption·pigment`. C’est l’exposant historique de
  l’alpha, multiplié par l’opacité, la visibilité et l’appartenance à la région.
- **Coefficients par produit et par canal RGB linéaire.** La teinte de masse
  R∞ = `opticalTintLinear` fixe le rapport K/S = (1 − R∞)² / 2R∞. L’échelle de S
  est ajustée par moindres carrés pour qu’un produit seul reproduise l’alpha
  historique :
  - profondeurs 0,05 à 3 ;
  - fonds de 0,15 à 0,55 ;
  - section dorée sur log S, 80 itérations fixes.

  Les coefficients sont donc identiques partout, et dérivables pour tout produit,
  y compris ceux des anciennes études. Le gloss, incolore, n’apporte rien au film
  coloré : son rendu de reflet et de rugosité est inchangé.
- **Film.** Absorption totale `k = Σ τ·K` et diffusion totale `s = Σ τ·S`, puis :
  - avec q = √(k² + 2ks), R = s·sh(q)/q ÷ D et T = 1/D, où
    D = (s + k)·sh(q)/q + ch(q) ;
  - cette écriture reste finie quand q → 0 : film absent, ou purement absorbant
    avec T = e^(−k) ;
  - q est plafonné à 40 en float32 ;
  - sur la peau : R + T²·peau / (1 − R·peau).
- **Peau native.** Sur le GPU, le fond est la texture de peau UV0. Le chemin CPU
  sur MetaHuman (WebGL2 ou `&paint=cpu`) transmet maintenant R et T² par canal
  (nouvelle texture `transmitTex`). Le shader recompose alors exactement la même
  formule ; le chemin alpha historique garde son encodage affine.
- Les deux modèles sont compilés dans le même shader, avec une bascule par
  uniforme : changer de réglage ne recompile rien.

## Vérifications

- `tests/pigments.test.ts`, 5 tests :
  - limites du modèle (film nul, absorbant pur, sans perte, couche épaisse = R∞) ;
  - teinte de masse retrouvée pour chaque produit du catalogue, gloss nul ;
  - produit seul à 3/255 de l’alpha historique pour chaque produit ;
  - mélange pêche + prune indépendant de l’ordre des calques (0/255), alors que
    l’alpha en dépend ;
  - superposition sur peau native égale à la composition directe à 3/255 près,
    pour les deux modèles.
- `scripts/pigment-qualification.html` (WebGPU, 128², 12 calques, 8 gestes
  superposés) : composition GPU égale au CPU **à 0/255** pour les deux modèles.
- Build et suite complète via Portly `tmp_0c788d92` : 18 fichiers, 126 tests,
  sortie 0.
- Studio réel `?avatar=metahuman`, origine de test `127.0.0.1` :
  - WebGPU : 17 gestes superposés (pêche et prune sur une joue, carmin et nude
    sur les lèvres) ; en alpha la prune recouvre la pêche, en Kubelka-Munk on
    obtient un rose prune intermédiaire ;
  - WebGL2 + peinture CPU : même comportement, aucune erreur console ;
  - préférences de test retirées ensuite. Aucune écriture IndexedDB, aucun
    Enregistrer.
- Correctif annexe : « Effacer tous les gestes » est aussi actif quand seuls des
  rétablissements restent en attente. Sinon une étude entièrement annulée ne
  pouvait plus changer de trousse.

## Limites

- **Non calibré.** Kubelka-Munk en RGB à partir de la teinte de masse, sans
  mesure de K et S réels. Le cahier des charges (§7.2, ADR-005/010) demande de ne
  pas présenter cette adaptation comme une vérité physique. La calibration par
  nuancier ColorChecker et ΔE2000 reste à faire (vague 3).
- **Mélange intime.** Les produits d’un texel sont traités comme un seul film,
  ce qui convient aux poudres et crèmes estompées ensemble. Des films secs
  réellement superposés demanderaient une composition en couches, dépendante
  de l’ordre du geste.
- **Pas encore de recettes de pigments.** Chaque produit reste une teinte, pas
  un mélange de dioxyde de titane, d’oxydes de fer ou de laques, et le transport
  ne déplace pas encore un vecteur de pigments. Ce sont les étapes suivantes de
  `pigment-km-v1` et demanderont un nouveau format de champs versionné.
- Pas de nacre, de paillettes ni de gloss teinté.
