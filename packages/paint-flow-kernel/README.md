# Noyau d’étalement des films

Le noyau WASM accélère les pas actifs de `surface-flow-v1` pour `PaintAtlas`. TypeScript calcule le coefficient de transport, la part initiale du véhicule et le facteur de séchage. Rust applique les flux gauche, droite, haut, bas dans le même ordre en Float64, puis arrondit les quatre canaux au Float32 à chaque pas. Le registre de matière reste le quatrième canal. Les intervalles en séchage analytique continuent d’utiliser leur formule TypeScript.

Le module charge sa mémoire au premier pas actif. L’adaptateur copie la tuile et une cellule de halo depuis les tableaux du Studio. Le masque et le halo restent en lecture seule. La copie de retour intervient après la réussite de tous les pas du lot. Les couches sont indépendantes et peuvent donc avancer chacune jusqu’à la fin du même intervalle. Si le module est indisponible ou échoue, l’atlas applique les mêmes pas avec `flowGrid`. La mémoire de travail, partagée par contexte JavaScript, est bornée à une fenêtre de 1 024² cellules plus la mémoire statique du module. Elle est incluse dans l’estimation de mémoire CPU du Studio.

## Reconstruction et tests

Utiliser la cible Rust locale `wasm32-unknown-unknown`, puis lancer sous Portly `node scripts/build-paint-flow-kernel.mjs`. Le fichier TypeScript généré porte l’empreinte de la source Rust et permet de construire le Studio sans Rust installé.

Les tests `paint-flow-kernel.test.ts` et `flow.test.ts` comparent les bits des champs, y compris les décalages de tuiles, les frontières du masque et le refus de WebAssembly. Le banc `scripts/lot27-flow-drive.mjs` compare le même checkpoint Soft glam dans les deux moteurs CPU et calcule les empreintes des trois buffers portables. [Rapport de qualification](../../benchmarks/2026-12-02-lot27-etale-wasm.md)
