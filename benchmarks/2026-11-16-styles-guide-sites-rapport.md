# Styles, fondu et guide illustré — 16 novembre 2026

Ce lot améliore le rendu des six recettes, ajoute une explication de chaque catégorie pour débutants et illustre les styles par six images de référence. Il prolonge la version 7 du GPT Site.

## Deux causes distinctes

Le fard étroit ne couvrait pas uniformément la paupière : entre les traces subsistaient des zones de peau nue, avec leurs reflets. Sur la bande contrôlée, l’emploi du pinceau rond fait passer la proportion de cellules sans poudre de 30,7 % à zéro. Les recettes ajoutent ensuite des gestes réels d’estompe ; une couverture maximale n’est pas un objectif en soi.

Un défaut du compositeur était également confirmé : le paramètre spéculaire des produits hors gloss n’avait aucun effet. La réponse `cosmetic-surface-v1` en v0.18 le respecte désormais et atténue le vernis sous un film couvrant. Les champs de peinture, les normales et les détails natifs sont inchangés. Les anciens looks gardent leur rendu à l’ouverture ; une nouvelle action compatible active la réponse, de façon annulable.

Voir `COSMETIC_SURFACE_MODEL.md` et `2026-11-16-matieres-fondu-rapport.md` pour le contre-exemple, les mesures et les trois moteurs. Le raccord du front et du nez ainsi que l’acquisition du mascara de v0.17 sont conservés.

## Aides et images

Toutes les étapes, collections et types du catalogue ont une explication de leur utilité et de la zone à maquiller. Les bulles se lisent au survol ou au focus ; un bouton « ? » les ouvre au toucher. Échap ferme l’aide sans action sur le Studio. Le texte précise notamment la différence entre fond de teint, anticernes, bronzer, contouring, blush et highlighter.

Les six illustrations ont été produites avec l’outil intégré `image_gen`, puis livrées en WebP 864 × 648 : 263 358 octets au total. Prompts, mode de génération et chemins sont dans `apps/web-studio/src/assets/styles/generation-prompts.json`. Les originaux sont conservés dans `output/style-references-2026-11-16/`. Aucun asset Epic n’entre dans ces illustrations.

Chaque carte affiche une référence en entier, avec une légende explicite et un agrandissement accessible. Ces images montrent le résultat recherché, pas un rendu obtenu dans le Studio. Les descriptions de styles fournies par l’utilisateur restent intactes.

Changer d’étape remet l’inspecteur en haut pour rendre immédiatement visible le titre et son aide. Ouvrir une bulle ou une image, ou alterner Outils/Teintes dans la même étape, conserve le défilement.

Voir `2026-11-16-aides-styles-rapport.md`. Le banc des vrais composants et le parcours intégré du Studio passent sur desktop 1440 et mobile 390 ; les composants restent sans débordement à 320. Images, clavier, zoom, confinement/retour de focus, ajout de produit et barre graphique sont contrôlés.

## Vérifications générales

Le lot d’intégration `tmp_822f0785` passe **101 tests sur 13 fichiers** et TypeScript, avec `--maxWorkers=1 --testTimeout=20000`. Il couvre matière, continuité, prélèvement, archives, historique, allocation/capacité, mapping et aides. Le délai est donné au CLI pour les gros tests d’archive connus ; aucune configuration ni assertion n’est assouplie.

La preuve de matière passe également sur WebGPU compute, CPU/WebGPU et CPU/WebGL2. Les champs avant/après activation sont identiques, l’ancien shader v17 reste pixel-identique, l’archive garde le rendu et annuler/rétablir le premier marqueur restaure l’aspect attendu.

React Doctor local retrouve les deux erreurs préexistantes dans ShelfPanel et 24 avertissements. Les nouveaux diagnostics du dialogue sont corrigés. Aucun score distant envoyé.

Le premier pilote du guide intégré a envoyé Échap sans bulle ouverte après une sélection mobile, fermant normalement le panneau. Le pilote corrigé n’envoie cette touche que lorsqu’une bulle est présente ; desktop et mobile passent sans erreur navigateur. Il s’agit d’une correction du test, pas d’une modification des raccourcis du produit.

Les nouveaux essais ne lisent ni n’écrivent l’étude courante. Le dépôt racine n’est ni committé ni poussé. La publication utilise le checkout dédié du Site en conservant son chargeur de coiffures WebP et les 355 objets R2 déjà en ligne.

## Recettes finales

Les recettes `look-templates-draft-7` comptent 67 étapes : Clean girl 8, Smoky 11, Old Hollywood 9, Latte 11, Soft glam 17 et Douyin 11. Le fond doré est choisi pour la peau de MakeupNeutral ; ce choix n’est pas une adaptation automatique aux neuf visages.

La consolidation stricte `tmp_27ff0468` valide **67/67 étapes, 481 gestes, 1 256 ancres sans perte et aucun refus ni erreur** sur Neutre/WebGPU. Les six looks sont en v0.18 ; 415 gestes portent la nouvelle réponse de surface. Les 12 étapes d’estompe produisent 62 gestes et des réserves positives, de 0,00142 à 0,04094.

