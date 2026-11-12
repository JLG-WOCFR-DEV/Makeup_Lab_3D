import { SHELF_GUIDE } from './shelf-guide';

/** Fiche d'un rayon : montrée par CSS au survol ou au focus de l'élément `.has-shelf-guide` qui la contient. */
export function ShelfGuideCard({ id, cell, label, align = 'start', side = 'below' }: { id: string; cell: string; label: string; align?: 'start' | 'end'; side?: 'below' | 'above' }) {
  const guide = SHELF_GUIDE[cell];
  if (!guide) return null;
  return <span id={id} role="tooltip" className={`shelf-guide is-${align} is-${side}`}>
    <strong>{label}</strong>
    <span>{guide.purpose}</span>
    <span className="shelf-guide-facts">
      <span><b>Où</b>{guide.where}</span>
      <span><b>Quand</b>{guide.when}</span>
      <span><b>Astuce</b>{guide.tip}</span>
    </span>
  </span>;
}
