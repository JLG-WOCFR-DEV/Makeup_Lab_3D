# Deux corrections de sélection des teintes, GPT Site version 11

Dans une trousse isolée contenant uniquement le rouge nude, deux régressions ont été reproduites sur le studio local.

- Après avoir choisi Rotation, toucher de nouveau le rouge nude dans les collections laissait la rotation active. Le gestionnaire ignorait la sélection quand l’identifiant du produit était déjà celui du pinceau. Le choix d’une teinte présente repasse désormais en dépôt et en vue Matières. Les faux cils conservent leur action propre.
- Sur mobile, l’étape Teint vide affichait le rouge à lèvres dans la barre du pinceau. En choisissant Peindre, on basculait vers Lèvres. L’étape vide propose maintenant « Choisir une teinte » et ouvre directement sa collection. Les commandes de pinceau redeviennent accessibles dès qu’un produit de cette étape rejoint la trousse.

Le pilote de régression est `scripts/collection-workflow-drive.mjs`. Avant correction, le test du retour au dépôt échouait (Portly `tmp_0c13ea0d`) et la sonde tactile relevait le passage de « Le teint » à « Les lèvres » (`tmp_3ff8b4db`). Après correction, les deux parcours passent sur le serveur de développement (`tmp_0d6ce292`) puis sur le build de publication (`tmp_b12f821c`).

## Vérifications locales

La suite de 1 770 tests a relevé deux échecs sur les maillages artificiels de peau et de cheveux. Ces deux fixtures fournissent maintenant le second jeu de coordonnées UV attendu par le constructeur. Le test de coiffures fournit également les repères du visage canonique. Les contraintes du chargeur MetaHuman sont préservées. Les cinq tests des deux modules repassent ensemble après correction (`tmp_b413a6a1`). La sonde locale non suivie `zz-probe-lips`, qui demande un chemin de sortie explicite, était exclue de la suite.

Le typage du projet et le build de publication passent. React Doctor local a signalé 25 avertissements et deux erreurs dans le scan général. Les deux erreurs visent le gestionnaire de clic `use` préexistant dans `ShelfPanel.tsx`. Il est passé au bouton sous la forme `onClick={use}`. Le rapport brut se trouve dans `output/gpt-sites/2026-11-18-parcours/react-doctor.json`.

## Publication

La version 11 est déployée sur [Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site), à partir du commit Sites `f8890543a23bf546f2ad1da53125f6279bbb522f`. Le service confirme le déploiement `appgdep_6afd48cbb6e48191b0cd8083b326d6be` le 18 novembre à 7 h 42, heure de Paris. L’archive locale est `output/gpt-sites/2026-11-18-parcours/site.tar.gz`, SHA-256 `02ef27810cc9b349af6331995d4f5e5e5eb441c0a437a6397ceee32bfa9fc2c9`. Le Worker référence les 355 objets R2 existants et conserve les modules de la version 10 pour les onglets déjà ouverts.

Sur l’URL publique, les trois pilotes ont terminé avec succès (`tmp_75c44360`). Le navigateur a servi la nouvelle entrée `index-BU2b3RFM.js` et l’entrée précédente répond toujours. Le parcours WebGPU a produit dix gestes de teint. Les neuf choix d’avatar, les 17 options de coiffure dont Afro chargée, le réglage Vitiligo, les six illustrations et les 13 produits Soft glam ont été vérifiés. Les deux parcours de sélection, les quatre onglets mobiles et les interactions d’aide ont été exercés en profils vierges, sans erreur de page ni ressource manquante relevée. L’essai mobile utilise Chrome en émulation tactile 390 × 844 sur Mac.
