# Noyau de contacts des fibres

Accélération locale de `fiber-contact-dense-v1`, sans nouveau modèle de coiffage ni format de look. Le noyau porte seulement la projection des contacts et des longueurs. La formation des groupes et leur attraction restent dans `fiber-contact.ts`.

Les calculs sont en Float64 strict, sans fast-math ni fusion multiply-add. Les capsules, leur ordre canonique, les deux passes, les seuils, les racines et l'arrêt sur le résidu sont identiques à la référence JavaScript. Le résultat ne dépend pas d'une pose précédente : aucun warm start ni réduction du nombre de fibres.

`fiber-contact-kernel.ts` charge le module une seule fois par contexte, à la première projection. Dans le Studio, il s'agit normalement du worker de contacts. Les tableaux de travail sont alloués puis libérés à chaque calcul ; les vues JS sont recréées après un éventuel agrandissement de la mémoire. Le module ne possède aucun import réseau ou système. Son refus ou son échec laisse le solveur JavaScript disponible. Les entrées dépassant 65 535 capsules utilisent aussi ce repli, pour respecter l'encodage des paires en wasm32.

## Construction

Le fichier `apps/web-studio/src/fiber-contact-kernel.generated.ts` est livré dans le dépôt : une construction web ordinaire n'a pas besoin de Rust. Pour modifier le noyau, utiliser la chaîne Rust locale avec la cible `wasm32-unknown-unknown`, puis, via Portly :

```sh
node scripts/build-fiber-contact-kernel.mjs
```

La qualification initiale utilise Rust 1.97.1, déjà installé, et produit un module de 48 455 octets. Le fichier généré porte le SHA-256 de sa source Rust. Les fichiers intermédiaires restent sous `output/fiber-contact-kernel/` sur le volume Dev.

Les constantes physiques et numériques sont versionnées dans `FIBER_CONTACT` / `FIBER_CONTACT_DENSE`. Toute évolution de ces constantes exige de synchroniser le noyau, de le régénérer et de reprendre la comparaison bit à bit avec le chemin `solveFiberContacts(..., ..., 'reference')`. Ne jamais activer fast-math pour gagner du temps.

## Contrôles

- `tests/fiber-contact-kernel.test.ts` : égalité bit à bit et mêmes diagnostics, poses denses avec/sans mascara, segments dégénérés, refus de WebAssembly et repli JS.
- `tests/fiber-contact-dense-assets.test.ts` : distances sur les vrais tubes affichés, racines fixes, longueurs conservées, neuf visages et trois styles.
- `tests/fiber-interactions-brows.test.ts` : vrai parcours de coiffage, tenue du gel, replay et retour neutre, dont Lani.
- `scripts/fiber-interactions-proof.ts?lani` : pointeur, worker, historique, archive, forme et style dans le Studio isolé.

Le backend réellement utilisé est indiqué par `ContactReport.backend`. Les tableaux GPU de matière et les fichiers `.makeup` ne contiennent ni ce noyau ni ses buffers temporaires.
