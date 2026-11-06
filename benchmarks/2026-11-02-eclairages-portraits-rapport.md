# Portraits de référence des éclairages — 2 novembre 2026

Complète le [guide illustré](2026-11-02-eclairages-illustres-rapport.md).

**Évolution :** l’interface utilise maintenant le visage et le maquillage
ouverts. Voir le [rapport des aperçus du look courant](2026-11-02-eclairages-look-courant-rapport.md).
Ce rapport décrit la première version à portraits de référence.

## Résultat

Chaque ambiance affiche désormais un portrait à côté du schéma de sources.
La liste des quinze ambiances montre aussi ces portraits en miniature. Le
visage et le cadrage sont identiques : les différences viennent du préréglage
lumineux, y compris sa température et son exposition de base.

Ce sont des captures du vrai moteur du Studio, pas des images générées :
MakeupNeutral, sans maquillage ni coiffure, sourcils naturels bruns, yeux bleus,
peau détaillée et vivante, cornée active, tone mapping Neutral et ombres de
contact. Le texte précise qu’il s’agit d’un visage de référence aux réglages
d’origine ; le portrait ne représente pas le look, le personnage ou les
ajustements ouverts par l’utilisateur.

## Production et stockage

- `scripts/lighting-portraits.ts` et `.html` : création d’un Studio jetable,
  cadrage fixe, parcours des quinze `LIGHTING_PRESETS`, plusieurs rendus après
  chaque changement, encodage WebP dans le navigateur, manifeste et contrôle
  du look inchangé. Aucun accès à IndexedDB ou aux préférences utilisateur.
- `scripts/build-lighting-portraits.mjs` : compilation isolée sans HMR.
- `scripts/capture-sink.mjs` accepte désormais également `.webp`, avec les
  mêmes restrictions de nom et l’écoute sur 127.0.0.1.
- **15 images de 512 × 640**, **374 846 octets** au total, qualité WebP 0,92.
  Quinze hashes de pixels distincts ; signature, dimensions, tailles et
  correspondance complète des identifiants vérifiées.
- Destination locale :
  `apps/web-studio/public/assets/avatars/makeup-neutral/lighting-guide-v1/`.
  Le manifeste conserve les options, la caméra, les réglages des ambiances,
  les hashes des pixels avant compression et les SHA-256 des fichiers.
- Ces dérivés MetaHuman restent **ignorés par git**, comme les autres assets
  Epic. Ne pas les ajouter au dépôt. Les sources et le générateur sont séparés.

Pour régénérer : compiler `scripts/build-lighting-portraits.mjs` via un job
Portly, servir `output/lighting-portraits-harness` et démarrer le récepteur avec
`SINK_DIR=lighting-portraits-v1`, également via Portly. Ouvrir la page locale
avec `?sink=<port>`. Attendre `manifest.json` avec `passed: true`, quinze
entrées et `unchangedLook: true`, puis installer les captures dans une nouvelle
version du répertoire d’assets et actualiser `lightingPortraitURL()`. Le
paramètre `first` ne génère qu’un contrôle de cadrage et ne constitue pas un lot
complet. Arrêter les deux jobs temporaires après usage.

## Interface et vérifications

- `LightingGuide.tsx`, `lighting-guide.ts`, `lighting-guide.css` : deux vues
  alignées, vignettes chargées à la demande, texte alternatif et remplacement
  lisible si un portrait est indisponible. Le choix de rendu n’est appliqué
  que par le bouton de validation existant.
- `scripts/lighting-guide-proof.tsx` et `build-lighting-guide-proof.mjs`
  permettent de vérifier le composant de production sans initialiser le
  catalogue, la physique ou le stockage.
- Chrome : **15/15 portraits chargés**, chacun de 512 × 640, URL et titre
  correspondant à la scène choisie. Aucun remplacement « Aperçu indisponible ».
- **375 × 812** : portrait et schéma côte à côte, même hauteur de départ,
  largeur du dialogue = largeur de défilement (326 px), toutes les cibles du
  guide ≥ 44 px. Inspection desktop à **1 440 × 900**.
- Build Vite réussi (`tmp_dfdcd6a3`), tests d’éclairage **5/5**
  (`tmp_1ab275fd`). React Doctor 0.9.14 local sans score : zéro erreur,
  huit avertissements existants, aucun diagnostic du nouveau portrait/guide.
- Le contrôle TypeScript global a rencontré des changements concurrents :
  au dernier lancement (`tmp_48f4481f`), deux erreurs dans le nouveau
  `tests/hair-fibres.test.ts`, sans rapport avec ce lot.
- Le contrôle du studio complet a rencontré successivement des bornes de
  catalogue puis d’étapes dans les changements concurrents (dernier build :
  `/steps/2/options must NOT have more than 8 items`). Le guide et les images
  ont donc été contrôlés sur le harness isolé ; aucune de ces validations du
  domaine n’a été contournée ou modifiée ici.

Preuves locales non versionnées : `output/lighting-portraits-v1/`,
`output/lighting-portraits-ui-checks.json`,
`output/lighting-portraits-react-doctor.json` et
`output/lighting-guide-portraits-desktop.jpg`.

## Vérification ultérieure dans le studio complet

Le blocage de validation est résolu : la borne de seize options accepte les
douze fonds de teint. Le studio WebGPU démarre, les quinze portraits sont
chargés et le choix d’une ambiance s’applique correctement. Tests ciblés
**15/15** et build complet réussi. Voir le
[rapport de validation des étapes](2026-11-02-etapes-validation-rapport.md).
