# Trois coiffures pour MakeupNeutral — 24 octobre 2026

Le panneau **Le rendu → Coiffure**, visible avec le MetaHuman, propose **Carré court**, **Mi-long souple**, **Chignon**, et **Sans cheveux**. Le carré est le défaut lorsqu’aucun choix n’est mémorisé. Le cadrage MetaHuman laisse davantage de place au sommet de la tête. La préférence utilise uniquement `makeup-lab-hair-v1` dans localStorage : elle ne fait pas partie du format portable `MakeupLook` ou `.makeup`.

## Géométrie et provenance

- Coiffures procédurales locales dans `apps/web-studio/src/avatar-hair.ts`, sans achat, téléchargement de coiffure ni requête Epic.
- Le profil d’appui est dérivé du GLB MakeupNeutral déjà présent, sous sa licence MetaHuman existante. `scripts/prepare-hair-profile.mjs` effectue 2 145 raycasts locaux et écrit `hair-profile.json`, qui conserve le nom, le SHA256 et la référence de licence du GLB source. Les fichiers Epic d’origine ne sont pas modifiés.
- Les volumes et mèches suivent le crâne ; une texture de fibres et un relief léger habillent un matériau opaque. Les ressources de la coiffure précédente sont libérées à chaque changement.
- Carré et mi-long : 51 712 triangles ajoutés chacun ; chignon : 59 904. Ces comptes ne sont ni une mesure de VRAM ni un benchmark de performance.
- Les cheveux sont des surfaces distinctes : un rayon qui touche un cheveu ne produit pas d’UV de maquillage. UV0 peau, UV1 canonique et solveurs restent inchangés. Le canonique demeure sans coiffure.

## Contrôles

Le harness `scripts/hair-proof.html` instancie un Studio séparé avec vingt gestes synthétiques, sans lire ni écrire l’étude courante. Pour les trois coiffures et « Sans cheveux », il compare le JSON du look et les SHA256 des buffers Float32 scalaire et matière, de face et sous les deux vues ¾. Il vérifie aussi l’aller-retour canonique/MetaHuman. La comparaison est exacte **à l’intérieur de chaque backend**, pas entre GPU et CPU.

- WebGPU compute : réussi, `2026-10-24-hair-gpu.json`.
- CPU sur WebGL2 : réussi, `2026-10-24-hair-webgl.json`.
- CPU sur WebGPU : réussi, `2026-10-24-hair-cpu.json`.
- Le test sur le vrai GLB vérifie les quatre régions accessibles de face, le rejet d’un rayon sur les cheveux, le retrait des anciennes coiffures et la conservation exacte des deux canaux UV.
- L’interface ouverte conserve les 32 gestes restaurés. Aucun enregistrement de l’étude n’a été déclenché par cette intervention.
- Build TypeScript/Vite réussi. Les 56 tests passent avec `npm test -- --maxWorkers=1`. Un premier passage simultané avec les essais navigateur avait dépassé les 5 secondes du test d’archivage ; aucun seuil de test n’a été augmenté. React Doctor : 92/100, avertissement existant de complexité dans `App.tsx` ; le menu interactif post-analyse a été fermé via Portly.
- Après le dernier ajustement de volume autour des oreilles : build, cinq tests du vrai avatar et parcours WebGPU compute rejoués avec succès. Les trois captures finales sont `output/playwright/hair-{bob,waves,bun}.png` ; l’interface et ses choix sont dans `output/playwright/studio-coiffures.png`.

## Limites

Ces coiffures sont des volumes 3D simplifiés, sans simulation, transparence de fibres, shader capillaire dédié ni groom Unreal. Elles améliorent le contexte visuel du maquillage mais ne constituent pas une intégration de cheveux photoréalistes. Le profil est spécifique à MakeupNeutral ; un autre avatar nécessite son propre ajustement. Le P0 reste en cours.
