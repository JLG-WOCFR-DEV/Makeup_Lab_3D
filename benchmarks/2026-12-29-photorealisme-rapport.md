# Pistes de photoréalisme · 29 décembre 2026

Ajout de cinq propositions [à la feuille de route](../ROADMAP_2026-12-25.md#photoréalisme). L'ordre des travaux reste inchangé. Le plafond commun de 0,8 ms est une cible proposée.

## Points de départ vérifiés dans le code

- **OP-32** — Dans [litGlitter](../apps/web-studio/src/makeup-fx-overlay.ts), la lampe et le décor sont calculés séparément. Le test de profondeur du halo vérifie ce que voit la caméra. Il ne dit pas si le nez cache la lampe.
- **OP-33** — Le [matériau de peau](../apps/web-studio/src/skin-shading.ts) calcule déjà le relief des pores et reçoit la quantité de poudre.
- **OP-34** — Le [matériau des yeux](../apps/web-studio/src/eye-shading.ts) lit la pupille dans la texture après réfraction. Son rayon ne suit pas l'éclairage.
- **OP-35** — La [translucidité](../apps/web-studio/src/skin-translucency.ts) repose sur la courbure au repos. Il reste à vérifier si le maillage permet de mesurer l'épaisseur des oreilles.
- **OP-36** — Les [dents](../apps/web-studio/src/avatar-surface.ts) ont une rugosité uniforme de 0,4. Vérifier d'abord si l'on peut isoler l'émail des gencives.

**Validé** — Relecture des propositions, des identifiants et des liens locaux. **Non exécuté** — Rendu, mesures GPU et essai à l'aveugle. Aucun changement du studio.

**Retour arrière** — Retirer le renvoi sous l'ordre d'exécution, la section « Photoréalisme » et ce rapport.
