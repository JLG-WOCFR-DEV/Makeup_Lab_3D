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

/** Illustrations pédagogiques générées, jamais des captures du résultat du Studio. */
export const STYLE_REFERENCES: Record<string, { src: string; alt: string }> = {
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
    alt: 'Euphoria Larmes pailletées (inspiration Rue) : teint naturel frais, larmes dorées scintillantes et cristaux sous les yeux, bouche brillante.',
  },
  'euphoria-neon-liner': {
    src: euphoriaNeonLiner,
    alt: 'Euphoria Liner graphique (inspiration Jules) : fard pastel lumineux, double liner graphique étiré et trait flottant néon, bouche glossy.',
  },
  'euphoria-rhinestone-cat': {
    src: euphoriaRhinestoneCat,
    alt: 'Euphoria Cat-eye & éclats (inspiration Maddy) : teint sculpté, dégradé prune fumé étiré, liner noir dramatique, strass cristal et lèvres dessinées.',
  },
  'euphoria-chrome-pearls': {
    src: euphoriaChromePearls,
    alt: 'Euphoria Nuit nacrée (inspiration Cassie) : teint poupée lumineux, blush rosé haut, halo or-rose nacré, perles autour des yeux et cils wispy.',
  },
};
