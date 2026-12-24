# OP-13 — des éclats cohérents (24 décembre 2026)

Paillettes comparées entre la peinture sur GPU (compute) et le repli CPU, sur « Éclats de verre » et « Larmes pailletées » (`euphoria-glitter-tears`), Neutre, Asha et Zuri. Mêmes gestes, mêmes angles, Ring light, niveau Élevé, 1 440 × 900, sans cheveux ni animation. Aucune image enregistrée ni regardée : seulement des nombres.

## Quatre défauts trouvés et corrigés

| Défaut | Cause | Effet mesuré |
|---|---|---|
| Halo visible à travers la tête | `makeup-fx-halo.ts` lisait la profondeur de la scène aux UV du visage au lieu du pixel de l'écran, depuis le 10 décembre | De dos, 2 512 px de halo sur Asha et 764 sur Zuri. À l'inverse, à 240°, un halo légitime était éteint (212 px au lieu de 3 984). Après : 0 source cachée sur 11 angles |
| Trop de paillettes sous l'œil sur le repli CPU | densité enregistrée sur 8 bits : 0,026 devenait 7 / 255 | Écart de luminance +8,3 / +6,4 / +11,2 % (Neutre / Asha / Zuri), ramené à +2,9 / +3,1 / +4,1 % |
| Choisir un éclairage ne changeait rien pendant une ambiance de soirée | l'ambiance remplace le préréglage et `RenderDials` ne le savait pas | Le choix retire maintenant l'ambiance |
| Aperçus du guide d'éclairage faux | l'ambiance restait posée ; paillettes et pigments UV gardaient la lumière de la scène, car leur mise à jour est dans la boucle d'image | Aperçus maintenant identiques au pixel avec ou sans ambiance, Club UV compris |

La densité tient désormais sur 16 bits : octet haut dans `glow.a`, reste dans `tint.a`, jusque-là inutilisé. Aucune texture ajoutée. La copie Rust suit ; elle ignorait aussi le correctif de taille du 10 décembre. Aucune constante de modèle, aucun look ni aucun format ne changent.

## Mesures

`scripts/op13-glints-drive.mjs` : cinq vues à un degré d'écart par zone. Pixels éclaircis de plus de 24 / 255, taches, luminance ajoutée, variation d'un degré au suivant. Halo coupé pour compter les paillettes elles-mêmes. Une mesure n'est retenue que si elle se répète à l'identique.

Zones d'au moins 100 px (compute → CPU) :

| Visage | Look | Zone | Pixels | Écart px | Écart luminance | Cible proposée ≤ 10 % |
|---|---|---|---|---|---|---|
| Neutre | Éclats de verre | paupière | 855 → 903 | +5,6 % | **+10,9 %** | **hors cible** |
| Neutre | Éclats de verre | sous l'œil | 595 → 594 | −0,2 % | +0,2 % | tenue |
| Neutre | Larmes pailletées | paupière | 361 → 355 | −1,7 % | −3,5 % | tenue |
| Neutre | Larmes pailletées | sous l'œil | 254 → 258 | +1,6 % | +2,9 % | tenue |
| Asha | Éclats de verre | paupière | 1 348 → 1 314 | −2,5 % | −3,2 % | tenue |
| Asha | Éclats de verre | sous l'œil | 442 → 442 | 0 % | +0,3 % | tenue |
| Asha | Éclats de verre | pommette, +30° | 319 → 309 | −3,1 % | −0,1 % | tenue |
| Asha | Larmes pailletées | paupière | 639 → 619 | −3,1 % | −3,5 % | tenue |
| Asha | Larmes pailletées | sous l'œil | 252 → 258 | +2,4 % | +3,1 % | tenue |
| Zuri | Éclats de verre | paupière | 999 → 1 049 | +5,0 % | +8,2 % | tenue |
| Zuri | Éclats de verre | sous l'œil | 655 → 653 | −0,3 % | +0,1 % | tenue |
| Zuri | Éclats de verre | pommette, +30° | 528 → 502 | −4,9 % | −0,2 % | tenue |
| Zuri | Larmes pailletées | paupière | 466 → 465 | −0,2 % | −0,9 % | tenue |
| Zuri | Larmes pailletées | sous l'œil | 250 → 255 | +2,0 % | +4,1 % | tenue |

