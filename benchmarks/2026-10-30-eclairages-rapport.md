# Sept nouvelles ambiances d’éclairage — 30 octobre 2026

Extension de `studio-light-v1` (lire d’abord `2026-10-24-lighting-rapport.md`).
Les huit ambiances historiques sont inchangées, dans le même ordre ; les
nouvelles s’ajoutent à la suite dans « Le rendu → Éclairage → Ambiance ».

## Ambiances ajoutées

| Identifiant | Libellé | Intention maquillage | K | IL |
|---|---|---|---|---|
| `butterfly` | Beauty dish, papillon | Source haute et frontale : ombre sous le nez, pommettes sculptées | 5 600 | 0 |
| `clamshell` | Clamshell beauté | Beauty dish + réflecteur sous le menton : peau lissée, cernes adoucis | 5 600 | 0 |
| `rembrandt` | Rembrandt | Clé à 45° sans débouchage : triangle sous l’œil opposé | 5 200 | +0,1 |
| `overcast` | Ciel couvert | Extérieur très diffus, légèrement froid | 6 800 | +0,15 |
| `sun` | Plein soleil | Soleil haut et dur : ombres nettes, brillances, démarcations | 5 800 | −0,2 |
| `golden` | Heure dorée | Soleil bas et chaud de côté, ciel bleu en débouchage | 3 300 | +0,2 |
| `stage` | Scène, gélatines | Magenta de face, cyan en contre-jour : maquillage de soirée | 6 500 | +0,15 |

Ce sont toujours des réglages de rendu : MakeupLook, champs, journal et format
`.makeup` sont inchangés. La préférence `makeup-lab.lighting.v1` accepte les
nouveaux identifiants via `isLightingPreset` ; une préférence existante reste
valide.

## Changements de code

- `apps/web-studio/src/lighting.ts` : sept entrées de `LIGHTING_PRESETS`,
  deux formes de source et une teinte facultative de la clé
  (`key.tint`, relative comme celle des panneaux).
- `apps/web-studio/src/studio-lighting.ts` :
  - `dish` : anneau (`RingGeometry`, centre occulté à 20 % du diamètre), reflet
    caractéristique d’un beauty dish dans les yeux et le gloss ;
  - `disc` : disque plein (`CircleGeometry`) pour le soleil, petit et intense
    pour un reflet net ;
  - la clé prend `key.tint ?? [1, 1, 1]` : seule `stage` l’utilise, pour que
    l’ombre portée et la lumière directe aient la couleur de la gélatine.
    Les huit ambiances historiques n’ont pas de teinte et restent blanches.
- En extérieur, la « pièce » devient ciel et sol (murs et sol teintés, grand
  panneau zénithal) ; la clé est alignée sur le disque solaire pour que reflet
  et ombre coïncident.

## Vérifications

- `tests/lighting.test.ts` (4 tests) : ordre et absence de teinte de clé des
  huit ambiances historiques, géométries `RingGeometry` / `CircleGeometry`
  présentes, clé alignée sur la source principale pour `sun`, `golden`,
  `butterfly`, `rembrandt`.
- `npm run build` réussi ; suite complète `--maxWorkers=1` via Portly
  `tmp_9fdee8fc` : 266 tests passent, 6 échouent dans `tests/anatomy.test.ts`
  et `tests/zz-probe-lips.test.ts`, fichiers non suivis d’une autre session,
  sans lien avec l’éclairage.
- Studio réel `?avatar=metahuman`, Apple Metal, WebGPU puis `?backend=webgl`
  (WebGL2) : planche des huit vues de face (Studio doux + 7 nouvelles), rendus
  équivalents entre backends, aucune erreur console. Après un premier réglage,
  papillon et Rembrandt ressemblaient trop au Studio doux et la gélatine
  saturait la peau : pièce assombrie, clé renforcée, teinte magenta adoucie.
- Le menu Ambiance liste les quinze entrées (DialKit, défilement).
- Aucune écriture IndexedDB ; l’étude courante n’a pas été touchée. Les options
  ont été restaurées sur Studio doux après chaque planche.

## Piège de harness : compilation asynchrone et panneau masqué

Three.js 0.186 compile les nouveaux programmes (WebGL2 :
`KHR_parallel_shader_compile` ; WebGPU : `createRenderPipelineAsync`) et sonde
leur fin par `requestAnimationFrame`. Panneau du navigateur intégré masqué,
`requestAnimationFrame` est suspendu : après un changement d’ambiance jamais
vue, `studio.screenshot()` rend indéfiniment l’ancien matériau, seul le fond
(uniforme) change. Pour une preuve en panneau masqué, remplacer dans la page
`window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16)`
juste après le chargement, puis rendre plusieurs fois avant de capturer.
Sans incidence en usage normal (panneau visible).

## Limites

- Approximation procédurale, sans HDRI photographique ni calibration.
- Le soleil reste une lumière directionnelle à ombre PCF ; la pénombre ne
  dépend pas de la taille du disque.
- Les gélatines teintent l’environnement et la clé ; la température globale
  s’applique ensuite à toute l’image, comme pour les autres ambiances.
- Pas de profilage de performance : le coût par ambiance est celui d’une
  génération PMREM supplémentaire, mise en cache à la première sélection.
