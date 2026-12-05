# GPT Sites · Suite du lot 40 · v75

Le 5 décembre 2026 à 22 h 44 (Paris), Sites a publié la v75 sur le site public existant. [Ouvrir Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site)

| Référence | Valeur |
| --- | --- |
| Source applicative | `516a38de148dbb7d169a8690e4baa41f47f9b9e2` |
| Source Sites | `ed6f347b7350dd43e093c9ad83abbd86fb0b9f90` |
| Déploiement réussi | `appgdep_6b1485a2e3dc819190f3d408e5de2502` |
| Entrée JavaScript | `/assets/index-WySenlSs.js` |
| SHA-256 du tar.gz local | `d5bf57813e2d0e4d8630159f5958d2f3f8b6e55c2f5f1c99884f20d1635ae7f8` |

## Compatibilité

Le build TypeScript et Vite a réussi via Portly. Le checkout Sites conserve le chargeur WebP de coiffures et la décompression gzip des bundles par le Worker. La page d’entrée référence désormais `/manifest-lot40e.webmanifest` pour que les onglets v74 puissent toujours lire leur manifeste d’origine.

La comparaison intégrale des archives retrouve les 1 683 routes v74 hors page d’entrée, y compris les deux HTML secondaires `timelapse.html` et `mobile-lot4.html` et leurs dépendances. Les 1 683 routes répondent HTTP 200 en production. Les SHA-256 des 1 232 fichiers embarqués hors HTML correspondent. Les 355 objets R2 et leurs 94 jumeaux répondent à HEAD, avec 368 longueurs vérifiables. Deux téléchargements R2 supplémentaires confirment les empreintes du GLB d’Ada et de sa texture WebP de cils.

## Recette publique

Chrome headless a utilisé un contexte vierge par format, avec WebGPU actif.

| Format | Résultat |
| --- | --- |
| Bureau 1 440 × 900 | Le canevas remplit la fenêtre au démarrage. La capsule de 365 × 56 px est centrée à 16 px du bas. La racine porte `data-studio-glass`. Le lien Soft glam du panneau Styles charge 177 gestes. |
| Portrait 390 × 844 | Capsule de 261 × 56 px centrée à 10 px du bas, anciennes barres mobiles absentes. Le bouton Plus ouvre son panneau. Le tiroir Teint parcourt ses trois crans. |
| Paysage 844 × 390 | Le canevas remplit la fenêtre. La capsule garde ses dimensions et sa marge basse. Plus et le panneau Teint s’ouvrent. |

Chrome lit le manifeste en `application/manifest+json` et décode les trois PNG en `image/png`, à 180, 192 et 512 px. Les deux modules JavaScript de contacts et de reconstruction répondent en JavaScript. Le navigateur importe chacun à la demande et instancie son WASM encodé en base64 sous la CSP publique. Les exports incluent respectivement `project` et `reconstruct`.

La recette s’est terminée sans échec réseau, erreur de page ni erreur de validation GPU observés. Le 404 transitoire de la v74 ne s’est pas reproduit. Les contrôles mobiles portent sur l’émulation Chrome. L’installation sur téléphone physique, le fonctionnement hors ligne et la justesse numérique des noyaux restent hors de cette recette de publication.
