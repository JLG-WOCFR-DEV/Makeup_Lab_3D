# Boucles d'oreilles : suspension par la gravité — 21 novembre 2026

Demande de l'utilisateur : les boucles d'oreilles doivent tomber en respectant la gravité.

## Défaut (mesuré)

Le corps des pendantes s'oriente dans le repère de l'attache (`upright`) : la verticale projetée dans le plan tangent du lobe. Le pendule `jewelry-pendulum-v4` n'oscille que de 0,044 rad (2,5°) autour de cette pose. La pendante suivait donc l'inclinaison du lobe au lieu de pendre. Pour la poire, dont le centre de masse n'est pas sous l'attache dans son repère, l'écart était encore plus grand. Enfin, `jewelry-contact-v3` préférait une pose plus inclinée qui laisse le bijou osciller à une pose presque verticale mais amortie.

Mesure : angle entre la direction attache → centre de masse surfacique et la verticale du monde, après 5 s de simulation, sur cinq visages et les deux lobes.

| Pendante | v4 moyenne / max | v5 moyenne / max |
| --- | ---: | ---: |
| Goutte | 21,6° / 28,1° | 19,4° / 25,2° |
| Barrette | 17,7° / 25,8° | 6,8° / 11,1° |
| Chaîne de perles | 16,7° / 25,7° | 0° / 0° |
| Poire | 57,4° / 64° | 41,6° / 47,7° |

## Correction : `jewelry-pendulum-v5` et `jewelry-contact-v4`

- `pendantCentre()` calcule le centre de masse surfacique de la pendante. `gravityRest()` donne la plus petite rotation qui l'amène sous l'attache, selon la verticale du monde vue depuis la monture. L'équilibre est recalculé à chaque mise à jour de pose : morphologie, taille, ou tête tournée.
- Seules les pendantes articulées pendent. Les corps rigides (fleur, croisé…) restent fixés au lobe.
- `jewelry-contact-v4` essaie d'abord l'équilibre, puis les plus petites inclinaisons autour de lui, dans l'ordre croissant. La pose retenue est affinée par dichotomie (7 pas) avec l'enveloppe statique, entre deux paliers. Le balancement garde ensuite la plus grande liberté qui passe, ou le couloir directionnel v3. Si aucune pose proche de la verticale ne dégage la peau, la recherche v3 reprend à l'identique, recherches contrainte et racines comprises.
- Le pendule reçoit la gravité du monde exprimée dans la racine native, et non plus une verticale supposée dans le repère local. Il oscille autour de la pose retenue.
- Les constantes du pendule, la butée de 2,5°, les sondes, les marges, les attaches et le dégagement des racines sont inchangés. Le tri v3 reste disponible (`JEWELRY_CONTACT_V3`).

## Ce qui reste incliné, et pourquoi

- **Goutte** (environ 19°) : à la verticale exacte, son corps traverse le lobe. L'affinage trouve l'inclinaison minimale qui dégage la peau : elle repose contre le lobe.
- **Poire** (environ 42°) : son corps large bute contre la peau, d'où l'inclinaison restante. Elle est néanmoins nettement plus basse qu'en v4, où elle était soulevée presque à l'horizontale (captures de profil).
- **Anneau d'attache** : rigide par conception, il suit toujours le lobe.

## Preuves

- `tests/jewelry-gravity.test.ts` porte sur la chaîne de perles, sur MakeupNeutral. Le lobe est incliné de plus de 10°, mais la pendante pend à moins de 1° de la verticale. Tête penchée de 20°, elle ne s'écarte que de l'inclinaison qui dégage la peau, moins de 8°. Elle retrouve moins de 1° au retour.
- `tests/jewelry-import.test.ts` : tête penchée de 0,5 rad, la pendante articulée garde son orientation monde à 0,25 rad près, alors que le corps rigide suit la tête. Sur ce plan infini, la pendante peut rester immobile à l'équilibre : sa petite impulsion de départ pousse vers le côté bloqué.
- Les tests de bijoux, de contacts, de racines, de cheveux, de bijoux visibles et de physique passent tous (430), sans aucun seuil relâché.
- Captures avant/après dans le vrai studio (`scripts/earring-gravity-capture.mjs`, `output/earring-gravity-2026-11-21/`).

## Limites

- Ce n'est pas une simulation de contact avec frottement : la pose de repos est la plus petite inclinaison admissible sur une grille affinée, et non un équilibre de forces calibré.
- La tête du MetaHuman ne tourne pas dans le studio. L'équilibre suit la racine de l'avatar et les déformations, ce que le test vérifie en tournant la racine.
