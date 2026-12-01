import { Redo2, RotateCcw, Undo2 } from 'lucide-react';
import {
  ALL_FACE_CONTROLS,
  faceParameter,
  neutralFaceProfile,
  withFaceParameter,
  type FaceProfile,
} from '../../../packages/domain/src/face-profile';
import { FACE_PRESETS, applyFacePreset, selectedFacePreset } from '../../../packages/domain/src/face-presets';
import { FACE_PORTRAITS, facePortrait, selectedFacePortrait } from '../../../packages/domain/src/face-portraits';
import { IconButton } from './controls';
import { portraitAppearance } from './portrait-appearance';
import { portraitBase, selectedStudioPortrait } from './portrait-selection';
import { metaHumanFaceLabel } from './metahuman-faces';
import type { StudioSnapshot } from './studio-types';

interface Props {
  ready: boolean;
  profile: FaceProfile;
  canUndo: boolean;
  canRedo: boolean;
  onChange: (profile: FaceProfile, preview?: boolean) => void;
  onCommit: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onPortraitAppearance?: (id: string) => void;
  onPortraitChange?: (id: string) => void;
  portraitContext?: Pick<StudioSnapshot, 'avatar' | 'metahumanFace'>;
}
export function FaceEditor({
  ready,
  profile,
  canUndo,
  canRedo,
  onChange,
  onCommit,
  onUndo,
  onRedo,
  onPortraitAppearance,
  onPortraitChange,
  portraitContext,
}: Props) {
  const changed = ALL_FACE_CONTROLS.some(({ id }) => faceParameter(profile, id) !== 0);
  const portrait = portraitContext ? selectedStudioPortrait(profile, portraitContext) : selectedFacePortrait(profile);
  const appearance = onPortraitAppearance ? portraitAppearance(portrait) : null;
  const base = onPortraitChange ? portraitBase(portrait) : null;
  const controlGroup = (group: string) => (
    <fieldset key={group} disabled={!ready}>
      <legend>{group}</legend>
      {ALL_FACE_CONTROLS.filter(control => control.group === group).map(({ id, label }) => (
        <div className="face-control" key={id}>
          <label className="range-label" htmlFor={`face-${id}`}>
            <span>
              {id === 'faceWidth'
                ? 'Largeur du visage · avant'
                : id === 'faceLength'
                  ? 'Longueur du visage · avant'
                  : label}
            </span>
            <output htmlFor={`face-${id}`}>{Math.round(faceParameter(profile, id) * 100)}</output>
          </label>
          <input
            id={`face-${id}`}
            type="range"
            min="-1"
            max="1"
            step=".01"
            value={faceParameter(profile, id)}
            aria-describedby="face-shape-help"
            aria-valuetext={
              faceParameter(profile, id) === 0 ? 'Neutre' : `${Math.round(faceParameter(profile, id) * 100)}`
            }
            onChange={event => onChange(withFaceParameter(profile, id, Number(event.target.value)), true)}
            onPointerUp={onCommit}
            onPointerCancel={onCommit}
            onKeyUp={onCommit}
            onBlur={onCommit}
          />
        </div>
      ))}
    </fieldset>
  );
  return (
    <details className="face-editor">
      <summary>Modifier le visage</summary>
      <p className="microcopy" id="face-shape-help">
        La tête entière agit aussi sur le crâne arrière et la coiffure. Les traits affinent l’avant du visage ; le
        maquillage suit la peau.
      </p>
      <fieldset disabled={!ready}>
        <legend>Portraits</legend>
        <div className="face-preset">
          <label htmlFor="face-portrait">Préréglage complet</label>
          <select
            id="face-portrait"
            value={portrait}
            onChange={event => {
              if (onPortraitChange) {
                onPortraitChange(event.target.value);
                return;
              }
              onCommit();
              onChange(event.target.value === 'neutral' ? neutralFaceProfile() : facePortrait(event.target.value));
              onPortraitAppearance?.(event.target.value);
            }}
          >
            <option value="custom" disabled>
              Personnalisé
            </option>
            <option value="neutral">Forme d’origine</option>
            {FACE_PORTRAITS.map(preset => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </div>
        <p className="microcopy">
          {FACE_PORTRAITS.find(preset => preset.id === portrait)?.description ??
            'Choisissez un portrait puis ajustez chaque trait.'}{' '}
          {base ? `Personnage de départ : ${metaHumanFaceLabel(base)}.` : 'Un portrait remplace les réglages de forme.'}
        </p>
        {onPortraitChange && (
          <p className="microcopy">
            Élise, Clara, Maëlle, Inès et Sydney ont un personnage de départ associé. Leur sélection applique aussi la
            coiffure, les sourcils et les yeux. Le maquillage suit le nouveau visage.
          </p>
        )}
        {appearance && (
          <>
            <p className="microcopy">
              {appearance.description} Ces détails restent ajustables dans « Le rendu » et sont mémorisés séparément de
              la forme du projet.
            </p>
            <button
              className="secondary-button portrait-appearance-apply"
              type="button"
              onClick={() => onPortraitAppearance?.(portrait)}
            >
              Réappliquer l’apparence associée
            </button>
          </>
        )}
      </fieldset>
      {controlGroup('Tête entière')}
      <p className="microcopy">
        Le contour règle le visage et l’ensemble du crâne. Combinez-le avec les yeux, le nez et la bouche, puis affinez
        les proportions de tête si besoin.
      </p>
      {(['Visage', 'Yeux', 'Nez', 'Bouche'] as const).map(group => (
        <fieldset key={group} disabled={!ready}>
          <legend>{group}</legend>
          {FACE_PRESETS.filter(category => category.group === group).map(category => (
            <div className="face-preset" key={category.id}>
              <label htmlFor={`shape-${category.id}`}>{category.label}</label>
              <select
                id={`shape-${category.id}`}
                value={selectedFacePreset(profile, category)}
                onChange={event => {
                  onCommit();
                  onChange(applyFacePreset(profile, category.id, event.target.value));
                }}
              >
                <option value="custom" disabled>
                  Personnalisé
                </option>
                {category.choices.map(choice => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </fieldset>
      ))}
      <details className="face-fine-controls">
        <summary>Ajuster finement</summary>
        {['Visage', 'Yeux', 'Nez', 'Bouche'].map(controlGroup)}
      </details>
      <div className="face-history">
        <IconButton label="Annuler la forme" disabled={!ready || !canUndo} onClick={onUndo}>
          <Undo2 size={16} />
        </IconButton>
        <IconButton label="Rétablir la forme" disabled={!ready || !canRedo} onClick={onRedo}>
          <Redo2 size={16} />
        </IconButton>
        <button
          className="secondary-button"
          disabled={!ready || !changed}
          onClick={() => onChange(neutralFaceProfile())}
        >
          <RotateCcw size={14} />
          Visage neutre
        </button>
      </div>
      <p className="microcopy">
        Formes symétriques enregistrées dans .makeup ; personnage et apparence mémorisés dans ce navigateur. Sculpture
        locale expérimentale, sans modification du rig MetaHuman.
      </p>
    </details>
  );
}
