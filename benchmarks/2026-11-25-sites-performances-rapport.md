# GPT Site — performances du studio, 25 novembre 2026

Source applicative `94dc23832d799017dbab41539b6e1d7be0d220ec`, commune à HEAD, main et origin/main. Le checkout Sites part du commit `a09c79b5d1c47dfaaa407d0d088c894d8052805c`. L’archive v19 et son point d’entrée ont été confirmés sur le Site public avant la publication du lot. Déploiement précédent `appgdep_6b02c182db208191b9aa7f00486f26f9`, statut `succeeded`. [Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site)

## Adaptation

- Les fichiers applicatifs modifiés sont issus du commit Git. Le chargeur reprend les appels de jumeaux sans perte et garde l’atlas WebP du Site. Les index `lossless.v1.json` absents répondent 204 sans corps. Le chargeur demande ensuite les originaux. Les neuf manifestes optionnels de sourcils v3 gardent leur réponse 204 lorsque le v1 existe.
- Le Worker conserve tous les chemins d’assets de la v19, dont ceux de la v18. Les 355 entrées R2 ont gardé leurs clés, empreintes, tailles et types. Aucun asset Epic ni dérivé supplémentaire n’a été envoyé. Les huit morceaux JavaScript des géométries de bijoux sont intégrés au Worker.
- La feuille de style du Site masque le bandeau de versions de DialKit dans les réglages. Le Smoky de cette révision contient 208 gestes.
- Le build Portly `tmp_278ec141` réussit avec TypeScript et Vite. Le bundle principal mesure 2,56 Mo minifiés et 0,75 Mo gzip, contre 5,35 Mo et 1,33 Mo pour la v19. Vite signale encore la taille des plus gros morceaux.

## Recette locale

Le lot Portly `tmp_24b3a0c3` a validé la référence publique v19, puis le Worker du lot. Chrome WebGPU a utilisé deux profils de recette séparés, en séquence, en 1440 × 900 et en mobile tactile émulé 390 × 844. Les six exemples sont passés sur bureau, avec 48, 208, 129, 56, 156 et 172 gestes. Smoky est passé sur mobile avec 208 gestes.

Les deux profils ont vérifié l’annulation et le rétablissement (208 → 207 → 208), Échap, le retour de focus et la confirmation dans « Tout effacer… » (208 → 0), la pendante chaîne et perle au lobe gauche, les sourcils Naturels, l’atlas WebP de Bob et le bandeau « Save version » masqué. Le fichier de la pendante a répondu 200 au moment du choix. Zéro erreur navigateur et zéro ressource manquante sur les parcours.

Les 51 fichiers de build historiques ont gardé leur SHA-256 à leur URL d’origine, y compris les huit morceaux anciens servis depuis R2. Les 355 routes R2 ont répondu 200 à HEAD. Le miroir local utilise des fichiers existants et les huit morceaux publics vérifiés de la v19 pour simuler R2. Les 355 contenus R2 n’ont pas été retéléchargés pour recalculer leurs empreintes.

## Version Sites

- Commit Sites `c3c9f3501890d046597450a2e002860cd2c0d470`, poussé par le helper après la recette locale.
- Version sauvegardée **20**, `appgprj_6af90ebe81f881918cd70a00074e3bc8~appgver_ba05d6c1b6048191a37a36c864b7d986`.
- SHA-256 de l’archive locale `0a61421cce324ecbf284d39a85643c7d0345828d8519de595fcda552a532fe9c`. SHA-256 du tar retourné par Sites `2c40d9691f1f8c48bbab975c9dd6dcc3bbf252e0c33bfefc50986e03d81d60f0`, 29 347 840 octets, deux fichiers de déploiement.

Le déploiement `appgdep_6b073407ae7481919dd8fe9c246d4db6` a atteint le statut `succeeded` à 20 h 16 min 41 s (Europe/Paris). Le plugin Sites confirme l’accès public et l’URL existante.

## Recette en production

La même recette est passée dans le lot Portly `tmp_d10aff18` sur bureau et mobile tactile émulé. Les six exemples bureau et Smoky mobile, les deux sens de l’historique, le dialogue, la pendante visible, les sourcils Naturels, l’atlas Bob et le bandeau masqué sont vérifiés. Les deux index sans perte demandés et les neuf manifestes v3 de sourcils répondent 204. **Zéro erreur navigateur et zéro ressource manquante** sur les deux parcours.

Les 51 fichiers historiques ont conservé leur SHA-256 et les 355 routes R2 répondent 200 à HEAD. Les huit fichiers de bijoux répondent 200 avec le type JavaScript et le SHA-256 du build local (Portly `tmp_acfece1e`). Seule la pendante chaîne et perle a été posée dans le studio. Le mobile a été émulé dans Chrome, sur le même Mac que le bureau.

Les captures et journaux sont dans `output/gpt-sites/2026-11-25-performances/local-final/` et `output/gpt-sites/2026-11-25-performances/production/`. Le serveur temporaire de recette locale s’est fermé. Les onglets et le stockage de l’utilisateur n’ont pas été utilisés. Le dépôt principal contient uniquement ce nouveau rapport de la tâche, hors commit.
