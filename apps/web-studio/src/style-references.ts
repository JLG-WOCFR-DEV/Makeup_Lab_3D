import cleanGirl from './assets/styles/clean-girl.webp';
import smoky from './assets/styles/smoky.webp';
import oldHollywood from './assets/styles/old-hollywood.webp';
import latte from './assets/styles/latte.webp';
import softGlam from './assets/styles/soft-glam.webp';
import douyin from './assets/styles/douyin.webp';
import euphoriaGlitterTears from './assets/styles/euphoria-glitter-tears.webp';
import euphoriaNeonLiner from './assets/styles/euphoria-neon-liner.webp';
import euphoriaRhinestoneCat from './assets/styles/euphoria-rhinestone-cat.webp';
import euphoriaChromePearls from './assets/styles/euphoria-chrome-pearls.webp';
import eclatsDeVerre from './assets/styles/eclats-de-verre.webp';
import larmesDeVerre from './assets/styles/larmes-de-verre.webp';

/**
 * Références de style : illustrations générées, photos réelles sous licence libre ou captures du Studio rejouant
 * l’exemple du style ; le crédit affiché dit lequel.
 */
export const STYLE_REFERENCES: Record<string, { src: string; alt: string; credit?: string }> = {
  'clean-girl': {
    src: cleanGirl,
    alt: 'Clean girl : peau lumineuse, blush discret haut sur les joues, sourcils brossés et lèvres rosées brillantes.',
  },
  smoky: {
    src: smoky,
    alt: 'Smoky : fards charbonneux fondus autour des yeux, regard sombre et lèvres nude pour équilibrer le visage.',
  },
  'old-hollywood': {
    src: oldHollywood,
    alt: 'Old Hollywood : teint velouté, liner noir en virgule et lèvres rouges au contour précis.',
  },
  latte: {
    src: latte,
    alt: 'Latte : paupières bronze, joues réchauffées et lèvres brun nude dans une palette caramel.',
  },
  'soft-glam': {
    src: softGlam,
    alt: 'Soft glam : fards rosés et bruns estompés, contour doux et lèvres nude dessinées.',
  },
  douyin: {
    src: douyin,
    alt: 'Douyin : paupières scintillantes, cils en touffes espacées, joues roses et lèvres dégradées brillantes au centre.',
  },
  'euphoria-glitter-tears': {
    src: euphoriaGlitterTears,
    alt: 'Photo réelle : paillettes et feuilles dorées posées sous l’œil sur un fard rose, comme les larmes pailletées d’inspiration Euphoria.',
    credit: 'Photo réelle · Burst (Shopify), licence libre',
  },
  'euphoria-neon-liner': {
    src: euphoriaNeonLiner,
    alt: 'Photo réelle : traits graphiques et points néon qui brillent sous lumière noire, à la manière des liners néon d’inspiration Euphoria.',
    credit: 'Photo réelle · Lucas Pezeta, Pexels (licence Pexels)',
  },
  'euphoria-rhinestone-cat': {
    src: euphoriaRhinestoneCat,
    alt: 'Capture du Studio : exemple Cat-eye & éclats rejoué sur le visage 3D, dégradé prune fumé, liner noir étiré et strass cristal autour des yeux.',
    credit: 'Capture du Studio · exemple rejoué sur le visage 3D',
  },
  'euphoria-chrome-pearls': {
    src: euphoriaChromePearls,
    alt: 'Capture du Studio : exemple Nuit nacrée rejoué sur le visage 3D, halo or-rose nacré, perles autour des yeux et lèvres rosées.',
    credit: 'Capture du Studio · exemple rejoué sur le visage 3D',
  },
  'eclats-de-verre': {
    src: eclatsDeVerre,
    alt: 'Carte d’ambiance sans visage : fond sombre argent, rose et ambre, bokeh, paillettes, reflet irisé, arc de strass cristal et constellation dorée.',
    credit: 'Carte d’ambiance dessinée par le studio · sans visage',
  },
  'larmes-de-verre': {
    src: larmesDeVerre,
    alt: 'Capture du Studio : exemple Larmes de verre rejoué sur le visage 3D en ambiance de soirée rose, semis de paillettes holographiques sous les yeux, paupières pailletées et perles.',
    credit: 'Capture du Studio · exemple rejoué sur le visage 3D',
  },
};
