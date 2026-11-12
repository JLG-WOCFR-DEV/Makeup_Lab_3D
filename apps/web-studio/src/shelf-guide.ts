import { BRUSH_CELL, KIT_CELL, SHELF_CELLS } from './shelf-categories';

/**
 * shelf-guide-v1 : à quoi sert chaque rayon de l'étagère, affiché au survol ou au focus de son titre.
 * Texte d'aide uniquement : hors look, hors projet, sans effet sur les produits ni sur les solveurs.
 */
export interface ShelfGuide { purpose: string; where: string; when: string; tip: string }
export const SHELF_GUIDE: Record<string, ShelfGuide> = {
  complexion: {
    purpose: 'Unifie la couleur de la peau et masque rougeurs, cernes et imperfections.',
    where: 'Tout le visage et le cou ; l’anticernes sous les yeux, le correcteur sur les zones à neutraliser.',
    when: 'En premier, avant toute couleur.',
    tip: 'Posez peu de matière, puis estompez du centre du visage vers l’extérieur.',
  },
  powders: {
    purpose: 'Fixe le teint, matifie les brillances et sculpte le visage par l’ombre et la lumière.',
    where: 'Poudre sur la zone T ; bronzer et contour sous les pommettes ; highlighter sur le haut des pommettes et l’arête du nez.',
    when: 'Après le teint, avant ou après le blush.',
    tip: 'Une poudre se pose sur un teint sec : laissez sécher les produits crème avant.',
  },
  blush: {
    purpose: 'Redonne de la couleur aux joues et donne bonne mine.',
    where: 'Sur le bombé des pommettes, étiré vers les tempes.',
    when: 'Après le teint et les poudres de sculpture.',
    tip: 'Le blush crème se fond dans la peau ; le blush poudre se superpose en couches fines.',
  },
  eyes: {
    purpose: 'Colore et structure les paupières ; le liner souligne le contour de l’œil.',
    where: 'Paupière mobile, creux de paupière, coins interne et externe ; liner au ras des cils.',
    when: 'Après le teint, avant le mascara.',
    tip: 'Commencez par la teinte la plus claire et gardez la plus foncée pour le coin externe.',
  },
  brows: {
    purpose: 'Dessine, densifie et fixe les sourcils, qui encadrent le regard.',
    where: 'Dans la ligne des sourcils uniquement.',
    when: 'Avec les yeux, avant le mascara.',
    tip: 'Le crayon comble les trous par petits traits ; le gel se brosse dans le sens du poil.',
  },
  mascara: {
    purpose: 'Allonge, épaissit et fonce les cils pour ouvrir le regard.',
    where: 'Sur les cils du haut, puis plus légèrement sur ceux du bas.',
    when: 'En dernier sur les yeux, une fois les fards posés.',
    tip: 'Partez de la racine et remontez vers la pointe ; une seconde couche se pose avant que la première sèche.',
  },
  lashes: {
    purpose: 'Remplacent ou complètent les cils du haut pour un regard plus intense.',
    where: 'Sur la rangée de cils supérieure.',
    when: 'Après les fards, à la place ou en complément du mascara.',
    tip: 'Choisissez un style, puis ajustez longueur et courbure dans les réglages des cils.',
  },
  lipstick: {
    purpose: 'Colore les lèvres, du fini mat au fini satiné.',
    where: 'Lèvres supérieure et inférieure, sans dépasser le contour.',
    when: 'À la fin, après le teint et les yeux.',
    tip: 'Posez la couleur au centre des lèvres, puis étirez vers les commissures.',
  },
  gloss: {
    purpose: 'Hydrate et fait briller les lèvres ; le crayon contour en fixe la forme.',
    where: 'Baume et gloss sur les lèvres ; crayon sur leur bord.',
    when: 'Le baume avant le rouge, le gloss par-dessus, le contour avant la couleur.',
    tip: 'Un gloss transparent au centre de la lèvre inférieure donne du volume.',
  },
  [BRUSH_CELL]: {
    purpose: 'Chaque pinceau dépose et fond la matière à sa façon : large et doux, ou fin et précis.',
    where: 'Selon le produit choisi : l’étagère propose le pinceau conseillé.',
    when: 'À tout moment ; changez de pinceau quand vous changez de zone ou de texture.',
    tip: 'Un gros pinceau pour le teint et les joues, un petit pour les paupières et les détails.',
  },
  [KIT_CELL]: {
    purpose: 'Regroupe les produits de l’étude en cours, prêts à être repris.',
    where: 'Chaque produit garde ses zones du visage.',
    when: 'À tout moment pour changer de produit sans parcourir les rayons.',
    tip: 'Ajoutez un produit depuis un rayon : il rejoint la trousse.',
  },
};
/** Une ligne pour l'infobulle native du rail, où la place manque. */
export const shelfGuideLine = (id: string) => { const cell = SHELF_CELLS.find(candidate => candidate.id === id), guide = SHELF_GUIDE[id]; return cell && guide ? `${cell.label} — ${guide.purpose}` : cell?.label ?? ''; };
