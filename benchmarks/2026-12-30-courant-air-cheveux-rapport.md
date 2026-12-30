# Courant d'air dans les cheveux (30 décembre 2026)

La brise d'origine est une seule onde régulière. Le courant d'air est fait de petits tourbillons qui traversent la chevelure. Modèle `hair-breeze-v1`, éteint par défaut, pour les cartes comme pour les vraies mèches.

**Où** : réglages de rendu, mode Avancé, « Cheveux · Courant d'air ». La brise doit être active.

## D'où vient l'idée

Le lien donné, « Ink Collision » de Sabo Sugi (CodePen), est une simulation d'encre : il ne contient pas de cheveux et n'indique aucune licence. **Aucun code n'est repris.** L'idée gardée est celle d'un courant qui tourne sur lui-même et se déplace. Le calcul suit une méthode publiée : Bridson et al. 2007, « Curl-noise for procedural fluid flow ».

## Mesures, brise d'origine → courant d'air

`node scripts/hair-breeze-drive.mjs`, 40 secondes simulées par cas, mêmes guides.

| | Cheveux longs | Carré |
|---|---|---|
| Répétition du mouvement (plus bas = moins mécanique) | 0,57 → 0,27 et 0,59 → 0,25 | 0,55 → 0,19 et 0,47 → 0,15 |
| Déplacement moyen | 3,1 → 4,0 mm et 3,5 → 4,7 mm | 0,43 → 0,62 mm et 0,38 → 0,50 mm |
| Mèches voisines (1 = ensemble) | 0,84 à 0,96, toutes coupes | |
| Part du mouvement de haut en bas | 22–24 % → 31–42 %, toutes coupes | |

Première valeur en cartes, seconde en mèches.

## Contrôles

| Contrôle | État |
|---|---|
| Air sans source ni fuite, force égale à la brise d'origine (0,446 contre 0,46) | validé |
| Rien n'entre davantage dans la peau | validé |
| Éteint : formule d'origine au bit près, image identique | validé |
| Réglage gardé à l'ouverture, éteint, rallumé | validé |
| Coût sur le processeur : environ 1 ms, comparable à l'origine | relevé sous forte charge, à confirmer |
| Recette rapide | validé : 10 contrôles sur 11 au premier passage ; le onzième, le lint, relancé seul après correction du script de contrôle des cheveux |
| Autres coupes, coût GPU | non exécuté |
| Avis sur le mouvement | non exécuté : à juger dans le studio |

## Ce qui n'est pas mieux

- **Contraste entre calme et bouffées** : 3,3 à 3,8, contre 4,1 à 4,4 pour la brise d'origine. Ce critère, prévu au départ, a été retiré car l'hypothèse était fausse.
- **« Les deux côtés ne bougent plus d'un bloc »** : faux aussi sur cheveux longs, l'origine les décalait déjà. Critère retiré.

## Retour arrière

Éteindre le réglage. Pour retirer le code : `hair-breeze.ts`, `HAIR_AIR` (`hair-dynamics.ts`), `syncHairBreeze` (`studio.ts`).
