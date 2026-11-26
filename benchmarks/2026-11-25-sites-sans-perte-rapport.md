# GPT Site Makeup Lab 3D — jumeaux sans perte, 25 novembre 2026

Avant l’essai de dépôt, le plugin Sites confirmait la version publique **20**, au commit Sites `c3c9f3501890d046597450a2e002860cd2c0d470`. Le déploiement `appgdep_6b073407ae7481919dd8fe9c246d4db6` est `succeeded`. La source applicative est `94dc23832d799017dbab41539b6e1d7be0d220ec`. [Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site)

## État avant l’essai de dépôt

Le connecteur Sites ne propose pas d’écriture d’objets R2. Le helper synchronise la source et prépare les archives de déploiement. La v20 sert le bucket via un Worker en lecture seule. La route d’amorçage d’une ancienne version n’est plus exposée par cette version. Un Worker de dépôt préalable aurait imposé un déploiement avant le téléversement. Bilan de production du lot sans perte : **0 objet ajouté, 0 octet envoyé, 0 nouvelle version ou déploiement**. Les mesures après mise en service et la vérification des jumeaux en production restent en attente.

## Lot préparé

Portly `tmp_fabc465d` a comparé les SHA-256 des 29 manifestes servis avec ceux de la v20. Parmi les entrées des index locaux, la sélection exige un chemin utilisé par le chargeur et la concordance des taille et SHA-256 source entre le manifeste, l’index et la référence R2. Une requête HEAD sur chacune des sources retenues a contrôlé la taille servie et l’absence de `Content-Encoding` annoncé. Le script a recalculé les 94 SHA-256 des jumeaux locaux et vérifié leurs tailles avant préparation du Worker de recette et des dix index.

| Type | Objets | Octets des originaux | Octets des jumeaux |
| --- | ---: | ---: | ---: |
| WebP sans perte | 60 | 246 018 422 | 154 832 418 |
| Binaires gzip | 34 | 91 657 152 | 56 292 997 |
| Total | 94 | 337 675 574 | 211 125 415 |

Les dix index JSON totalisent 25 596 octets. Quinze atlas de coiffure sont exclus. Le manifeste utilisé par le chargeur pointe déjà vers les atlas WebP du Site, dont Bob (5 121 838 octets contre 5 121 474 pour son jumeau du PNG). Quatre variantes de géométrie de la coupe longue ondulée sont également exclues car le manifeste courant sélectionne uniquement la v4. Les géométries de coiffure effectivement ciblées conservent leur atlas actuel et peuvent utiliser leur propre jumeau gzip.

La préparation de ce lot a laissé le checkout Sites et les fichiers suivis du dépôt principal intacts. Les index et le Worker de recette, les scripts et les fichiers de preuve se trouvent sous [output/gpt-sites/2026-11-25-sans-perte](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte).

## Référence en production, v20

Chrome for Testing a utilisé un profil vierge par viewport, en séquence. Le cache réseau était désactivé. Les compteurs couvrent la page et les ressources de même origine jusqu’à Neutre prêt et réseau au repos. La taille correspond à `Network.loadingFinished.encodedDataLength` en CDP, complétée par `PerformanceResourceTiming.transferSize` pour les trois scripts lancés dans des workers. Les sommes incluent le coût des réponses comptabilisé par Chrome, sans le coût de connexion.

| Premier chargement Neutre | Bureau 1440 × 900 | Mobile 390 × 844 |
| --- | ---: | ---: |
| Page, scripts et styles | 930 923 | 930 762 |
| Visage, peau, yeux et cils | 29 894 937 | 29 894 607 |
| Coiffure | 7 696 136 | 7 695 969 |
| Sourcils | 3 605 851 | 3 605 768 |
| Autres ressources | 194 164 | 17 551 |
| **Total, octets** | **42 322 011** | **42 144 657** |

Portly `tmp_f9a7f943` a chargé les neuf visages sur bureau et Neutre sur mobile. Dans les deux profils, Smoky indique 208 gestes, les requêtes de Naturels et Bob répondent et la pendante chaîne et perle est posée. Les parcours comptent zéro erreur navigateur et zéro ressource manquante. Les 355 routes R2 répondent 200 à HEAD et les neuf manifestes v3 de sourcils répondent 204. Le contrôle `tmp_5333e7aa` a recalculé les SHA-256 de 67 fichiers des builds v18, v19 et v20, et vérifié les réponses 204 sans corps aux dix URL des index.