| Style | Étapes terminées | Gestes | Ancres sans perte |
|---|---:|---:|---:|
| Clean girl | 8/8 | 48 | 136 |
| Smoky classique | 11/11 | 68 | 282 |
| Old Hollywood | 9/9 | 108 | 214 |
| Latte | 11/11 | 56 | 175 |
| Soft glam | 17/17 | 127 | 276 |
| Douyin | 11/11 | 74 | 173 |

Les rapports, looks et captures finaux sont dans `output/look-templates-fondu-2026-11-16/consolide/`, avec les comparaisons à la v7 dans `comparatifs/`. La première tentative Old Hollywood avait dépassé le délai d’attente de préparation pendant la poudre, alors que trois navigateurs de preuve tournaient ; elle est conservée et exclue de ce bilan. La reprise complète passe sans changer le délai de 60 s. La coïncidence avec la charge concurrente ne suffit pas à établir une cause unique.

Clean girl garde les sourcils natifs : le témoin de gel à matière nulle révèle que le passage au rendu des brins coiffés suffit à les rendre trop denses pour cette démonstration. Le modèle de sourcils reste inchangé. Smoky conserve le khôl fondu sans le liner crème final qui recréait une limite dure et un reflet brillant. Les quatre autres recettes et leurs trajets sont strictement identiques entre les drafts 6 et 7.

Voir `2026-11-16-fondu-styles-rapport.md` pour les témoins, les comparaisons visuelles et le bilan des parcours. Le Douyin évoque le blush haut et le dégradé baie ; les paillettes ponctuelles et les touffes de cils espacées restent absentes du catalogue. Le liner Old Hollywood est lisible et raccordé yeux ouverts, mais sa bande reste large et brillante yeux fermés, avec un raccord extérieur encore anguleux. Les six styles ne sont pas des reproductions photographiques validées.

## GPT Site publié

Même projet et même accès public : https://makeup-lab-3d.jewoc.chatgpt.site.

Le build de production passe TypeScript et produit 22 fichiers, dont les 6 références WebP servies avec le type image/webp. Il conserve 362 fichiers antérieurs, dont les 355 objets R2 existants et les chunks de la version 7 pour les onglets déjà ouverts.

La recette locale du build final (`tmp_104b4de6`) passe sur desktop et mobile : 6 images décodées, aides/zoom/clavier, retour en haut au changement d’étape, premier ajout à la trousse, barre graphique/FPS, six styles, 13 produits Soft glam disponibles, 17 coiffures et chargement Afro compressé. Zéro erreur navigateur ni ressource absente. Preuves : `output/gpt-sites/2026-11-16-styles-guide/`.

Le dernier build, `tmp_3b22160c`, inclut les 67 étapes du draft 7. La comparaison de 249 fichiers de code et d’images confirme l’identité avec la source locale, en dehors du chargeur de coiffures et de son profil propres au Site. Le helper Sites a committé et poussé seulement le checkout dédié, puis créé l’archive à partir du build vérifié :

- Commit : `f8eec4d1a6f2fe2191d4d2e610aa1d6cac0fb0d3`.
- Version sauvegardée : 9, `appgprj_6af90ebe81f881918cd70a00074e3bc8~appgver_9bb9c0c43a708191a8af1c75ed052304`.
- Archive locale : `output/gpt-sites/2026-11-16-styles-guide/site-final.tar.gz`, 4 747 542 octets compressés.
- SHA-256 du fichier local : `91b7e07467feb2c4903b7861e3022184e557e7cb0a3a043768ca968f38059a67`.
- Métadonnées de stockage renvoyées par Sites : deux fichiers, `size_bytes: 16117760`, `content_hash: sha256:17b82c0c1b7eeb0efc547e7d78df19ba069ff39c1566654e63f475bd5763ad31`. Cette empreinte de contenu est distincte de celle du fichier gzip local.

La version 8 intermédiaire a été sauvegardée sans être publiée. Son archive est conservée sous `site.tar.gz` ; elle précède les deux derniers réglages Clean girl et Smoky.

La version 9 est publiée avec succès le 16 novembre 2026 à 21 h 48 UTC (22 h 48 à Paris), déploiement `appgdep_6afb7a266fa0819188df34d87525c48a`. L’onglet utilisateur n’a pas été rechargé automatiquement.

Le parcours de production `tmp_1bb58b57` réussit sur l’URL publique, avec des profils vierges : six images décodées sur bureau et mobile, aides, agrandissement et focus, retour en haut au changement d’étape, ajout du premier produit, barre graphique/FPS, 13 produits Soft glam disponibles, 17 coiffures, chargement Afro et quatre panneaux mobiles. Zéro erreur navigateur ni ressource absente. Captures et rapports dans `output/gpt-sites/2026-11-16-styles-guide/production/`. Les viewports mobiles Chrome ne constituent pas une qualification sur un téléphone physique.
