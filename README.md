<!-- readme-explicatif-fr -->

# Makeup Lab 3D · Tester une apparence en mouvement

Composer et comparer des apparences 3D autour du maquillage, du regard, des cheveux, des bijoux et de l’éclairage.

*Version documentée sur la branche `main`, révision `873c98bd`.*

![Visuel du style Clean Girl dans le catalogue](docs/readme/01-apercu.webp)

*Visuel du style Clean Girl dans le catalogue* [Source](https://github.com/JLG-WOCFR-DEV/Makeup_Lab_3D/blob/873c98bd7d23c244ddea57b0dbb31c2f91282375/apps/web-studio/src/assets/styles/clean-girl.webp)

## L’idée centrale

Observer une modification à lumière ou cadrage constant permet de séparer ce qui vient du matériau, du volume des fibres et du mouvement des accessoires.

## Suivre le code

- [`apps/web-studio/src/fiber-geometry.ts`](https://github.com/JLG-WOCFR-DEV/Makeup_Lab_3D/blob/873c98bd7d23c244ddea57b0dbb31c2f91282375/apps/web-studio/src/fiber-geometry.ts)
- [`apps/web-studio/src/brow-material.ts`](https://github.com/JLG-WOCFR-DEV/Makeup_Lab_3D/blob/873c98bd7d23c244ddea57b0dbb31c2f91282375/apps/web-studio/src/brow-material.ts)
- [`apps/web-studio/src/jewelry-physics.ts`](https://github.com/JLG-WOCFR-DEV/Makeup_Lab_3D/blob/873c98bd7d23c244ddea57b0dbb31c2f91282375/apps/web-studio/src/jewelry-physics.ts)
- [`02_DOSSIER_TECHNIQUE/README.md`](https://github.com/JLG-WOCFR-DEV/Makeup_Lab_3D/blob/873c98bd7d23c244ddea57b0dbb31c2f91282375/02_DOSSIER_TECHNIQUE/README.md)

## Stack technique

Studio web TypeScript et React, pipeline de préparation 3D, intégrations Blender et MetaHuman documentées.

## Essayer

Fixer le cadrage et la lumière, exporter deux variantes, puis changer seulement l’éclairage. Les reflets et l’occlusion révèlent ce qui vient du relief et de la matière.

## Pour aller plus loin

- [Guide d’origine](README-GUIDE.md)
- [Tutoriel Nodevember de yapitw, modèle éditorial](https://github.com/yapitw/nodevember/blob/main/2026/day02-furniture-v3-corner/tutorial/README.md)
