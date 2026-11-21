import { useEffect, useRef } from 'react';
import { Trash2, X } from 'lucide-react';

/**
 * Avertissement avant d'effacer tous les gestes de l'étude. Effacer vide aussi l'historique : l'action ne
 * s'annule pas. Dialogue modal natif ; Échap, la croix, le fond ou « Garder mon maquillage » le ferment.
 */
export function ResetDialog({ strokes, onConfirm, onClose }: { strokes: number; onConfirm: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), keep = useRef<HTMLButtonElement>(null);
  // Pas de close() au nettoyage : son événement asynchrone rouvrirait puis fermerait le dialogue sous StrictMode.
  // Le choix sûr reçoit le focus après showModal(), qui sinon le donne à la croix.
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); keep.current?.focus(); }, []);
  const what = strokes === 1 ? 'Le geste de cette étude sera effacé' : `Les ${strokes} gestes de cette étude seront effacés`;
  return <dialog ref={dialog} className="reset-dialog" aria-labelledby="reset-title" aria-describedby="reset-text" onClose={onClose}
    onKeyDown={event => event.stopPropagation()} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="reset-heading"><h3 id="reset-title">Tout effacer ?</h3>
      <button type="button" className="icon-button" aria-label="Fermer" onClick={onClose}><X size={17} /></button></div>
    <p id="reset-text">{what}, sur tout le visage. <strong>Cette action ne peut pas être annulée</strong>, ni avec Annuler ni avec Rétablir.</p>
    <p className="microcopy">Les produits de la trousse, le visage, les cheveux et les réglages de rendu sont conservés. Un fichier déjà enregistré ou exporté reste disponible.</p>
    <div className="reset-actions">
      <button ref={keep} type="button" className="secondary-button" onClick={onClose}>Garder mon maquillage</button>
      <button type="button" className="danger-button" onClick={onConfirm}><Trash2 size={16} />Tout effacer</button>
    </div>
  </dialog>;
}