[Recette et mesures v20](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/v20/browser-report.json) · [Compatibilité v20](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/v20/compatibility.json)

## Recette du candidat local

Portly `tmp_2c2a2733` a exécuté le Worker local sur boucle locale avec un miroir R2, puis a fermé le serveur et Chrome. Les 94 jumeaux ont répondu 200 et leur téléchargement intégral est conforme en SHA-256, taille et type. Les binaires gzip sont servis en `application/octet-stream` sans `Content-Encoding`. Les dix index répondent en `application/json` avec `private, no-cache` et un ETag calculé sur leur contenu. Les dix ont renvoyé 304 sans corps sur requête conditionnelle. Un index non publié répond 204.

- **Bureau** : neuf visages, Smoky (208 gestes), sourcils Naturels, Bob et pendante chaîne et perle. Chrome a demandé 74 jumeaux distincts.
- **Mobile émulé** : Neutre, Smoky (208 gestes), sourcils Naturels, Bob et pendante chaîne et perle. Chrome a demandé dix jumeaux distincts.
- **Deux profils** : zéro erreur navigateur et zéro ressource manquante. Les originaux correspondant aux jumeaux chargés sont absents du journal réseau. Bob demande l’atlas WebP du Site et le jumeau gzip de sa géométrie.
- **Repli** : une altération d’un octet du jumeau de géométrie Neutre (200) et son absence simulée (404) ont toutes deux déclenché la lecture de son original (200). Neutre est devenu prêt dans les deux cas.
- **Compatibilité** : 67 SHA-256 de fichiers des trois builds, 355 routes R2 en 200 à HEAD et neuf réponses 204 pour les manifestes v3 de sourcils.

| Premier chargement Neutre, candidat local | Bureau 1440 × 900 | Mobile 390 × 844 |
| --- | ---: | ---: |
| Page, scripts et styles | 3 182 228 | 3 182 228 |
| Visage, peau, yeux et cils, index du visage inclus | 19 340 702 | 19 340 702 |
| Coiffure | 7 005 745 | 7 005 745 |
| Sourcils, index inclus | 1 962 903 | 1 962 903 |
| Autres ressources | 222 630 | 46 630 |
| **Total, octets** | **31 714 208** | **31 538 208** |

Les chiffres du candidat proviennent du serveur HTTP local sans compression de transport. La mesure après mise en service, le téléchargement de chaque jumeau depuis R2 en production et la recette du candidat sur l’URL publique restent à effectuer.

[Recette locale et transferts par ressource](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/local/browser-report.json) · [Sélection et empreintes](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/selection.json)

## Essai de publication et retour à la v20

