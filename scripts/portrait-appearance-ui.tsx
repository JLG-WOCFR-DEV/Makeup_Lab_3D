import { createElement, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Studio, INITIAL_SNAPSHOT, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { FaceEditor } from '../apps/web-studio/src/FaceEditor';
import { RenderDials } from '../apps/web-studio/src/RenderDials';
import { portraitAppearancePatch, rememberPortraitAppearance } from '../apps/web-studio/src/portrait-appearance';
import { applyPortrait, rememberPortraitSelection } from '../apps/web-studio/src/portrait-selection';
import { FaceGallery } from '../apps/web-studio/src/FaceGallery';
import '../apps/web-studio/src/style.css';
const initial: StudioOptions = {
  tool: 'orbit',
  productId: 'blush-rose',
  radius: 0.03,
  pressure: 0.6,
  before: false,
  view: 'material',
  lighting: 'softbox',
  hairStyle: 'none',
  hairMotion: false,
  brows: 'natural',
  eyeColor: 'blue',
};
function PortraitUI() {
  const host = useRef<HTMLDivElement>(null),
    atlas = useRef<HTMLCanvasElement>(null),
    instance = useRef<Studio | null>(null);
  const [snapshot, setSnapshot] = useState<StudioSnapshot>(INITIAL_SNAPSHOT),
    [options, setOptions] = useState(initial);
  const [notice, setNotice] = useState('Choisissez un portrait.');
  useEffect(() => {
    const studio = new Studio(host.current!, atlas.current!, initial, setSnapshot);
    instance.current = studio;
    void studio.init();
    return () => {
      studio.dispose();
      instance.current = null;
    };
  }, []);
  useEffect(() => {
    instance.current?.setOptions(options);
  }, [options]);
  const patchOptions = (patch: Partial<StudioOptions>) => setOptions(previous => ({ ...previous, ...patch }));
  const appearance = (id: string) => {
    if (!instance.current?.diagnostics().interactive) return;
    const patch = portraitAppearancePatch(id, options);
    if (!patch) return;
    rememberPortraitAppearance(patch);
    patchOptions(patch);
  };
  const choose = async (id: string) => {
    const studio = instance.current;
    if (!studio) return;
    setNotice('Préparation du portrait…');
    try {
      const selection = await applyPortrait(studio, id, () => options);
      if (instance.current !== studio) return;
      rememberPortraitSelection(selection);
      patchOptions(selection.patch);
      setNotice('Portrait appliqué.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <main className="portrait-proof">
      <h1>Portraits · apparence associée</h1>
      <p>Étude isolée sans lecture ni écriture IndexedDB.</p>
      <div className="portrait-proof-grid">
        <aside>
          <p role="status">{notice}</p>
          <FaceGallery
            ready={snapshot.interactive}
            face={snapshot.metahumanFace}
            onChange={face => {
              void instance.current?.switchAvatar('metahuman', face).then(error => {
                if (!error) patchOptions({ metahumanFace: face });
              });
            }}
          />
          <FaceEditor
            ready={snapshot.interactive}
            profile={snapshot.faceProfile}
            canUndo={snapshot.canUndoFace}
            canRedo={snapshot.canRedoFace}
            onChange={(p, preview) => instance.current?.setFaceProfile(p, preview)}
            onCommit={() => instance.current?.commitFaceEdit()}
            onUndo={() => instance.current?.undoFace()}
            onRedo={() => instance.current?.redoFace()}
            onPortraitAppearance={appearance}
            onPortraitChange={id => {
              void choose(id);
            }}
            portraitContext={snapshot}
          />
          <details>
            <summary>Le rendu</summary>
            <RenderDials
              ready={snapshot.interactive}
              options={options}
              snapshot={snapshot}
              patchOptions={patchOptions}
              captureLightingPreviews={request => instance.current!.captureLightingPreviews(request)}
            />
          </details>
        </aside>
        <div className="portrait-stage" ref={host} />
      </div>
      <pre id="report">
        {JSON.stringify(
          {
            ready: snapshot.interactive,
            avatar: snapshot.avatar,
            base: snapshot.metahumanFace,
            hair: snapshot.hairShown,
            hairLoading: snapshot.hairLoading,
            hairError: snapshot.hairError,
            brows: snapshot.browStyle,
            browLoading: snapshot.browLoading,
            browError: snapshot.browError,
            eyeColor: snapshot.eyeColor,
            options,
            profile: snapshot.faceProfile,
            error: snapshot.error,
          },
          null,
          2,
        )}
      </pre>
      <canvas ref={atlas} hidden width="1024" height="1024" />
    </main>
  );
}
createRoot(document.getElementById('root')!).render(createElement(PortraitUI));
