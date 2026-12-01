import { useEffect, useRef, useState } from 'react';
import { Studio, INITIAL_SNAPSHOT, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { FaceEditor } from '../apps/web-studio/src/FaceEditor';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { pickupFixture } from './pickup-qualification';
import { decodeProject, encodeProject, type MakeupProject } from '../packages/project-io/src/archive';
import '../apps/web-studio/src/style.css';
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const requireProof = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};
function equalFields(a: MakeupProject, b: MakeupProject) {
  for (const key of ['scalar', 'material'] as const)
    requireProof(
      a.checkpoint[key].every((value, i) => value === b.checkpoint[key][i]),
      'Champ modifié : ' + key,
    );
  requireProof(JSON.stringify(a.look) === JSON.stringify(b.look), 'Journal de maquillage modifié.');
}
export function FaceUIProof() {
  const host = useRef<HTMLDivElement>(null),
    atlas = useRef<HTMLCanvasElement>(null),
    instance = useRef<Studio | null>(null);
  const [snapshot, setSnapshot] = useState<StudioSnapshot>(INITIAL_SNAPSHOT),
    [proof, setProof] = useState<Record<string, unknown>>({ running: true });
  const [status, setStatus] = useState('Préparation du visage…');
  const [captures, setCaptures] = useState<{ label: string; data: string }[]>([]);
  const [testing, setTesting] = useState(true);
  const [painting, setPainting] = useState(false),
    [points, setPoints] = useState<{ x: number; y: number }[]>([]);
  useEffect(() => {
    const studio = new Studio(
      host.current!,
      atlas.current!,
      {
        tool: 'orbit',
        productId: 'blush-rose',
        radius: 0.035,
        pressure: 0.8,
        before: false,
        view: 'material',
        lighting: 'softbox',
        hairStyle: 'none',
        hairMotion: false,
      },
      setSnapshot,
    );
    instance.current = studio;
    void (async () => {
      const checks: string[] = [],
        timings: number[] = [];
      await studio.init();
      requireProof(
        studio.diagnostics().ready && !studio.diagnostics().error,
        studio.diagnostics().error ?? 'Studio indisponible.',
      );
      await studio.load(pickupFixture());
      await frame();
      const baseline = await studio.captureProject(),
        neutral = studio.screenshot();
      const profile = neutralFaceProfile();
      Object.assign(profile.parameters, {
        faceWidth: 0.65,
        jawWidth: -0.5,
        eyeSize: 0.65,
        eyeSpacing: 0.3,
        noseWidth: -0.4,
        mouthWidth: 0.55,
        lipVolume: 0.8,
      });
      const start = performance.now();
      studio.setFaceProfile(profile);
      const firstEditMs = performance.now() - start;
      const faceShapeBytes = studio.diagnostics().faceShapeBytes;
      await frame();
      const shaped = studio.screenshot();
      setCaptures([
        { label: 'Visage neutre', data: neutral },
        { label: 'Forme modifiée, même maquillage', data: shaped },
      ]);
      equalFields(baseline, await studio.captureProject());
      checks.push('La morphologie ne modifie ni le journal ni les bits des champs de maquillage');
      studio.undoFace();
      requireProof(
        JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(neutralFaceProfile()),
        'Annulation de forme incorrecte.',
      );
      studio.redoFace();
      requireProof(
        JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(profile),
        'Rétablissement incorrect.',
      );
      checks.push('Annuler et rétablir la forme sont indépendants des gestes de maquillage');
      const project = await studio.captureProject(),
        archive = await encodeProject(project),
        decoded = await decodeProject(archive);
      studio.setFaceProfile(neutralFaceProfile());
      await studio.loadProject(decoded);
      requireProof(
        JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(profile),
        'Profil perdu après import.',
      );
      equalFields(project, await studio.captureProject());
      checks.push('Archive .makeup v2 : forme restaurée, champs bit pour bit');
      const invalid = structuredClone(decoded);
      invalid.faceProfile!.parameters.eyeSize = 2;
      let refused = false;
      try {
        await studio.loadProject(invalid);
      } catch {
        refused = true;
      }
      requireProof(
        refused && JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(profile),
        'Profil invalide non atomique.',
      );
      equalFields(project, await studio.captureProject());
      checks.push('Profil invalide refusé avant toute mutation du visage ou du maquillage');
      for (let i = 0; i < 12; i++) {
        const next = structuredClone(profile);
        next.parameters.eyeSize = i / 12;
        const begin = performance.now();
        studio.setFaceProfile(next, true);
        timings.push(performance.now() - begin);
        await frame();
      }
      studio.commitFaceEdit();
      const avatar = studio.diagnostics().avatar;
      const change = await studio.switchAvatar(avatar === 'metahuman' ? 'canonical' : 'metahuman');
      requireProof(!change, change ?? '');
      requireProof(
        studio.diagnostics().faceProfile.parameters.eyeSize === 11 / 12,
        'Profil perdu en changeant de surface.',
      );
      equalFields(project, await studio.captureProject());
      const back = await studio.switchAvatar(avatar);
      requireProof(!back, back ?? '');
      checks.push('Changement de surface canonique/MetaHuman sans perte du profil ni du maquillage');
      // A v1 archive has no shape profile and restores the historical neutral.
      const old = { ...baseline };
      delete old.faceProfile;
      await studio.loadProject(await decodeProject(await encodeProject(old)));
      requireProof(
        JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(neutralFaceProfile()),
        'Ancien projet non neutre.',
      );
      equalFields(baseline, await studio.captureProject());
      checks.push('Les projets v1 restent lisibles et retrouvent leur visage neutre');
      timings.sort((a, b) => a - b);
      setProof({
        passed: true,
        checkedAt: new Date().toISOString(),
        checks,
        backend: studio.diagnostics().paintingBackend,
        rendering: studio.diagnostics().backend,
        firstEditMs,
        updateP95Ms: timings[Math.ceil(timings.length * 0.95) - 1],
        samples: timings.length,
        faceShapeBytes,
        archiveBytes: archive.length,
        cpuPaintFields: studio.diagnostics().cpuPaintFields,
        input: 'Avatar synthétique MakeupNeutral et six dépôts. Aucune écriture IndexedDB.',
        limitations:
          'Déformation locale symétrique ; pas de nouvelle identité DNA, de rig, de retouche des textures ou de sculpture libre. Mesures ponctuelles, pas un profilage 1080p.',
      });
      setStatus('Contrôles réussis. Les réglages ci-dessous sont actifs.');
    })()
      .catch(error => {
        setProof({ passed: false, error: String(error) });
        setStatus(String(error));
      })
      .finally(() => setTesting(false));
    return () => {
      studio.dispose();
      instance.current = null;
    };
  }, []);
  useEffect(() => {
    const studio = instance.current;
    if (!studio || testing || !snapshot.ready) return;
    studio.setOptions({
      tool: painting ? 'deposit' : 'orbit',
      productId: 'blush-rose',
      radius: 0.025,
      pressure: 0.6,
      before: false,
      view: 'material',
      lighting: 'softbox',
      hairStyle: 'none',
      hairMotion: false,
    });
    const rect = host.current!.getBoundingClientRect();
    setPoints(
      [0.7, 0.78].map(u => {
        const point = studio.screenPoint({ u, v: 0.48 })!;
        return { x: point.x - rect.left, y: point.y - rect.top };
      }),
    );
  }, [painting, testing, snapshot.ready, snapshot.faceProfile]);
  return (
    <main className="face-ui-proof">
      <header>
        <h1>Un visage à façonner</h1>
        <p>Morphologie locale sur MakeupNeutral · étude synthétique isolée</p>
      </header>
      <div className="face-proof-grid">
        <aside>
          <FaceEditor
            ready={snapshot.ready && !snapshot.busy && !testing}
            profile={snapshot.faceProfile}
            canUndo={snapshot.canUndoFace}
            canRedo={snapshot.canRedoFace}
            onChange={(profile, preview) => instance.current?.setFaceProfile(profile, preview)}
            onCommit={() => instance.current?.commitFaceEdit()}
            onUndo={() => instance.current?.undoFace()}
            onRedo={() => instance.current?.redoFace()}
          />
          <p role="status">{status}</p>
          <pre id="report">
            {JSON.stringify(
              {
                ready: snapshot.ready,
                busy: snapshot.busy || testing,
                error: snapshot.error,
                strokes: snapshot.strokes,
                profile: snapshot.faceProfile,
                canUndo: snapshot.canUndoFace,
                canRedo: snapshot.canRedoFace,
              },
              null,
              2,
            )}
          </pre>
          <button
            className="secondary-button"
            disabled={testing || !snapshot.ready}
            aria-pressed={painting}
            onClick={() => setPainting(value => !value)}
          >
            Déposer sur la joue
          </button>
        </aside>
        <div className="face-proof-stage">
          <div className="face-proof-canvas" ref={host} />
          {painting &&
            points.map((point, i) => (
              <span
                key={i}
                className="face-proof-point"
                aria-label={i ? 'Fin du dépôt' : 'Début du dépôt'}
                style={{ left: point.x, top: point.y }}
              />
            ))}
        </div>
      </div>
      <div className="face-proof-captures">
        {captures.map(capture => (
          <figure key={capture.label}>
            <img src={capture.data} alt={capture.label} />
            <figcaption>{capture.label}</figcaption>
          </figure>
        ))}
      </div>
      <details>
        <summary>Qualification</summary>
        <pre id="proof">{JSON.stringify(proof, null, 2)}</pre>
      </details>
      <canvas hidden width="1024" height="1024" ref={atlas} />
    </main>
  );
}
