import { useEffect, useRef, useState } from 'react';
import type { CosmeticProduct } from '../../../packages/domain/src';
import { SHELF_CELLS } from './shelf-categories';
import { ShelfScene, type ShelfRect } from './shelf-scene';

interface Props {
  products: readonly CosmeticProduct[];
  activeCell?: string;
  returnTo?: string | null;
  onOpen: (id: string) => void;
}
export default function ShelfView({ products, activeCell, returnTo, onOpen }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const [rects, setRects] = useState<ShelfRect[] | null>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let scene: ShelfScene | undefined;
    const fail = () => {
      setRects(null);
      setFailed(true);
    };
    try {
      scene = new ShelfScene(host.current!, products, setRects, fail);
    } catch {
      fail();
    }
    return () => scene?.dispose();
  }, [products]);
  const placed = !!rects || failed;
  useEffect(() => {
    const button = returnButton.current;
    if (placed && button && document.activeElement === button.closest('.shelf-panel'))
      button.focus({ preventScroll: true });
  }, [placed, returnTo]);
  return (
    <div className="shelf-view">
      <div className="shelf-canvas" ref={host} />
      {/* Sans WebGL, les mêmes boutons restent une grille simple. */}
      <div
        className={`shelf-cells${rects ? ' is-placed' : failed ? ' is-plain' : ' is-loading'}`}
        role="group"
        aria-label="Rayons de l’étagère"
      >
        {SHELF_CELLS.map((cell, i) => (
          <button
            key={cell.id}
            ref={cell.id === returnTo ? returnButton : undefined}
            className="shelf-cell"
            aria-current={cell.id === activeCell ? 'true' : undefined}
            style={rects?.[i] ?? { gridColumn: `${cell.column + 1} / span ${cell.span}`, gridRow: cell.row + 1 }}
            onClick={() => onOpen(cell.id)}
          >
            <span>{cell.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