**13 zones sur 14 dans la cible.** Petits motifs (16 mesures sous 100 px) : écart de 3 px et de 0,016 de luminance au plus. Stabilité par degré : 0,5 à 5 % sur les zones jugées, 10 % sur la pommette d'Asha, valeurs proches sur les deux moteurs.

### La zone hors cible

La paupière est peinte à 2 048². Le repli CPU compose à 1 024² et lit une cellule sur quatre, d'où un grain : quelques paillettes présentes d'un côté et absentes de l'autre. Ce n'est pas un biais, car le signe change selon le visage. Essai hors navigateur, écart type contre la lecture du GPU :

| Lecture | Écart type sur les paupières | Coût d'une composition |
|---|---|---|
| actuelle (1 cellule sur 4) | 5 à 15 % | 0,55 s |
| moyenne des 4 cellules | 7 à 13 %, meilleure sur quatre zones, pire sur deux | non mesuré à part |
| composition à 2 048² | 3 à 6 % | 2,3 à 2,5 s, soit 4 à 4,6 fois plus, et quatre fois plus de mémoire |

La résolution reste donc à 1 024² : le repli CPU sert aux machines les plus faibles. Temps relevés sur un Mac chargé, seul leur rapport compte.

## Contrôles

| Contrôle | État | Résultat |
|---|---|---|
| Aucun halo sans éclat visible, 11 angles, 3 visages, 2 looks, 2 moteurs | validé | 0 source cachée |
| Contrôle négatif du halo (`HALO_DEPTH=uv`) | validé | l'ancien défaut est retrouvé |
| Rien ne change derrière la tête | validé, une réserve | 0 px, sauf sur Zuri en CPU : 1 px à 1 / 255 sur le bord visible du cou, sans source de halo |
| Ambiance posée puis retirée | validé | image identique sur les 12 cas |
| Ambiance et réglages d'éclairage (`scripts/op13-mood-drive.mjs`) | validé | 4 aperçus identiques, choix d'un éclairage pris en compte, contrôle négatif détecté |
| Témoin sans FX | validé | 0 / 255 contre `bd10162`, de face et sur les yeux, sur les deux moteurs |
| Pilote FX historique (`lot30-fx-drive.mjs`) | validé | réussi sur les deux moteurs |
| Tests rapides | validé | 1 948 réussis, 0 échec, 1 ignoré. Délai porté à 60 s en ligne de commande : un premier passage au délai habituel, interrompu, comptait 44 échecs sous une charge de 45 à 120, tous absents ensuite |
| Copie Rust de la composition (`crates/makeup-core`) | validé | 15 tests ; écart d'au plus 1 / 255 avec TypeScript, finis FX compris |
| Budget du module WASM de cette copie | **en échec, antérieur** | 250 767 o gzip pour 250 000 ; déjà 250 728 à `bd10162`. Plafond inchangé |
| Types, format, lint | validé | 0 erreur |
| Budget | validé | 42 pipelines sur 42, JS initial 666 670 o, total 1 760 806 o |
| Rendu à l'œil | **non exécuté** | images du visage exclues à la demande de l'utilisateur |
| Téléphone | **non exécuté** | — |

Le Mac portait une charge de 50 à 120 due à d'autres projets. Les mesures de pixels n'en dépendent pas ; aucune durée d'image n'est donc annoncée.

## Limites

- `node scripts/verify-makeup-core-parity.mjs` s'arrête sur le budget du module WASM avant de comparer. La comparaison ci-dessus a donc été lancée sur le module déjà construit. Ce module n'est pas chargé par le studio. Ses fichiers temporaires vont maintenant dans `output/`, car `target` est devenu un lien vers un cache partagé où Node ne trouvait plus ses dépendances.
- Le contrôle des réglages passe par « Éclairage » en plein écran sur bureau, pas sur mobile.
- La version en ligne (`1798150084-ecc2`) est antérieure à ces corrections.

## Retour arrière

Annuler le commit suffit. Séparément : `makeup-fx-halo.ts` (occlusion), `atlas.ts`, `makeup-fx-overlay.ts` et `crates/makeup-core` ensemble (densité), `RenderDials.tsx`, `StudioInspector.tsx` et `captureLightingPreviews` dans `studio.ts` (ambiance).
