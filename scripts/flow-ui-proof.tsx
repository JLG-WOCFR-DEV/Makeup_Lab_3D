import { useEffect, useRef, useState } from 'react';
import { Studio, INITIAL_SNAPSHOT, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { SimulationControls } from '../apps/web-studio/src/SimulationControls';
import { flowStudioFixture } from './flow-studio-proof';
import '../apps/web-studio/src/style.css';
export function FlowUIProof() {
  const host = useRef<HTMLDivElement>(null),
    atlas = useRef<HTMLCanvasElement>(null),
    instance = useRef<Studio | null>(null);
  const [snapshot, setSnapshot] = useState<StudioSnapshot>(INITIAL_SNAPSHOT),
    [status, setStatus] = useState('Initialisation…');
  const [events, setEvents] = useState<unknown>([]);
  const inspect = () => {
    const look = instance.current?.exportLook();
    setEvents(look?.schemaVersion === '0.4.0' ? look.simulation.flowEvents : []);
  };
  const operate = async (work: () => Promise<void>) => {
    try {
      await work();
      inspect();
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
        tool: 'orbit',
        productId: 'gloss-clear',
        radius: 0.012,
        pressure: 0.7,
        before: false,
        view: 'material',
        lighting: 'raking',
        hairStyle: 'none',
      },
      setSnapshot,
    );
    instance.current = studio;
    void studio.init().then(async () => {
      await studio.load(flowStudioFixture());
      studio.view('lips');
      setStatus('Étude v0.3 chargée, six gestes, 10 s ; étalement désactivé.');
    });
    return () => {
      studio.dispose();
      instance.current = null;
    };
  }, []);
  return (
    <main className="flow-ui-proof">
      <header>
        <h1>Contrôle des commandes de matière</h1>
        <p>Étude synthétique isolée · aucune sauvegarde de l’étude courante</p>
      </header>
      <div className="proof-grid">
        <aside>
          <SimulationControls
            ready={snapshot.ready && !snapshot.busy}
            snapshot={snapshot}
            onToggle={() => {
              instance.current?.toggleSimulation();
              inspect();
            }}
            onAdvance={() => {
              void operate(() => instance.current!.advanceSimulation(30));
            }}
            onFlow={enabled => {
              void operate(() => instance.current!.setSurfaceFlow(enabled));
            }}
          />
          <p role="status">{status}</p>
          <pre id="report">
            {JSON.stringify(
              {
                ready: snapshot.ready,
                busy: snapshot.busy,
                error: snapshot.error,
                strokes: snapshot.strokes,
                tick: snapshot.simulationTick,
                flow: snapshot.surfaceFlowEnabled,
                playing: snapshot.simulationPlaying,
                events,
              },
              null,
              2,
            )}
          </pre>
        </aside>
        <div id="stage" ref={host} />
      </div>
      <canvas hidden width="1024" height="1024" ref={atlas} />
    </main>
  );
}
