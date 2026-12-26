# OP-28 · Regard et paupières (26 décembre 2026)

Deux options, **éteintes par défaut**, hors look et hors projet. En ligne depuis le 26 décembre (`1798283502-ed37`).

## En bref

| Option | Où | Résultat |
|---|---|---|
| **Suivre la caméra du regard** (`eye-contact-v1`) | Rendu › Visage vivant | Validé sur les neuf visages |
| **Paupières dépliées** (`lid-fold-v1`) | Rendu › Yeux | Six visages sur neuf. **En échec sur Asha, Vivian et Zuri**, laissés de côté |

L'avis sur l'image reste à donner : tout est mesuré par des nombres, aucune image du visage n'a été regardée.

## Regard

Les yeux suivent la caméra jusqu'à leur limite naturelle (environ 16° de côté), s'y tiennent, puis reviennent au centre quand on passe de profil. Ils se figent sous le pinceau et cèdent la place aux poses de travail. L'écart avec la caméra est de 1,2 à 1,7° (critère : 2°). Option éteinte, seul le regard spontané d'avant reste.

La recette a révélé un **défaut réel**, antérieur à ce lot : quand le pinceau arrivait sur l'œil pendant la « discussion au salon » (active par défaut), le petit coup d'œil était coupé net et les yeux sautaient de 1,4° au plus. Il se fige maintenant, puis repart en douceur. Le même coup d'œil s'ajoutait en entier au suivi de caméra (Asha : 2,4° à un passage) ; il y est réduit comme les autres mouvements spontanés. Test ajouté, qui joue la discussion.

## Paupières

La couleur de peau est photographiée yeux ouverts : l'ombre du pli y est peinte, et restait en bande sombre sur la paupière close. Un éclaircissement calculé d'avance pour chaque sommet la raccorde à l'arcade, et le relief peint s'atténue au même endroit. Ni texture, ni attribut ajouté.

« Creux » : profondeur de la bande sombre à l'écran, de 0 (aucune) à 1. Critère : ne pas s'aggraver au-delà de 0,08.

| Visage | Avant | Après | |
|---|---|---|---|
| Ada | 0,38 | 0,25 | validé |
| Lani | 0,28 | 0,13 | validé |
| Tuya | 0,24 | 0,21 | validé, gain faible |
| Visage de départ | 0,14 | 0,08 | validé |
| Aera | 0,07 | 0,01 | validé |
| Aoi | 0,01 | 0,01 | validé, rien à corriger |
| Zuri | 0,23 | 0,37 | **en échec**, laissé de côté |
| Vivian | 0,05 | 0,10 | **en échec**, laissé de côté |
| Asha | 0,14 | 0,14 | **en échec** de justesse, laissé de côté |

- **Pourquoi** : sur Zuri, quatre réglages de l'éclaircissement laissent le creux entre 0,33 et 0,38. Une fois la couleur dépliée, il reste celui de la lumière sur la forme du modèle, qui demanderait de retoucher la forme et non la couleur.
- **Asha** passait à une mesure (0,17 → 0,15) et échouait à la suivante. Le passage favorable n'est pas retenu.
- Ces trois visages gardent leur image d'origine, et le panneau le dit.
- Le critère du creux avait été retiré un moment du pilote pendant la mise au point, puis remis. Tous les chiffres ci-dessus sont jugés avec lui.

Œil ouvert, l'option ne change **aucun pixel** ; coupée, elle rend l'image d'origine à l'identique (écart 0, neuf visages).

## Contrôles

| Contrôle | État |
|---|---|
| Regard, neuf visages | validé |
| Paupières, six visages, et image inchangée sur les trois autres | validé |
| Calcul de la peinture sur CPU (`?paint=cpu`), Ada | validé |
| Types, lint, format, validateurs | validé |
| Recette complète | validé après correction : 35 verts sur 37 au premier passage, les deux échecs sont expliqués ci-dessous et repassent au vert. Le contrôle rapide et 14 contrôles touchés ont été relancés après la dernière modification |
| Budget de téléchargement | validé, 8 passages sur 8 : 675 Ko au départ, 1 777 Ko au total, 29 ou 30 pipelines, 3 ou 4 inutilisés (maximum 4) |
| Coût GPU, gros plan 1080p, œil clos | validé : +0,03 ms, critère 0,3 ms (charge du Mac 3,3 au départ, 4,7 à la fin) |
| Avis sur l'image | non exécuté, à donner par l'utilisateur |
| Vrai téléphone | non exécuté |

### Deux contrôles qui se trompaient

- **Peau réduite** : le navigateur ne retient que 250 fichiers dans son journal. Les modules du serveur de développement en chassaient ceux que le contrôle cherchait. Le journal est agrandi, les critères sont inchangés.
- **Budget de pipelines** : il échouait une fois sur deux, **y compris sur la version déjà en ligne** (3 passages sur 6). Le « vert » annoncé avec OP-21 tenait donc en partie à la chance. Le banc attendait un état qui retombe pendant la préparation d'une zone, alors que le pinceau accepte déjà l'appui. Il lit maintenant l'état publié par le studio, à chaque création de pipeline. Seuils inchangés ; 8 sur 8 avant et après ce lot. À surveiller : les pipelines inutilisés atteignent parfois le maximum de 4.

## Relancer

- Après un nouvel export de visage : `uv run --no-project --with numpy --with pillow python scripts/prepare-lid-fold.py`, puis les deux pilotes.
- `scripts/eye-contact-drive.mjs`, `scripts/lid-fold-drive.mjs` (`FACES=…`), `scripts/lid-fold-cost.mjs` (charge sous 4).

## Retour arrière

Laisser les deux options éteintes suffit. Pour retirer les paupières d'un seul visage : supprimer son `lid-fold.json` et l'inscrire dans `LEFT_OUT` (script de préparation, pilote et test).
