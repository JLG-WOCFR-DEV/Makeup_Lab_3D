# Lot 6 · Réglages Simple / Avancé (`render-detail-v1`)

## Ce qui change

Au-dessus des réglages DialKit de chaque étape, une bascule **Simple / Avancé** (deux boutons de 44 px, `aria-pressed`) choisit ce qui s’affiche. Simple est le défaut sur un profil vierge ; le choix est mémorisé dans `makeup-lab.render-detail.v1` (`render-detail.ts`, via `preference-store.ts`, inscrit dans `storage-keys.ts`), hors look et hors projet. La bascule n’apparaît que si l’étape a des réglages experts ; en Simple, une ligne indique combien sont masqués.

Le masquage reprend le mécanisme des groupes de `RenderDials` : un réglage masqué est retiré de `current` (aucune synchronisation) et de la configuration DialKit (`simpleDialConfig()`), donc le studio garde sa valeur. Basculer ne change aucune option et aucune préférence. Sans la prop `detail`, `RenderDials` et `StudioInspector` montrent tout comme avant, pour les bancs historiques. Aucun `persist` DialKit, aucune feuille DialKit supplémentaire ; l’ordre de `.render-settings` est inchangé (la bascule se place en tête de `RenderDials`).

## Répartition

| Étape | Simple | Avancé seulement |
| --- | --- | --- |
| Visage | Yeux · Couleur ; Taches de rousseur (tous) ; Vitiligo · Activer, Étendue, Contraste, Disposition, Rétablir ; Visage vivant · Animer le visage, Fermer les yeux aux étapes | Peau · Détails de peau, Peau vivante, Diffusion selon la courbure ; Yeux · Cornée et larmes, Ménisque lacrymal ; Vitiligo · Douceur des bords, Symétrie ; Visage vivant · Intensité, Moue après les lèvres, Faire la moue |
| Cheveux | Galerie des coupes ; Animer les mèches ; Teinte ; Mélanine, Rousseur, Coloration, Intensité de coloration ; Densité ; Rétablir | Qualité (choix du modèle de rendu : 15 versions de fibres et les cartes historiques) ; Répartition des fibres (Lisière · précédent) ; Quantité de fibres ; Douceur des reflets ; Variation de couleur ; Variation des reflets |
| Cils | Style, Couleur, Nuance, Intensité de la couleur, Longueur, Courbure, Rétablir (haut et bas) | Épaisseur, Densité (haut et bas) |
| Sourcils, Bijoux, étapes de maquillage (Zones) | tout | — |
| Rendu | Graphismes ; Zones ; Éclairage · Ambiance, Guide illustré, Température, Exposition, Rétablir ; Pigments · Paillettes et nacres | Éclairage · Rendu des couleurs, Ombres de contact ; Pigments · Composition (Kubelka-Munk ou superposition historique) ; Afficher (Régions, UV, Maillage) ; Atlas du maquillage ; Mesures de performance (mobile) |

Le canevas de l’atlas reste monté : il est seulement masqué par `hidden`, comme hors de l’étape Rendu. Le bouton Diagnostics du bandeau d’état reste visible dans les deux modes. Les options des listes (dont la Texture Epic des iris) ne sont pas filtrées : seules des commandes entières sont masquées, jamais une valeur possible.

## Vérifications

- `tests/render-detail.test.ts` : défaut Simple, mémorisation, stockage bloqué, classement des chemins, élagage de la configuration et retrait des groupes vidés, décompte.
- `scripts/lot6-render-detail-drive.mjs` (Chrome sans écran, contextes jetables, bureau et mobile) : sur Cheveux, Visage, Cils et Rendu, Simple par défaut, réglage expert absent en Simple et présent en Avancé, vues techniques et atlas masqués en Simple, quinze options du studio identiques après chaque bascule ; une Composition « Superposition · historique » choisie en Avancé reste appliquée en Simple puis après rechargement. Résultats et captures dans `output/lot6/render-detail/`.
- `scripts/desktop-overlay-proof.mjs` attendait `#view-mode` à l’étape Rendu sur un profil vierge : il attend désormais la bascule des réglages.
