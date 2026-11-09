import { ChevronDown, Eye, EyeOff, Layers, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { ATLAS, REGION_LABELS, type MakeupLayer } from '../../../packages/domain/src';
import type { RefObject, ReactNode } from 'react';
import type { StudioOptions, StudioSnapshot } from './studio';
import { FaceEditor } from './FaceEditor';
import type { FaceProfile } from '../../../packages/domain/src/face-profile';
import { RenderDials } from './RenderDials';
import type { CaptureLightingPreviews } from './lighting-previews';
import { FaceGallery } from './FaceGallery';
import type { MetaHumanFaceId } from './metahuman-faces';

interface Props {
  collections?: ReactNode;
  ready: boolean; options: StudioOptions; layers: MakeupLayer[]; snapshot: StudioSnapshot;
  atlasCanvas: RefObject<HTMLCanvasElement | null>;
  patchOptions: (patch: Partial<StudioOptions>) => void;
  captureLightingPreviews: CaptureLightingPreviews;
  playLips: () => void;
  playSmile?: () => void;
  onToggleLayer: (id: string) => void; reset: () => void;
  onMetaHumanFaceChange: (face: MetaHumanFaceId) => void;
  onFaceChange: (profile: FaceProfile, preview?: boolean) => void; onFaceCommit: () => void;
  onFaceUndo: () => void; onFaceRedo: () => void;
  onPortraitAppearance: (id: string) => void;
  onPortraitChange: (id: string) => void;
}
export function StudioInspector({ collections, ready, options, layers, snapshot, atlasCanvas, patchOptions, captureLightingPreviews, playLips, playSmile, onToggleLayer, onMetaHumanFaceChange, onFaceChange, onFaceCommit, onFaceUndo, onFaceRedo, onPortraitAppearance, onPortraitChange, reset }: Props) {
  return <aside className="inspector-panel" aria-label="Rendu, atlas et calques">
        {collections}
        <div className="panel-heading"><SlidersHorizontal size={17} /><h2>Le rendu</h2></div>
        <div className="render-settings">
        <FaceGallery ready={ready} face={snapshot.metahumanFace} onChange={onMetaHumanFaceChange} />
        <label className="select-label" htmlFor="view-mode">Afficher</label><div className="select-wrap"><select id="view-mode" value={options.view} onChange={e => patchOptions({ view: e.target.value as StudioOptions['view'] })}><option value="material">Matières</option><option value="regions">Régions anatomiques</option><option value="uv">Coordonnées UV</option><option value="wireframe">Maillage</option></select><ChevronDown size={14} /></div>
        <RenderDials ready={ready} options={options} snapshot={snapshot} patchOptions={patchOptions} captureLightingPreviews={captureLightingPreviews} playLips={playLips} playSmile={playSmile} />
        </div>
        <FaceEditor ready={ready} profile={snapshot.faceProfile} canUndo={snapshot.canUndoFace} canRedo={snapshot.canRedoFace} onChange={onFaceChange} onCommit={onFaceCommit} onUndo={onFaceUndo} onRedo={onFaceRedo} onPortraitAppearance={onPortraitAppearance} onPortraitChange={onPortraitChange} portraitContext={snapshot} />
        <section className="atlas-section"><div className="section-heading"><h3>Atlas du maquillage</h3><span>1 024²</span></div><div className="atlas-window"><canvas width={ATLAS.width} height={ATLAS.height} ref={atlasCanvas} aria-label="Atlas UV des couches de maquillage, aperçu mis à jour après chaque geste" /><span className="atlas-label left">D</span><span className="atlas-label right">G</span></div><p className="microcopy">La carte suit la peau, quel que soit l’angle du visage.</p></section>
        <section className="layers-section"><div className="section-heading"><h3><Layers size={14} />Calques</h3><span>{layers.length}</span></div><ul className="layer-list">{layers.map(layer => <li key={layer.id}><button disabled={!ready} aria-label={`${layer.visible ? 'Masquer' : 'Afficher'} ${layer.label}`} aria-pressed={layer.visible} onClick={() => onToggleLayer(layer.id)}>{layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}<span>{layer.label.split(' / ')[0]}<small>{REGION_LABELS[layer.region]}</small></span></button></li>)}</ul></section>
        <button className="reset-button" onClick={reset} disabled={!ready || !snapshot.canUndo && !snapshot.canRedo}><RotateCcw size={14} />Effacer tous les gestes</button>
      </aside>;
}
