import { useEffect, useRef, useState } from 'react';
import type { StudioSnapshot } from './studio';

type Phase = Pick<StudioSnapshot, 'ready' | 'interactive' | 'preparingShaders' | 'error'> & {
  startupDone: boolean;
  /** Le pinceau a été prêt au moins une fois depuis la fin du démarrage (une ouverture d'étude peut suivre le démarrage). */
  brushReady: boolean;
};
/**
 * studio-announcer-v1 (lot 6) : régions vivantes persistantes pour les états du studio. Les messages visuels de la scène
 * apparaissent et disparaissent, ce que les lecteurs d'écran annoncent mal ; ces deux régions restent dans le document.
 * Polie : visage affiché, pinceau prêt, préparation puis fin d'une préparation du rendu. Assertive : rendu interrompu
 * (GPU refusé ou perdu). Les enregistrements, imports et exports passent par le bandeau d'état, déjà vivant.
 */
export function studioAnnouncement(previous: Phase, next: Phase): { polite?: string; assertive?: string } {
  if (next.error && next.error !== previous.error) return { assertive: `Le rendu est interrompu. ${next.error}` };
  if (next.error) return {};
  if (next.ready && !previous.ready)
    return { polite: 'Visage affiché. Le pinceau se prépare ; vous pouvez déjà choisir une étape et une teinte.' };
  if (next.brushReady && !previous.brushReady) return { polite: 'Pinceau prêt : vous pouvez peindre.' };
  if (!next.brushReady) return {};
  if (next.preparingShaders && !previous.preparingShaders) return { polite: 'Préparation du rendu…' };
  if (!next.preparingShaders && previous.preparingShaders) return { polite: 'Rendu prêt.' };
  return {};
}
export function StudioAnnouncer({ snapshot, startupDone }: { snapshot: StudioSnapshot; startupDone: boolean }) {
  const [messages, setMessages] = useState({ polite: '', assertive: '' });
  const previous = useRef<Phase>({
    ready: false,
    interactive: false,
    preparingShaders: false,
    error: null,
    startupDone: false,
    brushReady: false,
  });
  const { ready, interactive, preparingShaders, error } = snapshot;
  useEffect(() => {
    const next = {
      ready,
      interactive,
      preparingShaders: !!preparingShaders,
      error,
      startupDone,
      brushReady: previous.current.brushReady || (startupDone && interactive),
    };
    const message = studioAnnouncement(previous.current, next);
    previous.current = next;
    if (message.polite) setMessages(current => ({ ...current, polite: message.polite! }));
    if (message.assertive) setMessages(current => ({ ...current, assertive: message.assertive! }));
  }, [ready, interactive, preparingShaders, error, startupDone]);
  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="studio-announcer">
        {messages.polite}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {messages.assertive}
      </div>
    </>
  );
}
