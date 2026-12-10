import { useEffect, useRef, useState } from 'react';

export default function CommandPalette({
  commands,
  onClose,
}: {
  commands: { label: string; run: () => void }[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const matches = commands.filter(command => normalize(command.label).includes(normalize(query)));
  const run = (command: (typeof commands)[number]) => {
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
          placeholder="Étape, teinte, éclairage, vue, Mode Zen…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && matches[0]) {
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
            {command.label}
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
