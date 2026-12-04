import { useEffect, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import type { LayerClearTarget } from './LayersPanel';

/**
 * Avertissement avant d'effacer tous les gestes de l'étude. Effacer vide aussi l'historique : l'action ne
 * s'annule pas. Dialogue modal natif ; Échap, la croix, le fond ou « Garder mon maquillage » le ferment.
 */
export function ResetDialog({
  strokes,
  target,
  onConfirm,
  onClose,
}: {
  strokes: number;
  target?: LayerClearTarget;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    keep = useRef<HTMLButtonElement>(null),
    opener = useRef<Element | null>(null);
  // Pas de close() au nettoyage : son événement asynchrone rouvrirait puis fermerait le dialogue sous StrictMode.
  // Le choix sûr reçoit le focus après showModal(), qui sinon le donne à la croix.
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
    }
    keep.current?.focus();
  }, []);
  // Fermer d'abord le dialogue natif : tant qu'il est modal, la page est inerte et ne peut pas reprendre le focus.
  // Son événement close appelle ensuite `finish`, qui rend le focus au bouton d'ouverture et démonte le dialogue.
  const finish = () => {
    (opener.current as HTMLElement | null)?.focus?.();
    onClose();
  };
  const close = () => {
    const element = dialog.current;
    if (element?.open) element.close();
    else finish();
  };
  const what =
    strokes === 1 ? 'Le geste de cette étude sera effacé' : `Les ${strokes} gestes de cette étude seront effacés`;
  return (
    <dialog
      ref={dialog}
      className="reset-dialog"
      aria-labelledby="reset-title"
      aria-describedby="reset-text"
      onClose={finish}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="reset-heading">
        <h3 id="reset-title">
          {target ? (target.scope === 'zone' ? 'Effacer cette zone ?' : 'Effacer ce produit ?') : 'Tout effacer ?'}
        </h3>
        <button type="button" className="icon-button" aria-label="Fermer" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <p id="reset-text">
        {target ? (
          <>
            Le maquillage de <strong>{target.label}</strong> sera effacé.
          </>
        ) : (
          <>{what}, sur tout le visage.</>
        )}{' '}
        <strong>Cette action ne peut pas être annulée</strong>, ni avec Annuler ni avec Rétablir.
      </p>
      <p className="microcopy">
        {target?.scope === 'zone'
          ? 'Si un geste traverse plusieurs zones de ce produit, le rendu des zones restantes peut évoluer au rejeu.'
          : 'Les produits de la trousse, le visage, les cheveux et les réglages de rendu sont conservés.'}{' '}
        Un fichier déjà enregistré ou exporté reste disponible.
      </p>
      <div className="reset-actions">
        <button ref={keep} type="button" className="secondary-button" onClick={close}>
          Garder mon maquillage
        </button>
        <button
          type="button"
          className="danger-button"
          onClick={() => {
            if (target) close();
            onConfirm();
          }}
        >
          <Trash2 size={16} aria-hidden="true" />
          {target ? 'Effacer le maquillage' : 'Tout effacer'}
        </button>
      </div>
    </dialog>
  );
}
export default ResetDialog;
