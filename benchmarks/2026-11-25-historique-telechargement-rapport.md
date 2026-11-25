# Annuler, rétablir et premier téléchargement — 25 novembre 2026

Chrome sans écran, WebGPU, visage Neutre, 1440 × 900 @1,5, charge du Mac 3 à 10. Bundles figés.

## Annuler et rétablir

Avant : aucune étude de plus de 64 Mio n'avait de point de reprise. Chaque annulation du soft glam rejouait 155 gestes, puis affichait « Préparation du rendu ».

- `sparse-checkpoint.ts` : blocs de 2 048 cellules, bloc nul absent, bloc inchangé partagé. Égalité et zéro jugés sur les bits. Budget inchangé (64 Mio), chaque bloc compté une fois ; soft glam : 26 entrées en 57,6 Mio, contre 73 Mio pour une seule.
- `GPUPaintAtlas.changes` : seules les lignes écrites depuis la capture précédente sont relues et validées ; un pas de séchage ou d'étalement marque tout. Si une lecture dépasse 16 Mio, seules les deux dernières frontières sont capturées. Une lecture ratée arrête les captures du rejeu.
- Annuler et rétablir reprennent les nœuds du moteur précédent (`takeOver`) : ni reconstruction du matériau ni voile. Cellules et contacts repris à disposition et masque identiques.
- `validateCheckpoint` en boucles indexées, mêmes bornes.

| Retour de la main après un Annuler | Avant | Après |
| --- | ---: | ---: |
| Soft glam, 10 annulations | 2,2–2,7 s | 0,23–0,31 s |
| Old Hollywood | 2,6–3,1 s | 0,23–0,33 s |
| Clean girl | 0,66–1,0 s | 0,14–0,26 s |
| Smoky, Douyin, Latte | non mesuré | 0,12–0,32 s |

Voile supprimé. L'image la plus longue reste de 50 à 170 ms pendant l'opération (67 à 250 ms avant). Ouverture du soft glam inchangée (6,0 / 6,1 → 5,8 / 6,3 s) avec 26 captures.

Preuves : `scripts/perf-history-drive.mjs`, 14 pas sur six styles, empreintes égales au rejeu complet de la même version (0 écart) ; `history-proof` réussi avec étalement, estompages et nettoyages ; pixels après reprise des nœuds = matériau reconstruit (0 sur 2,7 M, vue yeux, sans cheveux ni sourcils).

## Premier téléchargement

`lossless-assets-v1` : jumeaux optionnels, `scripts/prepare-lossless-assets.mjs` (WebP sans perte `-exact`, gzip). Originaux intacts. Chaque jumeau est redécodé et comparé octet à octet ; à la lecture, la source désignée et les octets du jumeau sont vérifiés (SHA-256), sinon l'original est lu. Un index par dossier ; fichiers locaux, jamais versionnés.

| Soft glam | Avant | Après |
| --- | ---: | ---: |
| Octets transférés (serveur local sans compression) | 49,7 Mio | 33,0 Mio |
| Ouverture à 50 Mbit/s simulés | 14,7 / 14,9 s | 11,8 / 12,2 s |
| Ouverture à 20 Mbit/s simulés | 27,5 / 27,6 s | 20,5 / 21,3 s |
| Ouverture locale | 6,1 / 6,2 s | 6,0 / 6,2 s |

Mesures faites avec les tangentes en WebP, retirées ensuite : 33,3 Mio au final, ouverture locale 5,7 s (un passage).

Preuve : `scripts/lossless-texels-drive.mjs`, 96 textures, neuf visages : texels WebGPU identiques (0 écart). Le canevas 2D arrondit autrement l'alpha partiel d'un WebP : les tangentes, relues ainsi pour les cheveux, restent en PNG. SRMF et cils ne sont pas relus par canevas (hors mode cartes, qui ne lit que l'alpha).

## Limites

- Un visage et une machine ; téléphone, WebGL2 et référence CPU non mesurés. Le CPU garde une capture entière, stockée creuse.
- Étude de plus de 16 Mio avec séchage ou étalement : seules les deux dernières frontières sont capturées pendant un rejeu.
- Site public non touché : il garde son propre chargeur WebP et n'a pas ces jumeaux.
- Le code (5,1 Mio, 1,3 gzip) contient environ 3 Mio de géométries de bijoux : à charger à la demande.
