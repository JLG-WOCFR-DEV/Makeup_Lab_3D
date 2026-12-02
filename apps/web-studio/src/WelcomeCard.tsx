import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { BookOpen, Droplet, FolderOpen, X } from 'lucide-react';
import type { WelcomeChoice } from './welcome-preferences';
import './welcome.css';

const LIBRARY = 'makeup-lab-look-library';
/**
 * Un look de la galerie ou un brouillon existe-t-il ? La base n'est ouverte que si le navigateur la connaît déjà :
 * l'accueil ne crée jamais la galerie, et ne lit ni n'écrit l'étude courante.
 */
async function hasLibraryLooks() {
  try {
    if (
      typeof indexedDB.databases === 'function' &&
      !(await indexedDB.databases()).some(database => database.name === LIBRARY)
    )
      return false;
    const { listLibraryLooks } = await import('./look-library-storage');
    return (await listLibraryLooks()).length > 0;
  } catch {
    return false;
  }
}

interface Props {
  onGuide?: () => void;
  /** Une étude enregistrée a été rouverte au démarrage : elle est déjà à l'écran. */
  restoredStudy: boolean;
  onChoose: (choice: WelcomeChoice, library: boolean) => void;
}
/**
 * welcome-v1 : accueil léger, jamais modal. Le studio continue de se préparer derrière ; la carte ne couvre pas le
 * centre du visage et n'arrête aucun geste. Trois entrées : un style, le maquillage libre, la reprise d'un look.
 */
export default function WelcomeCard({ restoredStudy, onChoose, onGuide }: Props) {
  const title = useId();
  const [library, setLibrary] = useState(false);
  useEffect(() => {
    let live = true;
    // Après la première image : la lecture de la galerie ne retarde pas le visage.
    const timer = setTimeout(() => {
      void hasLibraryLooks().then(found => {
        if (live) setLibrary(found);
      });
    }, 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  const resume = library || restoredStudy;
  const escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      onChoose('closed', library);
    }
  };
  return (
    <section className="welcome-card" role="region" aria-labelledby={title} onKeyDown={escape}>
      <button
        type="button"
        className="welcome-close"
        aria-label="Fermer l’accueil"
        title="Fermer l’accueil"
        onClick={() => onChoose('closed', library)}
      >
        <X size={18} aria-hidden="true" />
      </button>
      <h2 id={title}>Bienvenue dans l’atelier</h2>
      <p>Le visage se prépare derrière. Par où voulez-vous commencer ? Tout reste modifiable ensuite.</p>
      <div className="welcome-choices">
        <button type="button" onClick={() => onChoose('style', library)}>
          <BookOpen size={20} aria-hidden="true" />
          <span>
            <strong>Partir d’un style</strong>
            <small>Six looks expliqués, à refaire vous-même.</small>
          </span>
        </button>
        <button type="button" onClick={() => onChoose('free', library)}>
          <Droplet size={20} aria-hidden="true" />
          <span>
            <strong>Maquillage libre</strong>
            <small>Commencer par le teint, produit par produit.</small>
          </span>
        </button>
        {resume && (
          <button type="button" onClick={() => onChoose('resume', library)}>
            <FolderOpen size={20} aria-hidden="true" />
            <span>
              <strong>Reprendre mon look</strong>
              <small>
                {library ? 'Ouvrir Mes looks et le brouillon enregistré.' : 'Votre étude enregistrée est déjà ouverte.'}
              </small>
            </span>
          </button>
        )}
      </div>
      {onGuide && (
        <button className="text-button" onClick={onGuide}>
          Ouvrir le Guide
        </button>
      )}
      <p className="welcome-note">Le bouton Accueil, en haut, rouvre ce choix.</p>
    </section>
  );
}
