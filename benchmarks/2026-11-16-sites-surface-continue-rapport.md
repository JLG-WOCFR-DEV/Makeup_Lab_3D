# Publication GPT Site — surface continue, 16 novembre 2026

La version 6 est publiée à https://makeup-lab-3d.jewoc.chatgpt.site. Audience publique conservée.

Elle ajoute les nouveaux gestes v0.16 (dépôt progressif, bords adoucis, réserve et estompe partagées entre zones), la projection sur les paupières déformées et la suspension de la pose pendant l’appui. Les recettes draft4 incluent le ras de cils inférieur, les contours des lèvres et des tracés visant réellement les fibres de mascara. Les looks historiques gardent leurs solveurs.

## Source et publication

- Projet : `appgprj_6af90ebe81f881918cd70a00074e3bc8`.
- Version : `appgprj_6af90ebe81f881918cd70a00074e3bc8~appgver_2df5c2e1d8348191a0d5e2eab948c24a`.
- Commit du dépôt Site séparé : `aa6250c6001e0eb6c24c75aa4c3a1aa8ecf09032`. Aucun commit/push dans le dépôt principal.
- Déploiement : `appgdep_6afad41124b481919ed5ad7aa1da5efc`, `succeeded`, 10:00 UTC.
- Archive : `output/gpt-sites/2026-11-16-surface-continue/site-front.tar.gz`. Worker et manifeste seulement ; 355 objets R2 existants conservés. Aucun nouvel asset Epic envoyé.

Le chargeur de coiffures WebP spécifique au Site est préservé. Le code est reconstruit depuis le checkout dédié puis poussé et empaqueté par le helper Sites. Les anciens modules restent servis pour les onglets déjà ouverts. La demande d’ouverture du Site dans Codex a été mise en file (`queued`) ; cela ne confirme pas son affichage dans le panneau.

## Vérifications

Build TypeScript/Vite réussi ; avertissement habituel de taille du bundle principal. Parcours du bundle de publication dans Chrome isolé : six cartes Styles, douze produits Soft glam prêts sans refus de capacité, WebGPU, 17 choix de coiffure et chargement Afro, quatre entrées mobiles et six styles à 390 × 844. Aucun fichier manquant ni erreur navigateur. Aucun enregistrement de l’étude courante.

Preuves : `output/gpt-sites/2026-11-16-surface-continue/browser-report.json`, `desktop.png`, `mobile.png`.

Les moteurs, l’historique et les archives sont qualifiés dans `benchmarks/2026-11-16-studio-continu-rapport.md`. L’aspect des six styles et les limites restantes sont détaillés dans `benchmarks/2026-11-16-placement-styles-rapport.md`. Une recette n’est pas proposée comme look automatique tant que son résultat visuel reste insuffisant.

La version 5 a également passé le même parcours sur l’URL publique : aucun fichier manquant ni erreur JavaScript, bureau et mobile. La version 6 ne change que la recette JSON (rayon local de front et numéro draft4) et préserve les modules de v5. Son build TypeScript/Vite et le déploiement natif ont réussi. Le parcours complet navigateur n’a pas été répété pour cette seule retouche de données.

La série comparative des six styles atteint 55/55 étapes sur draft3 ; le rayon de front draft4 est contrôlé séparément sur une passe complète. Ne pas confondre ce témoin avec un rejeu complet des six recettes draft4. Les résultats détaillés sont dans `output/look-templates-placement-2026-11-16/final/`.
