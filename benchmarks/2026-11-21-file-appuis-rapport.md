# File des appuis, relecture des fibres et libération des passes — 21 novembre 2026

Corrections des défauts A1, A3 et A4 relevés par la revue Astra du 21 novembre (`BILAN_ROADMAP_2026-11-21.md`, § 6). Aucun format, solveur, constante versionnée ni shader n'est modifié.

## A1 — appuis distincts pendant l'allocation d'un calque

**Cause.** Pendant `layerJob`, la file gardait seulement l'événement, l'intersection et l'heure. Un second appui avançait `press` et `strokeStart`. La fin et l'annulation ne passaient pas par la file. À la libération, tous les échantillons étaient rejoués sous l'appui et les options *courants*.

**Correction** (`studio.ts`, `HeldPointerEvent`, `hold()`, `holdEnd()`, `releaseLayerJob()`). Chaque échantillon retenu garde son appui, son origine temporelle et la référence des options du moment, qui sont remplacées en bloc et jamais mutées. La fin d'un appui est rejouée à sa place. Un `pointercancel` ou l'arrivée d'un second doigt retirent de la file les échantillons de cet appui. Si un échantillon rejoué demande un autre calque, le reste attend dans l'ordre. L'appui en cours retrouve ensuite ses valeurs.

**Preuves.**
- `tests/studio-held-samples.test.ts` couvre deux appuis avec des teintes différentes, l'annulation et l'échec d'allocation.
- `scripts/held-press-drive.mjs`, dans le vrai studio sur WebGPU avec un profil vierge, sert par Portly. Deux clics courts sur la joue tombent pendant la réservation déclenchée au survol, qui est encore en cours après les deux appuis.
  - Avant correction : un geste couvre 0,31 en u, ce qui forme un trait reliant les deux clics.
  - Après correction : deux gestes de 2 échantillons chacun, avec une étendue maximale de 0,008.

## A3 — pellicule des fibres sous simulation active

**Cause.** Une relecture n'était appliquée que si `coatingRevision` n'avait pas bougé depuis son départ. Pendant une simulation active, chaque pas incrémente cette révision : les relectures pouvaient toutes être rejetées jusqu'à la pause.

**Correction** (`inspectGPU`). Une lecture achevée est acceptée dans l'ordre (`inspectedCoatingRevision < révision lue`) si la révision est inchangée ou si le journal est le même objet avec le même nombre de gestes. Seul le temps a alors avancé. Un undo, un import ou un nouveau geste rejette la lecture, comme avant. La lecture suivante est demandée normalement.

**Non mesuré.** Aucun banc navigateur dédié n'a encore été construit pour ce cas.

## A4 — passes de base non libérées

`StudioLighting.dispose()` libère maintenant `basePasses` (prépasse, beauté sans AO, beauté avec AO). Ces passes sont distinctes des passes cheveux, donc aucune n'est libérée deux fois. La mémoire récupérée n'a pas été mesurée.

## Test d'éclairage

Le fixture de `tests/studio-render-frame.test.ts` fournit les deux chaînes. Il vérifie aussi que chaque présentation passe par la chaîne de sa configuration AO, en plus des trois présentations FRAME existantes.

## Suite

- Typage OK.
- Tests ciblés : 4 sur 4.
- Suite complète : 1 782 tests sur 1 788 passent. Les 6 échecs sont des dépassements des 5 s dans les tests de bijoux et dans `layer-allocation`, sous une charge de 4,5 avec une autre session de tests en parallèle. Rejoués avec `--testTimeout=60000` en diagnostic (Portly `tmp_bc0c8dd2`), ces 5 fichiers donnent 315 tests sur 315, sans modification de la configuration.
