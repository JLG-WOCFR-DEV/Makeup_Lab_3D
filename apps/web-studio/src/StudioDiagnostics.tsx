import { ArrowDownToLine, Check, Timer, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { StudioReadings } from './studio-readings';
import { IconButton } from './controls';
interface Props {
  readings: StudioReadings;
  onClose: () => void;
  onExport: () => void;
  /** Essai de dix minutes sur cet appareil ; absent tant que le studio n'est pas prêt. */
  onTrial?: () => void;
}
export function StudioDiagnostics({ readings, onClose, onExport, onTrial }: Props) {
  const snapshot = useSyncExternalStore(readings.subscribe, readings.read);
  return (
    <section id="diagnostics" className="diagnostics-panel" aria-label="Diagnostics du prototype">
      <div className="section-heading">
        <h2>Diagnostics réels</h2>
        <IconButton label="Fermer les diagnostics" onClick={onClose}>
          <X size={17} />
        </IconButton>
      </div>
      <dl>
        <dt>Rendu actif</dt>
        <dd>{snapshot.backend}</dd>
        <dt>Adaptateur</dt>
        <dd>{snapshot.adapter}</dd>
        <dt>Calcul GPU</dt>
        <dd>
          {snapshot.compute.status === 'passed' ? (
            <>
              <Check size={14} /> Vérifié
            </>
          ) : snapshot.compute.status === 'failed' ? (
            'Échec du test'
          ) : (
            'Indisponible'
          )}
        </dd>
        <dt>Preuve</dt>
        <dd>{snapshot.compute.detail}</dd>
        <dt>Peinture</dt>
        <dd>
          {snapshot.paintingBackend === 'WebGPU compute'
            ? 'Calcul WebGPU · état sur GPU'
            : 'Référence CPU expérimentale'}
        </dd>
        <dt>Cadence médiane</dt>
        <dd>{snapshot.renderIdle ? 'Au repos' : `${snapshot.fps.toFixed(1)} FPS`}</dd>
        <dt>Frame P95</dt>
        <dd>{snapshot.p95FrameMs.toFixed(2)} ms</dd>
        <dt>Frame P99 / maximum</dt>
        <dd>
          {(snapshot.p99FrameMs ?? 0).toFixed(2)} / {(snapshot.maxFrameMs ?? 0).toFixed(2)} ms
        </dd>
        <dt>Préparation du dépôt CPU</dt>
        <dd>{snapshot.lastPaintMs.toFixed(2)} ms</dd>
        <dt>Préparation du rendu CPU</dt>
        <dd>{snapshot.lastComposeMs.toFixed(2)} ms</dd>
        <dt>Buffers de peinture estimés</dt>
        <dd>{(snapshot.textureBytes / 1048576).toFixed(1)} Mio</dd>
        <dt>Visage</dt>
        <dd>
          {snapshot.avatar === 'metahuman' ? 'MetaHuman · peau' : 'Canonique'} ·{' '}
          {snapshot.triangles.toLocaleString('fr-FR')} triangles
        </dd>
        <dt>Fichiers de l’avatar</dt>
        <dd>{(snapshot.avatarBytes / 1048576).toFixed(1)} Mio</dd>
        <dt>Rendu / DPR</dt>
        <dd>
          {snapshot.resolution} / {snapshot.dpr}
        </dd>
        <dt>Pigment déposé</dt>
        <dd>{snapshot.materialTotals.pigment.toExponential(3)}</dd>
        <dt>Liant / film</dt>
        <dd>{snapshot.materialTotals.binder.toExponential(3)}</dd>
        <dt>Véhicule restant</dt>
        <dd>{snapshot.materialTotals.vehicle.toExponential(3)}</dd>
        <dt>Matière libérée</dt>
        <dd>{snapshot.materialTotals.released.toExponential(3)}</dd>
        <dt>Survol</dt>
        <dd>
          {snapshot.region}
          {snapshot.uv && ` · ${snapshot.uv.u.toFixed(3)}, ${snapshot.uv.v.toFixed(3)}`}
        </dd>
      </dl>
      <p className="microcopy">
        Cadence mesurée sur les 240 dernières frames. Les durées CPU ne mesurent pas le temps GPU ni la latence écran.
        Estimation des buffers de peinture et taille des fichiers de l’avatar, pas une mesure de VRAM totale. Champs des
        nouveaux dépôts en unités UV normalisées, sans calibration en grammes. Matière libérée = évaporation ou gomme.
        Aucun benchmark de photoréalisme ou de latence écran.
      </p>
      <button className="secondary-button" onClick={onExport}>
        <ArrowDownToLine size={16} />
        Exporter les mesures
      </button>
      <button className="secondary-button" onClick={onTrial} disabled={!onTrial}>
        <Timer size={16} />
        Essai de dix minutes
      </button>
    </section>
  );
}
export default StudioDiagnostics;
