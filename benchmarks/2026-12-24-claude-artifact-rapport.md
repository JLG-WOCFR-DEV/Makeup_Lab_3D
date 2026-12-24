# Studio en ligne (Claude Artifacts) — mise à jour du 24 décembre 2026

Version en ligne : `1798148683-1f83`, privée (« read: owner »), issue de `a92b33d`. Elle remplace celle du 17 décembre (`1797505412-f591`).

## Contenu

- Le code courant de `main` : 22 coupes dessinées ici, en vraies mèches, salon de coiffure, physique des cheveux, racines foncées, t-shirt, paillettes v4, ambiances, isolement et verrous de calques.
- Quatre visages (Neutre, Vivian, Aera, Asha), 28 coupes, 15 styles de sourcils. Les galeries en ligne n'affichent plus que ce qui est hébergé ; avant, elles proposaient aussi des visages et des coupes absents.
- **Exclus** : mèches Epic (licence de diffusion non vérifiée), coupes SAFE-Hair (recherche non commerciale ; leur case est masquée), cinq visages (Aoi, Lani, Zuri, Ada, Tuya), déjà absents avant.

## Procédure (`scripts/claude-artifact/`)

1. `node scripts/claude-artifact/prepare.mjs models` : modèles à ajouter dans `output/claude-artifact/uploads.json` ; `upload_asset` (25 fichiers, 64 Mio par appel).
2. Enregistrer la réponse de `list_assets`, puis `prepare.mjs record <fichier>` : adresses rapprochées par empreinte dans `hosted.v2.json` (versionné).
3. `npx vite build --config scripts/claude-artifact/build.vite.config.mjs`, puis la même commande avec `PROBE=1`.
4. Enregistrer la réponse de `list_files`, puis `prepare.mjs plan <fichier>` : `plan.json`, fichiers à envoyer et à retirer.
5. `probe.mjs` (`SITE=site PART=start`, puis `PART=hair,faces` et `PART=brows,example`).
6. `publish_files` : 256 chemins par appel (envois et retraits réunis), 512 fichiers par version. Retirer assez d'anciens morceaux dès le premier appel. Relancer l'étape 4 : le plan doit être vide.

L'hébergement refuse `.glb` et `.bin` parmi les fichiers de la page. Les modèles sont donc des ressources (`/_blob/…`), que `hosted-assets.js` rend au studio sous leur adresse habituelle, sans changement du code source. Les mèches (`MTS2`) sont converties en nuages de points glTF valides, puis reconstituées dans la page. Une nouvelle coupe s'ajoute à `DRAWN` dans `selection.mjs`.

## Contrôles

| Contrôle | État | Résultat |
|---|---|---|
| 22 fichiers de mèches après aller-retour | validé | identiques à l'octet, lus par GLTFLoader (7 019 880 points) |
| Démarrage du build envoyé, sous un chemin quelconque | validé | 0 erreur, 0 fichier absent, 28 coupes proposées |
| 28 coupes, 4 visages (Chrome sans écran, WebGPU) | validé | 6 en cartes, 22 en mèches, 0 erreur |
| 9 sourcils passant par le relais, 1 exemple de style | validé | 95 gestes rejoués |
| Contrôle négatif sans le relais | validé | les modèles manquent et l'essai échoue |
| Liste en ligne comparée au plan après l'envoi | validé | 0 écart, 444 fichiers |
| Page réelle dans claude.ai | **non exécuté** | connexion de l'utilisateur nécessaire |
| Téléphone | **non exécuté** | — |

Le build d'essai diffère du build envoyé par une seule ligne : `window.__makeupLab` y est exposé.

Une ressource inutilisée reste en ligne : le meuble de l'étagère (1,3 Mo), que le studio n'affiche plus.

## Retour arrière

La version `1797505412-f591` reste dans l'historique de l'artifact. Un onglet ouvert avant la mise à jour doit être rechargé.
