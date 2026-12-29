import { useEffect, useRef, useState } from 'react';
import { matchesCommandQuery } from './quick-resume';

export interface PaletteCommand {
  label: string;
  keywords?: string;
  meta?: string;
  /** Seulement une fois une recherche tapée : le catalogue noierait les commandes. */
  searchOnly?: boolean;
  run: () => void;
}

export default function CommandPalette({ commands, onClose }: { commands: PaletteCommand[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const matches = commands.filter(
    command => (!command.searchOnly || query.trim()) && matchesCommandQuery(command, query),
  );
  const run = (command: PaletteCommand) => {
    ref.current?.close();
    onClose();
    command.run();
  };
  return (
    <dialog
      ref={ref}
      className="tutorial-dialog command-palette"
      aria-label="Commandes du studio"
      onCancel={onClose}
      onKeyDown={e => e.stopPropagation()}
    >
      <label>
        Rechercher une commande
        <input
          type="search"
          autoFocus
          placeholder="Étape, teinte, fini (mat, gloss…), sous-ton (chaud, froid), pinceau…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              ref.current?.close();
              onClose();
            } else if (e.key === 'Enter' && matches[0]) {
              e.preventDefault();
              e.stopPropagation();
              run(matches[0]);
            }
          }}
        />
      </label>
      <div className="command-list">
        {matches.map(command => (
          <button type="button" className="secondary-button" key={command.label} onClick={() => run(command)}>
            <span>{command.label}</span>
            {command.meta && <small className="command-meta">{command.meta}</small>}
          </button>
        ))}
        {!matches.length && <p role="status">Aucune commande trouvée.</p>}
      </div>
      <button type="button" className="text-button" onClick={() => ref.current?.requestClose()}>
        Fermer
      </button>
    </dialog>
  );
}
