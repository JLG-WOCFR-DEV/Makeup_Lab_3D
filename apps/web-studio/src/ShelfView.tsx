import { useEffect, useRef, useState } from 'react';
import type { CosmeticProduct } from '../../../packages/domain/src';
import { SHELF_CELLS } from './shelf-categories';
import { ShelfScene, type ShelfRect } from './shelf-scene';
import { ShelfGuideCard } from './ShelfGuide';
import { SHELF_COLUMNS, SHELF_ROWS } from './shelf-categories';

interface Props { products: readonly CosmeticProduct[]; activeCell?: string; onOpen: (id: string) => void }
export default function ShelfView({ products, activeCell, onOpen }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [rects, setRects] = useState<ShelfRect[] | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    let scene: ShelfScene | undefined;
    const fail = () => { setRects(null); setFailed(true); };
    try { scene = new ShelfScene(host.current!, products, setRects, fail); } catch { fail(); }
    return () => scene?.dispose();
  }, [products]);
  return <div className="shelf-view">
    <div className="shelf-canvas" ref={host} />
    {/* Sans WebGL, les mêmes boutons restent une grille simple. */}
    <div className={`shelf-cells${rects ? ' is-placed' : failed ? ' is-plain' : ' is-loading'}`} role="group" aria-label="Rayons de l’étagère">{SHELF_CELLS.map((cell, i) => <button key={cell.id} className="shelf-cell has-shelf-guide" aria-label={cell.label} aria-describedby={`shelf-guide-${cell.id}`} aria-current={cell.id === activeCell ? 'true' : undefined} style={rects?.[i] ?? { gridColumn: `${cell.column + 1} / span ${cell.span}`, gridRow: cell.row + 1 }} onClick={() => onOpen(cell.id)}><span>{cell.label}</span><ShelfGuideCard id={`shelf-guide-${cell.id}`} cell={cell.id} label={cell.label} align={cell.column + cell.span === SHELF_COLUMNS && cell.span === 1 ? 'end' : 'start'} side={cell.row === SHELF_ROWS - 1 ? 'above' : 'below'} /></button>)}</div>
  </div>;
}
