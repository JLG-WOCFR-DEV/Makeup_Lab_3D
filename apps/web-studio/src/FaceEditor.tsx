import { Redo2, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { FACE_CONTROLS, FACE_GROUPS, FACE_PRESETS, neutralFaceProfile, withFacePreset, type FaceProfile } from '../../../packages/domain/src/face-profile';
import { IconButton } from './controls';

interface Props {
  ready: boolean; profile: FaceProfile; canUndo: boolean; canRedo: boolean;
  onChange: (profile: FaceProfile, preview?: boolean) => void; onCommit: () => void;
  onUndo: () => void; onRedo: () => void;
}
export function FaceEditor({ ready, profile, canUndo, canRedo, onChange, onCommit, onUndo, onRedo }: Props) {
  const changed = FACE_CONTROLS.some(({ id }) => profile.parameters[id] !== 0);
  return <details className="face-editor">
    <summary>Modifier le visage</summary>
    <p className="microcopy" id="face-shape-help">Ajustez la forme. Le maquillage suit la peau. Réglages symétriques, conservés dans le projet .makeup.</p>
    <fieldset className="face-presets" disabled={!ready}>
      <legend>Retouches</legend>
      <p className="microcopy" id="face-presets-help">Point de départ ajustable ensuite. Simulation visuelle, sans valeur médicale.</p>
      {/* Each preset is one shape action: undone in one step. */}
      {FACE_PRESETS.map(({ id, label }) => <button key={id} type="button" className="secondary-button" aria-describedby="face-presets-help"
        onClick={() => onChange(withFacePreset(profile, id))}><Sparkles size={14} />{label}</button>)}
    </fieldset>
    {FACE_GROUPS.map(group => <fieldset key={group} disabled={!ready}>
      <legend>{group}</legend>
      {FACE_CONTROLS.filter(control => control.group === group).map(({ id, label }) => <div className="face-control" key={id}>
        <label className="range-label" htmlFor={`face-${id}`}><span>{label}</span><output htmlFor={`face-${id}`}>{Math.round(profile.parameters[id] * 100)}</output></label>
        <input id={`face-${id}`} type="range" min="-1" max="1" step=".01" value={profile.parameters[id]}
          aria-describedby="face-shape-help" aria-valuetext={profile.parameters[id] === 0 ? 'Neutre' : `${Math.round(profile.parameters[id] * 100)}`}
          onChange={event => onChange({ ...profile, parameters: { ...profile.parameters, [id]: Number(event.target.value) } }, true)}
          onPointerUp={onCommit} onPointerCancel={onCommit} onKeyUp={onCommit} onBlur={onCommit} />
      </div>)}
    </fieldset>)}
    <div className="face-history">
      <IconButton label="Annuler la forme" disabled={!ready || !canUndo} onClick={onUndo}><Undo2 size={16} /></IconButton>
      <IconButton label="Rétablir la forme" disabled={!ready || !canRedo} onClick={onRedo}><Redo2 size={16} /></IconButton>
      <button className="secondary-button" disabled={!ready || !changed} onClick={() => onChange(neutralFaceProfile())}><RotateCcw size={14} />Visage neutre</button>
    </div>
    <p className="microcopy">Sculpture locale expérimentale. Sans modification du rig MetaHuman.</p>
  </details>;
}
