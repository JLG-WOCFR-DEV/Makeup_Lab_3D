# Zoom synchronisé des deux éclairages — 3 novembre 2026

## Utilisation

La comparaison en grand dispose d’un zoom commun de **100 à 400 %**.
Le curseur, les boutons − / +, la molette et le pincement sur un portrait
agissent sur les deux images. Glisser dans l’un des portraits déplace le
même détail dans les deux. La molette et le pincement gardent leur point
d’ancrage ; le déplacement est borné aux bords de l’image.

**Yeux** cadre les yeux à 250 %, **Lèvres** la bouche à 350 % et
**Vue entière** revient à 100 %. Les repères proviennent du visage courant,
déformé et projeté avec la caméra de la capture. Ils reprennent les points
canoniques de `Studio.view`, puis tiennent compte du recadrage 4:5.
Un repère hors du portrait désactive le raccourci correspondant.

Chaque portrait est accessible au clavier : + / − pour le zoom, flèches
pour le déplacement (Maj accélère) et Début pour revenir à la vue entière.
Les raccourcis modifiés par Ctrl, Cmd ou Alt et la composition de texte
restent disponibles. Le curseur conserve son comportement clavier natif.

## Réalisation

`LightingZoom.tsx` partage un seul centre exprimé dans l’espace de l’image
et une seule échelle. `lighting-zoom.ts` gère le cadrage, les limites et
les gestes à un ou deux pointeurs. Les deux portraits gardent exactement
la même transformation, y compris lorsque leur conteneur change de taille.
La fin du geste, son annulation, la perte de capture et la perte de focus
de la fenêtre libèrent les pointeurs.

Il s’agit d’un agrandissement des captures **768 × 960** déjà produites
par la comparaison. Il ne crée pas de détails supplémentaires et ne
relance aucun rendu pendant les gestes. Le zoom n’agit ni sur la caméra
du studio, ni sur le look, ni sur les réglages de rendu. Il est local au
dialogue et n’ajoute aucune préférence persistante.

## Vérifications

- Build TypeScript + Vite réussi et **12 tests ciblés réussis**
  (`lighting`, `lighting-previews`, `lighting-zoom`) : Portly `tmp_3b340cac`.
- Typecheck incluant la preuve d’interactions : `tmp_e521d6ce`.
- React Doctor 0.9.14 local, sans score distant : zéro erreur, aucun
  diagnostic sur les composants d’éclairage ; onze avertissements dans
  le reste du projet.
- Preuve navigateur isolée `lighting-zoom-checks.ts` passée sur ordinateur
  et dans une fenêtre de 390 × 844 : molette locale, clavier, glisser,
  pincement, relâchement, annulation, perte de capture et de focus.
  Transformations identiques et aucune nouvelle capture pendant le zoom.
- Curseur natif contrôlé au clavier jusqu’à 400 %. Contrôle mobile sans
  débordement horizontal ; boutons et curseur avec cibles de 44 px.
  Correction de spécificité CSS reconstruite par `tmp_b57485e9`.
- Preuve réelle `lighting-live-proof` passée sur WebGPU compute : quinze
  aperçus puis deux portraits en 768 × 960 ; champs identiques bit pour
  bit, options/caméra/résolution restaurées, annulation vérifiée. Les
  repères projetés donnent yeux (0,498 ; 0,481) et lèvres (0,502 ; 0,697)
  dans le portrait de contrôle de face.

Preuves locales ignorées : `output/lighting-zoom-interactions.json`,
`output/lighting-zoom-mobile.json`, `output/lighting-zoom-live-webgpu.json`
et `output/lighting-zoom-react-doctor.json`.

L’étude courante n’a été ni peinte ni enregistrée pour ces vérifications.
