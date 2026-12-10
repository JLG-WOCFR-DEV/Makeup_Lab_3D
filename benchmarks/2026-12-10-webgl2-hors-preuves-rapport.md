# WebGL2 hors des preuves obligatoires — 10 décembre 2026

Demande de l'utilisateur : « je m'en fous de WebGL2, on peut virer ? on gagnerait en temps de développement », puis
accord pour l'étape 1 : retirer WebGL2 des bancs et des preuves obligatoires, sans toucher au code du studio.

## Décision

- Les preuves obligatoires portent sur **deux moteurs** : WebGPU compute et le repli CPU de la peinture sur WebGPU
  (`?paint=cpu`). Le repli CPU reste la référence des contrôles « GPU = CPU » ; il n'est pas concerné.
- WebGL2 (`?backend=webgl`) reste dans le studio, inchangé : les navigateurs sans WebGPU continuent de l'utiliser.
  Il n'est plus qualifié à chaque lot ; un écart propre à WebGL2 n'est plus bloquant.
- Supprimer le code WebGL2 est une seconde étape, à décider plus tard par l'utilisateur.

## Ce qui change

`scripts/proof-engines.mjs` (`selectEngines`, `withWebGL`) choisit les moteurs des pilotes : par défaut tous sauf
WebGL2 ; `WITH_WEBGL=1`, ou un profil WebGL2 nommé explicitement (`PROOF_PROFILE=webgl`, `ENGINES=…,webgl`), le remet.

Pilotes dont le parcours par défaut n'inclut plus WebGL2 :

- `lot30-fx-drive.mjs`, `lot3-drive.mjs`, `lot6-integration-drive.mjs`, `lot6-shade-swap-drive.mjs`,
  `lot6-history-drive.mjs` (`PROOF_PROFILE`) ;
- `zone-outlines-drive.mjs` (`ENGINES`), `paint-uv-repair-drive.mjs` (arguments) ;
- `eyelash-color-drive.mjs`, `lot24-render-demand.mjs`, `lot25-shades.mjs` ;
- `lot40c-glass-drive.mjs` : `PART=all` saute le contrôle du repli WebGL2, `PART=webgl` le garde ;
- `lot5-options-backends.sh` et `option-effect-delta.mjs` : WebGL2 seulement avec `WITH_WEBGL=1`, et l'écart
  `webgl-gpu` seulement si ses captures existent.

Les pilotes à un seul moteur passé en argument (`collections-drive.mjs`, `layer-allocation-drive.mjs`,
`continuous-studio-drive.mjs`, etc.) acceptent toujours `webgl` ; rien n'oblige plus à les lancer avec.

## Ce qui reste vrai

- Le plafond de 16 textures du fragment de la peau tient toujours : WebGPU l'impose aussi par défaut
  (`maxSampledTexturesPerShaderStage`), et le repli CPU sur WebGPU l'atteint.
- Les rapports antérieurs qui citent « trois moteurs » décrivent ce qui a été qualifié à leur date.

## Vérification

`lot30-fx-drive.mjs` sans variable : moteurs `gpu` et `cpu` seulement, `passed: true`.
`selectEngines` : défaut `gpu, cpu` ; `PROOF_PROFILE=webgl` → `webgl` ; `WITH_WEBGL=1` → les trois.
