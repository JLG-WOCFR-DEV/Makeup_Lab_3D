# Publication du lot 40 sur GPT Sites · v74

La v74 est publique depuis le 5 décembre 2026 à 20 h 54 (Paris). Le studio s’ouvre en plein écran avec la capsule de l’outil en bas. [Ouvrir Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site)

| Publication | Référence |
| --- | --- |
| Source applicative | `c6d281b997c5f45ce2e44dec063d9e876eb2721b` |
| Source Sites | `ec41970145131e30d0f99f31db8b9a56051f1078` |
| Déploiement Sites | `appgdep_6b146be1aa908191b6f2bf08d36620ed` · succeeded |
| Entrée JavaScript | `/assets/index-CIZzBi6s.js` |
| Archive locale, SHA-256 | `b9563addd7e6c716eaa9d1bd628cbbf235d8dba92bfaa39b56dfae3fcde47310` |

## Compatibilité avec la v73

TypeScript et Vite passent via Portly. Le checkout Sites conserve son chargeur de coiffures WebP et le Worker décompresse les bundles historiques à la lecture. La comparaison intégrale des deux archives couvre les 1 616 routes de la v73 hors `index.html`. Les entrées secondaires `timelapse.html` et `mobile-lot4.html` conservent leurs octets et leurs dépendances v73.

En production, les 1 616 routes répondent HTTP 200. Pour les fichiers embarqués, 1 165 téléchargements correspondent au SHA-256 attendu, dont les huit ressources d’essayage photo. Les deux HTML secondaires répondent également, Sites enrichissant les pages lors du service. Les 355 routes R2 historiques et les 94 jumeaux répondent à HEAD. Les 368 tailles annoncées correspondent. Le GLB d’Ada et sa texture WebP de cils ont aussi été téléchargés et vérifiés par SHA-256. [Mesures de compatibilité](../output/gpt-sites/2026-12-05-lot40/compat-production.json)

## Recette publique

Sur Chrome headless, en profil vierge, le canevas WebGPU occupe les 1 440 × 900 pixels CSS du bureau. La capsule de 365 × 56 px est centrée à 16 px du bas. L’étape Styles du rail ouvre le tiroir, son lien ouvre Soft glam et le compteur atteint les 177 gestes du fichier livré. La commande de mise en page permet de revenir à l’Atelier classique.

Le navigateur lit le manifeste servi en `application/manifest+json`, avec `display: standalone`. Le viewport contient `viewport-fit=cover`. L’icône SVG du manifeste reprend le favicon historique de même empreinte sur R2. Chrome décode cette image et lit le manifeste sous la CSP publique.

En émulation tactile, le canevas couvre 390 × 844 px en portrait et 844 × 390 px en paysage. La capsule de 261 × 56 px reste centrée à 10 px du bas dans les deux orientations. Les anciennes barres mobiles sont absentes. Le sélecteur d’étape en portrait et le rail en paysage ouvrent le panneau Teint. En portrait, la poignée parcourt les trois crans moitié, plein et aperçu. [Mesures mobiles](../output/gpt-sites/2026-12-05-lot40/mobile.json)

## Limites de la vérification

Un premier chargement juste après le déploiement a reçu un HTTP 404 sur le chunk `workflow-steps-lTd62qJq.js`. Son URL a ensuite répondu HTTP 200. La recette mobile en profil neuf se termine sans échec réseau, erreur de page ni erreur de validation GPU observés. Les contrôles PWA portent sur les ressources et leur lecture dans Chrome. L’installation sur l’écran d’accueil d’un téléphone physique et le fonctionnement hors ligne restent hors recette.
