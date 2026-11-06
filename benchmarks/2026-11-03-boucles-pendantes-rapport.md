# Grandes créoles et boucles pendantes — 3 novembre 2026

Le studio propose trois modèles supplémentaires sur les six lobes : **Grande créole**, **Pendante · goutte**, **Pendante · barrette**. Les 19 emplacements possèdent maintenant leur propre groupe **Modèle / Métal / Taille** dans **Le rendu → Bijoux**. Argenté, or jaune, or rose et titane noir restent disponibles ; la taille individuelle va de 60 à 150 %, par pas de 5 %.

## Données et compatibilité

`face-jewelry-v2` ajoute `individual`, une table d’apparences par emplacement. Les champs `metal` et `size` restent les valeurs héritées pour les emplacements non personnalisés ; leurs bornes historiques ne changent pas. Le normaliseur copie seulement les identifiants connus, filtre les métaux/types et borne les nombres finis. Un retrait ou un changement de modèle conserve l’apparence de cet emplacement.

La préférence `makeup-lab.jewelry.v2` est prioritaire. En son absence, la préférence v1 est lue et normalisée en mémoire : mêmes types, même métal, même taille et mêmes attaches. Une nouvelle écriture ne touche jamais la clé v1. Les bijoux restent indépendants du MakeupLook, des champs de peinture et du fichier `.makeup`.

`jewelry-dials.ts` crée les groupes imbriqués. `RenderDials.tsx` lit désormais les chemins de profondeur variable pour synchroniser les contrôles. L’ordre de `.render-settings`, les autres réglages et l’absence de persistance DialKit restent inchangés.

## Géométrie et suivi

`ear-jewelry-v1` dans `jewelry-earrings.ts` est additif : les générateurs et coefficients des anciens bijoux sont conservés. La grande créole a un rayon de 14 mm et un fil de rayon 0,75 mm, soit 29,5 mm de diamètre extérieur à 100 %. La goutte est une boucle de métal arrondie suspendue à une petite attache ; la barrette utilise deux anneaux de liaison et une tige à bouts arrondis. Leur longueur nominale est d’environ 22 mm.

Les attaches restent les UV0 natifs des lobes, résolus séparément sur chaque GLB. Position et orientation suivent la peau réellement déformée. La taille choisie reste constante pendant la morphologie et les sommets du métal restent immuables. Les pendantes sont rigides : pas de balancement physique, de simulation d’articulation ou de collision dynamique avec les cheveux, la peau ou d’autres bijoux.

Le contrôleur réutilise au plus quatre matériaux PBR immuables, un par métal. Changer la finition réaffecte le matériau du seul bijou concerné ; changer sa taille modifie uniquement son échelle. Les matériaux du cache sont libérés une seule fois avec l’avatar. Les géométries remplacées restent libérées immédiatement. Le picking conserve l’exclusion du maquillage et les trous des anneaux.

## Vérifications

- **183 tests bijoux réussis**, sur les neuf visages : les onze paramètres historiques et les quatre paramètres détaillés de forme présents dans le workspace, aux deux extrêmes ; réajout sur forme modifiée, retour exact au neutre, géométrie/UV/indices préservés, variantes, indépendance des matériaux/tailles, migration et nettoyage des ressources.
- **Build TypeScript/Vite réussi.** Le warning de taille du bundle reste présent. La suite complète n’a pas été relancée pour ce lot.
- **WebGPU compute, CPU/WebGPU et CPU/WebGL2 réussis** : 19 bijoux sur chaque visage, champs et look inchangés, annulation/retrait/restauration pixel-identiques, tailles 60/150 %, métal indépendant, vues des deux oreilles avant/après morphologie et rendu avec cheveux/sourcils.
- **Interface isolée** : ancienne préférence synthétique or/90 % lue correctement ; gauche changée en grande créole argentée/95 %, droite conservée en puce or/90 %. Ces valeurs survivent au rechargement puis au retrait/réajout. Sur mobile 375 px, largeur du document 360 px avec scrollbar, aucun débordement ; sliders 44 px, boutons de modèle 51,94 px. La droite peut passer en barrette sans modifier la gauche. Aucun enregistrement de l’étude courante.
- **React Doctor local** : 0 erreur, 11 avertissements sur les modules existants/concurrents ; aucun dans les modules bijoux. Aucun appel à l’API de score.
- **Revue indépendante : `ship`**, limitée aux sept captures 3D, au code et aux données de l’extension. L’aspect de l’UI a été inspecté dans CUA par l’agent principal ; la revue indépendante ne dispose pas de captures UI persistantes.

Preuves : `2026-11-03-boucles-pendantes-mesures.json`, `output/jewelry-earrings-2026-11-03/`, `output/jewelry-earrings-tests.log`. La combinaison de démonstration utilise 19 576 triangles. Ses tableaux géométriques représentent 621 792 octets sur WebGPU et 504 336 sur WebGL2, du fait du type d’indices après préparation du renderer ; ce ne sont pas des mesures de VRAM.

Les preuves sont figées via `build-jewelry-proof.mjs` (`?earrings&audit&sink=…`, puis `&paint=cpu` ou `&backend=webgl`). `build-jewelry-ui-proof.mjs` construit une copie du studio sur une origine locale distincte, avec une préférence v1 synthétique et une horloge de rendu utilisable lorsque le panneau est masqué. Les assets source et l’étude enregistrée du studio principal restent préservés.
