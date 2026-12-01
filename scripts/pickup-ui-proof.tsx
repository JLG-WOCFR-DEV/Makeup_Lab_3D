import { useEffect, useRef, useState } from 'react';
import { Studio, INITIAL_SNAPSHOT, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { BlenderSupply } from '../apps/web-studio/src/BlenderSupply';
import { createFilmLook } from '../packages/domain/src';
import { pickupFixture } from './pickup-qualification';
import '../apps/web-studio/src/style.css';
export function PickupUIProof() {
  const host = useRef<HTMLDivElement>(null),
    atlas = useRef<HTMLCanvasElement>(null),
    instance = useRef<Studio | null>(null);
  const [snapshot, setSnapshot] = useState<StudioSnapshot>(INITIAL_SNAPSHOT),
    [status, setStatus] = useState('Initialisation…');
  const [points, setPoints] = useState<{ label: string; x: number; y: number }[]>([]);
  const operate = async (work: () => Promise<void>) => {
    try {
      await work();
      setStatus('Opération terminée.');
    } catch (error) {
      setStatus(String(error));
    }
  };
  useEffect(() => {
    const studio = new Studio(
      host.current!,
      atlas.current!,
      {
        tool: 'smudge',
        productId: 'blush-rose',
        radius: 0.035,
        pressure: 0.8,
        before: false,
        view: 'material',
        lighting: 'softbox',
        hairStyle: 'none',
      },
      setSnapshot,
    );
    instance.current = studio;
    void studio
      .init()
      .then(async () => {
        const look = createFilmLook();
        look.strokes = pickupFixture().strokes;
        await studio.load(look);
        studio.view('front');
        const update = () => {
          const rect = host.current?.getBoundingClientRect();
          if (!rect) return;
          setPoints(
            [
              ['Début prélèvement', 0.7],
              ['Fin prélèvement', 0.78],
              ['Début redépôt', 0.23],
              ['Fin redépôt', 0.31],
            ].map(([label, u]) => {
              const p = studio.screenPoint({ u: Number(u), v: 0.48 });
              if (!p) throw new Error('Repère de geste absent.');
              return { label: String(label), x: p.x - rect.left, y: p.y - rect.top };
            }),
          );
        };
        requestAnimationFrame(update);
        setStatus('v0.3 chargée. Glisser entre les repères de prélèvement, puis entre ceux de redépôt.');
      })
      .catch(error => setStatus(String(error)));
    return () => {
      studio.dispose();
      instance.current = null;
    };
  }, []);
  const look = instance.current?.exportLook();
  return (
    <main className="pickup-ui-proof">
      <header>
        <h1>Un estompeur qui retient la matière</h1>
        <p>Étude synthétique isolée · glisser sur la joue, puis sur l’autre joue · aucune écriture IndexedDB</p>
      </header>
      <div className="proof-grid">
        <aside>
          <BlenderSupply
            ready={snapshot.ready && !snapshot.busy}
            reserve={snapshot.blenderReserve}
            onClean={() => {
              void operate(() => instance.current!.cleanBlender());
            }}
          />
          <div className="proof-history">
            <button
              className="secondary-button"
              disabled={!snapshot.canUndo || snapshot.busy}
              onClick={() => {
                void operate(() => instance.current!.undo());
              }}
            >
              Annuler
            </button>
            <button
              className="secondary-button"
              disabled={!snapshot.canRedo || snapshot.busy}
              onClick={() => {
                void operate(() => instance.current!.redo());
              }}
            >
              Rétablir
            </button>
          </div>
          <p role="status">{status}</p>
          <pre id="report">
            {JSON.stringify(
              {
                ready: snapshot.ready,
                busy: snapshot.busy,
                error: snapshot.error,
                backend: snapshot.paintingBackend,
                strokes: snapshot.strokes,
                schema: look?.schemaVersion,
                carried: snapshot.blenderReserve,
                removed: snapshot.blenderRemoved,
                cleans: look?.schemaVersion === '0.5.0' ? look.toolCleanEvents.length : 0,
              },
              null,
              2,
            )}
          </pre>
        </aside>
        <div className="proof-stage">
          <div ref={host} className="proof-canvas" />
          {points.map(point => (
            <span
              key={point.label}
              className="proof-point"
              aria-label={point.label}
              style={{ left: point.x, top: point.y }}
            />
          ))}
        </div>
      </div>
      <canvas hidden width="1024" height="1024" ref={atlas} />
    </main>
  );
}
