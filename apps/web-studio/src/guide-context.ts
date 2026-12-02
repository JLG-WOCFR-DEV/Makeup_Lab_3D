import { createContext } from 'react';

/** Le panneau des réglages envoie ses explications à la rubrique Tutoriel ouverte. */
export const GuideNotes = createContext<HTMLElement | null>(null);
