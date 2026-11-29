# Lot 5.4 — Préférences locales du studio

Les 17 modules restants utilisent maintenant la lecture et l’écriture communes de `preference-store.ts`. Le décompte couvre aussi les tutoriels et les réglages d’interface. Les clés, valeurs de repli et formats JSON restent ceux des modules propriétaires. Pour les bijoux, la clé v1 est lue uniquement en l’absence de la clé v2. Une valeur v2 corrompue rend les bijoux par défaut. Le test de régression couvre ces trois cas.

Un inventaire des accès dans les fichiers TypeScript et TSX du studio ne retrouve `localStorage` que dans le lecteur commun, le commentaire du registre de clés et la persistance des études.

TypeScript passe. Dans Chrome headless avec WebGPU, le même look Soft glam est rendu sur le bundle v31 puis sur le bundle migré. L’écart maximal est de 0/255 sur 495 444 pixels pour chacune des vues Face et Yeux. Deux lectures indépendantes de la référence donnent le même résultat. Le banc utilise un profil vierge.

Résultats locaux du banc : `output/2026-11-29-preferences/pixels/ecarts.json`.

Le premier passage élargi a dépassé les délais de tests ou de préparation dans trois fichiers. Les 316 tests de ces fichiers (bijoux, animation des cheveux et assistance au geste) passent ensuite en série avec les délais de test et de préparation réglés à 120 secondes en ligne de commande. La configuration du dépôt conserve ses délais ordinaires.
