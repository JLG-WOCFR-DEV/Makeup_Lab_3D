# OP-36, étape 2 · Émail des dents (`tooth-enamel-v1`)

**Résultat : le reflet des dents devient plus net et suit la lampe, sans blanchir le sourire.** Réglage « Émail des dents », groupe Peau du rendu, en détail expert. Éteint par défaut, hors look et hors projet. L'effet est discret : à juger mode Shooting, « Dents visibles », en déplaçant la lumière.

## Ce qui change

- **Reflet** : la rugosité de l'émail passe de 0,4 à 0,2, celle des gencives et de la langue ne bouge pas. La quantité de lumière renvoyée n'augmente pas : la tache rétrécit et devient plus nette.
- **Bord libre des incisives** : un peu plus sombre et moins rouge, car il n'a pas de dentine derrière lui. **La lèvre du bas le couvre pendant le grand sourire** ; il ne se voyait que bouche entrouverte. Avec `open-smile-v2`, il apparaît un peu sur les visages dont la lèvre du bas descend plus.
- Aucune texture ajoutée. Le module se charge à la première activation ; éteint, le matériau d'origine revient au bit près.

## Mesures

Neuf visages, trois lumières chacun (softbox, soleil de face, lumière de côté), au sourire à dents visibles, sauf le bord.

| Contrôle | Résultat |
|---|---|
| Reflet plus net que l'origine (seuil × 1,05) | × 1,38 à 4,65 ; contre-essai rugueux × 0,57 à 0,85 |
| Dents pas plus claires | L* −0,3 à −1,6 |
| Reflet qui suit la lampe | validé ; facettes brillantes de −0,34 à +0,48, comme l'origine |
| Bord des incisives, mâchoire ouverte | × 0,73 à 0,92 ; rouge toujours plus baissé que bleu |
| Gencives, langue | écart 1/255 au plus |
| Reste du visage | 0/255 |
| Bouche fermée ; éteint après essai | 0/255 ; identique au bit près |
| Rouge mat et gloss sur les lèvres (Neutre, Zuri) | dents seules changées, lèvres 0/255 |
| Repli processeur (Neutre) | validé |
| Interrupteur, bureau et mobile, rechargement | validé |
| Première activation | 0,13 à 0,18 s, 4 pipelines |
| Taille de l'effet sur l'émail | 1 à 3 valeurs sur 255 en médiane, 6 à 19 aux endroits les plus touchés |
| Budget | 695 051 o au démarrage (+ 506), 1 859 544 o au total, 29 pipelines (inchangé) |
| Tests rapides et lents du projet | sans échec (9 et 7 fichiers repris, Mac chargé) |

Deux écarts à connaître : sur Asha, l'éclat baisse de moitié sous la lampe de face, au lieu de monter comme ailleurs ; sur Aoi, le bleu du bord monte de 2 % sous la softbox, sur 106 pixels seulement.

## Deux mesures corrigées en route

- **Netteté.** La première mesure faisait la moyenne des contrastes sur toute la dent : un reflet plus petit y perdait, même plus net. Elle est rapportée à la lumière du reflet seul. Le seuil (× 1,05) n'a pas bougé, et un contre-essai (émail à 0,6) doit perdre. L'ancienne mesure reste affichée, sans juger : lampe de face sur Neutre, elle donne × 0,97.
- **Suivi de la lampe.** Chaque dent est bombée : l'éclat le plus vif saute d'une dent à l'autre, et sa place à l'écran ne disait rien (quatre visages en échec). Le contrôle lit l'orientation des facettes qui brillent ; le matériau d'origine sert de témoin.

Le soleil du préréglage est trop haut pour se refléter dans les dents : le contrôle le baisse à 20°, face au visage.

Rugosités essayées : 0,2, 0,15 et 0,1. En dessous de 0,2, l'éclat baisse sous une lampe de face, car la tache devient trop petite.

## Limites

- **Non exécuté** : coût par image (charge du Mac entre 43 et 80, il faut moins de 4), vrai téléphone, avis d'une personne.
- Ce travail a révélé que la gencive se voyait au sourire plein, surtout sur Zuri : corrigé par [`open-smile-v2`](2026-12-30-op36-sourire-v2-rapport.md).

Contrôles : `scripts/tooth-enamel-drive.mjs` (`PART=effect,lips,cost`), `tests/tooth-enamel.test.ts`.

Retour arrière : éteindre le réglage, ou annuler le commit ; aucun projet ni look n'en dépend.