La v21 a passé 746 contrôles via Portly (`tmp_7be0a10f`). Le test utilisait un serveur HTTP local qui transmettait le chemin brut au Worker et simulait le bucket R2. Il a vérifié les chemins détournés, la taille annoncée et réelle, l’empreinte, le refus d’un second dépôt avant lecture du corps, deux dépôts concurrents, ainsi que les 355 chemins d’origine sous chacun des deux préfixes testés. Le Worker exigeait l’empreinte SHA-256 au `put` et la condition atomique `If-None-Match: *`. Une échéance de secours interdisait les dépôts après le 26 novembre à 00 h 05 min 36 s, heure de Paris. [Contrôles locaux](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/upload-local-proof.json) · [Écritures conditionnelles R2](https://developers.cloudflare.com/r2/reference/consistency/)

Le build de la v22 a reproduit à l’octet près le Worker du candidat local. Sites l’a sauvegardé avant l’ouverture de la v21, avec ses dix index, les 94 références R2 et la route de dépôt retirée.

| Version Sites | Commit Sites | Déploiement | Statut |
| --- | --- | --- | --- |
| v21 temporaire | `ad91d41ded26f38304e51d29084e474165bf5256` | `appgdep_6b076281beb48191971bbb6cc9afdee8` | `succeeded`, remplacée par la v20 |
| v22 définitive | `7e99a619e73296e9a111e01fa1b9e3bf7e0aa125` | Aucun | Sauvegardée, jamais déployée |
| v20 rétablie | `c3c9f3501890d046597450a2e002860cd2c0d470` | `appgdep_6b07629baeec81919db8d0c9e56e5391` | `succeeded`, version publique active |

Le contrôle HTTP préalable en production (`tmp_85724b1d`) a envoyé un PUT vide au chemin canonique, qui a répondu 400 pour la longueur invalide. Un PUT vide avec un segment `./` a également répondu 400, alors que le test exigeait 404. Ce résultat est compatible avec une normalisation du chemin avant la comparaison dans le Worker. Le serveur local conservait le chemin brut. Le script a interrompu le lot dès cet écart, avant le premier PUT de téléversement. **Le script a déposé zéro objet et zéro octet sur les 94 fichiers prévus (211 125 415 octets).** [Journal du contrôle en production](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/upload-summary.json) · [Normalisation des URL avant un Worker](https://developers.cloudflare.com/rules/normalization/settings/)

Le 25 novembre, en heure de Paris, Sites a marqué l’ouverture v21 à **23:34:59,540** et le retour à la v20 à **23:35:24,780**, soit **25,240 s** entre les deux déploiements opérationnels. Le PUT de fermeture (`tmp_0f1463fb`) sur un chemin exact a répondu **405** à **23:35:29,326**, sans en-tête de reçu de dépôt. L’URL et l’accès public sont restés identiques. [Preuve de fermeture](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/closure.json)

### Contrôles sur la v20 rétablie

Les 355 routes historiques ont répondu 200 à HEAD. Les 67 anciens fichiers des trois builds correspondent au SHA-256 de référence. Les 94 URL de jumeaux répondent 404 et les dix index reviennent à 204 sans corps. Les neuf manifestes optionnels de sourcils v3 répondent 204 sans corps. Les deux formes de PUT, canonique et avec `./`, donnent 405 avec `Allow: GET, HEAD`. [Compatibilité après repli](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/repli-v20/compatibility.json)

La recette Chrome/Playwright en profils vierges (`tmp_858feb8a`) a chargé les neuf visages sur bureau et Neutre sur mobile émulé. Smoky comptait 208 gestes dans les deux profils. Les ressources de Naturels et Bob ont répondu 200 et la pendante chaîne et perle a été posée. Les deux parcours comptent zéro erreur et zéro ressource manquante. Le premier chargement de Neutre après repli a transféré 42 321 598 octets sur bureau et 42 144 832 sur mobile émulé, selon la même méthode CDP et Resource Timing que la référence. Les jobs Portly et Chrome de cette recette sont terminés. [Recette navigateur après repli](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/repli-v20/browser-report.json)

À l’issue de ce premier essai, la v20 est rétablie. La vérification des jumeaux et la mesure du transfert v22 sont reportées à la reprise ci-dessous.

## Reprise et mise en service de la v22

Le lot de reprise a revalidé les 94 tailles et SHA-256 locaux. La v23 temporaire reprend le code de la v21 avec pour seul changement une échéance de secours au 26 novembre à 00:14:42,362, heure de Paris. Portly `tmp_07fcc2e2` a exécuté 760 contrôles, en conservant les requêtes HTTP brutes et en ajoutant une simulation de normalisation en amont. Les alias vides ont été refusés sans écriture dans les deux cas. L’archive de la v22 contient à l’octet près le Worker qualifié, les dix index filtrés et les 94 références R2. La recette locale de la v22 (`tmp_fc044200`) a relu les 94 jumeaux et les 67 fichiers de build historiques, et a terminé les parcours bureau et mobile segmentés en sessions Chrome vierges. [Contrôles de la route](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/reprise/upload-local-proof.json) · [Recette locale v22](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/reprise/local-v22/browser-report.json)

| Version Sites | Commit Sites | Déploiement | Résultat |
| --- | --- | --- | --- |
| v23 temporaire | `3db17e7a5b932ff2dae6a577802af2b4c5a8f3ad` | `appgdep_6b0765224b248191b7d619df1da25481` | `succeeded`, remplacée par la v22 |
| v22 définitive | `7e99a619e73296e9a111e01fa1b9e3bf7e0aa125` | `appgdep_6b076552843c8191b2c4fdfe3a2bfd03` | `succeeded`, version publique active |

Le 25 novembre, heure de Paris, la v23 est devenue opérationnelle à **23:46:11,744**. La v22 l’a remplacée à **23:46:59,269**, soit **47,524 s** d’ouverture d’après les horodatages Sites. La fermeture HTTP a été confirmée à **23:47:02,641**. Les deux PUT vides et DELETE ont renvoyé 405, GET et HEAD ont renvoyé 404. Un PUT avec le fichier témoin valide de 215 522 octets a également renvoyé 405 à **23:47:35,029**, sans corps ni reçu. [Déploiements Sites](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/reprise/deployments.json) · [Fermeture](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/reprise/closure.json) · [PUT valide après fermeture](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/reprise/closure-exact.json)

En production, les quatre alias de PUT vides ont donné 400, 400, 404 et 404. La simulation locale donnait 400 aux quatre alias. Les refus font partie du contrat dans les deux environnements. Le chemin inconnu et les GET, HEAD et DELETE de contrôle ont donné 404 sans corps ni reçu. Sur le plus petit fichier, les octets altérés à taille exacte ont donné **422**, le bon fichier a ensuite donné **204** et son second envoi **409** avec reçu de taille. Le lot Portly `tmp_ab1b3004` a reçu **94 réponses 204** au premier envoi des fichiers valides, pour **211 125 415 octets** (60 WebP sans perte et 34 binaires gzip). [Reçus et sondes de production](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/reprise/upload-summary.json)

### Vérification de la v22 en production

Les **94 jumeaux** ont été téléchargés intégralement après la fermeture. Les 211 125 415 octets correspondent aux SHA-256 de la sélection. Chaque fichier a répondu 200 avec le type attendu (`image/webp` ou `application/octet-stream`) et sans `Content-Encoding`. Le fichier témoin est compris dans cette vérification, effectuée après son PUT refusé. Les 355 routes R2 historiques ont répondu 200 à HEAD. Les 67 fichiers des builds v18 à v20 correspondent à leurs SHA-256. Les neuf manifestes optionnels de sourcils v3 répondent 204 sans corps.

Les dix index filtrés répondent 200 avec le JSON attendu, l’ETag dérivé du SHA-256 et `private, no-cache`. La première sonde HTTP (`tmp_17435ce0`) attendait un ETag fort et s’est arrêtée au premier préfixe `W/`. La sonde corrigée (`tmp_efe38474`) vérifie la valeur exacte de l’empreinte pour les deux formes d’ETag. En production, les dix ETags sont faibles et les dix GET conditionnels ont répondu 304 sans corps. Le Worker et les index proviennent de l’archive v22 validée localement.

La recette publique a chargé les neuf visages sur bureau et Neutre sur mobile émulé, en WebGPU. Chaque profil a chargé Smoky (208 gestes), les sourcils Naturels et la coupe Bob, puis posé la pendante chaîne et perle. Les journaux contiennent **zéro erreur navigateur et zéro ressource manquante**. Chrome a demandé 74 jumeaux distincts sur bureau et 10 sur mobile. Les journaux ne contiennent aucun téléchargement vers les URL des originaux associés au lot. [Recette publique, empreintes et transferts détaillés](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-25-sans-perte/reprise/production-v22-qualifie/browser-report.json)

### Transfert au premier chargement de Neutre

La mesure en production reprend la méthode v20. Chrome for Testing utilise des contextes vierges en séquence, le cache réseau est désactivé et la mesure s’arrête lorsque Neutre est prêt et le réseau au repos. CDP compte les octets transférés de même origine. Resource Timing complète le relevé des scripts de workers, tous comptabilisés dans les deux parcours.

| Profil | v20, octets | v22, octets | Octets économisés | Baisse |
| --- | ---: | ---: | ---: | ---: |
| Bureau 1440 × 900 | 42 322 011 | 29 408 799 | 12 913 212 | 30,51 % |
| Mobile émulé 390 × 844 | 42 144 657 | 29 232 328 | 12 912 329 | 30,64 % |

Les tâches Portly de la reprise, le serveur de recette locale et Chrome sont terminés. L’accès est toujours public sur la même URL. La configuration et les permissions n’ont pas changé. Le dépôt principal n’a reçu aucun commit ni push et ne comporte aucun changement suivi lié à cette reprise. Ce rapport reste hors commit.
