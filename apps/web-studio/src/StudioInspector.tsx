import { ChevronDown, Eye, EyeOff, Layers, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { ATLAS, REGION_LABELS, type MakeupLayer } from '../../../packages/domain/src';
import type { RefObject } from 'react';
import type { StudioOptions, StudioSnapshot } from './studio';
import { HAIR_STYLES, isHairStyle, rememberHair } from './avatar-hair';
import { FaceEditor } from './FaceEditor';
import type { FaceProfile } from '../../../packages/domain/src/face-profile';
import { rememberHairMotion } from './hair-motion';
import { LightingControls } from './LightingControls';
import { PIGMENT_MODEL_LABELS, rememberPigmentModel } from './pigment-preference';
import { PIGMENT_MODELS, isPigmentModel } from '../../../packages/paint-engine/src/optics';

interface Props {
  ready: boolean; options: StudioOptions; layers: MakeupLayer[]; snapshot: StudioSnapshot;
  atlasCanvas: RefObject<HTMLCanvasElement | null>;
  patchOptions: (patch: Partial<StudioOptions>) => void;
  onToggleLayer: (id: string) => void; reset: () => void;
  onAvatarChange: (id: StudioSnapshot['avatar']) => void;
  onFaceChange: (profile: FaceProfile, preview?: boolean) => void; onFaceCommit: () => void;
  onFaceUndo: () => void; onFaceRedo: () => void;
}
export function StudioInspector({ ready, options, layers, snapshot, atlasCanvas, patchOptions, onToggleLayer, onAvatarChange, onFaceChange, onFaceCommit, onFaceUndo, onFaceRedo, reset }: Props) {
  return <aside className="inspector-panel" aria-label="Rendu, atlas et calques">
        <div className="panel-heading"><SlidersHorizontal size={17} /><h2>Le rendu</h2></div>
        <div className="render-settings">
        <label className="select-label" htmlFor="avatar">Visage</label><div className="select-wrap"><select id="avatar" value={snapshot.avatar} disabled={!ready} onChange={e => onAvatarChange(e.target.value as StudioSnapshot['avatar'])}><option value="canonical">Canonique · étude</option><option value="metahuman">MetaHuman · peau</option></select><ChevronDown size={14} /></div>
        {snapshot.avatar === 'metahuman' && <><label className="select-label" htmlFor="hairstyle">Coiffure</label><div className="select-wrap"><select id="hairstyle" value={options.hairStyle ?? 'bob'} disabled={!ready} onChange={e => {
          const style = e.target.value; if (!isHairStyle(style)) return;
          rememberHair(style); patchOptions({ hairStyle: style });
        }}>{HAIR_STYLES.map(style => <option key={style.id} value={style.id}>{style.label}</option>)}</select><ChevronDown size={14} /></div>
        <label className="skin-details-toggle"><input type="checkbox" checked={snapshot.hairMotionEnabled} disabled={!ready || options.hairStyle === 'none'} onChange={e => {
          rememberHairMotion(e.target.checked); patchOptions({ hairMotion: e.target.checked });
        }} /><span>Animer les mèches<small>Mouvement léger des pointes</small></span></label></>}
        <LightingControls options={options} patchOptions={patchOptions} />
        <label className="select-label" htmlFor="view-mode">Afficher</label><div className="select-wrap"><select id="view-mode" value={options.view} onChange={e => patchOptions({ view: e.target.value as StudioOptions['view'] })}><option value="material">Matières</option><option value="regions">Régions anatomiques</option><option value="uv">Coordonnées UV</option><option value="wireframe">Maillage</option></select><ChevronDown size={14} /></div>
        <label className="skin-details-toggle"><input type="checkbox" checked={snapshot.skinDetailsEnabled} disabled={!ready || !snapshot.skinDetailsAvailable} onChange={e => patchOptions({ skinDetails: e.target.checked })} /><span>Détails de peau<small>Relief et reflets natifs</small></span></label>
        <label className="select-label" htmlFor="pigment-model">Pigments</label><div className="select-wrap"><select id="pigment-model" value={options.pigmentModel ?? 'pigment-km-v1'} disabled={!ready} aria-describedby="pigment-model-hint" onChange={e => {
          const model = e.target.value; if (!isPigmentModel(model)) return;
          rememberPigmentModel(model); patchOptions({ pigmentModel: model });
        }}>{PIGMENT_MODELS.slice().reverse().map(model => <option key={model} value={model}>{PIGMENT_MODEL_LABELS[model].label}</option>)}</select><ChevronDown size={14} /></div>
        <p className="microcopy" id="pigment-model-hint">{PIGMENT_MODEL_LABELS[options.pigmentModel ?? 'pigment-km-v1'].hint}</p>
        </div>
        <FaceEditor ready={ready} profile={snapshot.faceProfile} canUndo={snapshot.canUndoFace} canRedo={snapshot.canRedoFace} onChange={onFaceChange} onCommit={onFaceCommit} onUndo={onFaceUndo} onRedo={onFaceRedo} />
        <section className="atlas-section"><div className="section-heading"><h3>Atlas du maquillage</h3><span>1 024²</span></div><div className="atlas-window"><canvas width={ATLAS.width} height={ATLAS.height} ref={atlasCanvas} aria-label="Atlas UV des couches de maquillage, aperçu mis à jour après chaque geste" /><span className="atlas-label left">D</span><span className="atlas-label right">G</span></div><p className="microcopy">La carte suit la peau, quel que soit l’angle du visage.</p></section>
        <section className="layers-section"><div className="section-heading"><h3><Layers size={14} />Calques</h3><span>{layers.length}</span></div><ul className="layer-list">{layers.map(layer => <li key={layer.id}><button disabled={!ready} aria-label={`${layer.visible ? 'Masquer' : 'Afficher'} ${layer.label}`} aria-pressed={layer.visible} onClick={() => onToggleLayer(layer.id)}>{layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}<span>{layer.label.split(' / ')[0]}<small>{REGION_LABELS[layer.region]}</small></span></button></li>)}</ul></section>
        <button className="reset-button" onClick={reset} disabled={!snapshot.canUndo && !snapshot.canRedo}><RotateCcw size={14} />Effacer tous les gestes</button>
      </aside>;
}
