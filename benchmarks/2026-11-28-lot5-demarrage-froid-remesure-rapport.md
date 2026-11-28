# Lot 5 — Démarrage à froid : remesure reportée (charge du Mac) — 28 novembre 2026

Demande : « continue sur les points ouverts du lot 5 », point 7. Il fallait remesurer le démarrage à froid (`scripts/load-shaders-drive.mjs`, `CACHE=cold`, protocole de `2026-11-28-demarrage-froid-rapport.md`), **seulement si la charge du Mac était inférieure à 4** au moment de mesurer.

## Relevé

Après la fin de mes propres tâches (rendus, suite de tests), les serveurs temporaires étaient au repos :

| Heure | Charge 1 / 5 / 15 min | Principaux processus |
| --- | --- | --- |
| 21:43 | 6,76 / 7,62 / 10,02 | — |
| 21:44 | 7,69 / 7,78 / 10,05 | XProtect (analyse système, 245 % puis 82 % CPU), Google Chrome (autre session) |
| 21:44 | 7,30 / 7,67 / 9,96 | Chrome 91 %, XProtect |
| 21:45 | 7,01 / 7,58 / 9,87 | XProtect, Node (autre session) |

La charge est restée entre 6,8 et 7,7, au-dessus du seuil de 4. Les processus qui chargeaient le Mac n'appartenaient pas à ce travail : analyse XProtect du système, navigateur et Node d'autres sessions.

## Décision

**Aucune mesure n'a été faite, et rien n'est conclu.** Les chiffres du 28 novembre (9,7 à 10,9 s jusqu'à « interactif », voile de 5,6 à 6,4 s sous une charge de 20 à 24) restent la dernière référence. La cible de 4 s reste ouverte.

## Pour la reprise

- Bundle figé prêt : `PERF_OUT=output/<dossier>/dist npx vite build --config scripts/perf-qualification.vite.config.mjs`, servi par `perf-static-serve.mjs` via un serveur temporaire Portly.
- Lancer `CACHE=cold ROUNDS=2 node scripts/load-shaders-drive.mjs ref=<référence 7b56093> new=<bundle>` seulement si `uptime` affiche une charge inférieure à 4. Le pilote relève lui-même la charge (`loadavg`) à chaque passage.
- Depuis la dernière mesure, le chemin de démarrage n'a changé dans aucun commit de ce lot : seulement des options désactivées par défaut, la lecture des préférences et le dialogue photo chargé à la demande. Aucune variation n'est donc attendue, mais ce n'est pas vérifié.
