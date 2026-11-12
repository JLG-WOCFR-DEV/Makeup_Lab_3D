import { lightingSettings, rememberLighting } from './lighting';
import { fibreAmount } from './hair-fibres';
import { RENDER_QUALITIES, pixelRatioCap, renderQuality, renderQualityOf, rememberPixelRatio, type RenderQuality } from './render-quality';
import { rememberHairFibreMode, rememberHairFibres, rememberHairShading } from './render-preferences';
import type { StudioOptions } from './studio-types';

/** Réglages qu'écrit un niveau de `render-quality-v1`, mémorisés comme depuis le panneau Affichage. Ni look ni projet. */
export function qualityPatch(id: RenderQuality, options: StudioOptions): Partial<StudioOptions> {
  const level = renderQuality(id).settings;
  rememberPixelRatio(level.pixelRatio); rememberHairShading(level.hairShading); rememberHairFibres(level.hairFibres); rememberHairFibreMode(level.hairFibreMode);
  rememberLighting({ ...lightingSettings(options), ambientOcclusion: level.ambientOcclusion });
  return { pixelRatio: level.pixelRatio, hairShading: level.hairShading, hairFibres: level.hairFibres, hairFibreMode: level.hairFibreMode, ambientOcclusion: level.ambientOcclusion };
}
const ORDER: RenderQuality[] = ['low', 'medium', 'high'];
/** Les trois modes de graphisme, toujours visibles dans la barre d'état ; le panneau Affichage garde le détail. */
export function QualitySwitch({ options, disabled, onOptions }: { options: StudioOptions; disabled: boolean; onOptions: (patch: Partial<StudioOptions>) => void }) {
  const current = renderQualityOf({ pixelRatio: pixelRatioCap(options.pixelRatio), hairShading: options.hairShading, hairFibres: fibreAmount(options.hairFibres), hairFibreMode: options.hairFibreMode, ambientOcclusion: lightingSettings(options).ambientOcclusion });
  return <div className="quality-switch" role="group" aria-label="Graphismes">
    <span aria-hidden="true">Graphismes</span>
    {ORDER.map(id => { const level = RENDER_QUALITIES.find(candidate => candidate.id === id)!; return <button key={id} type="button" aria-pressed={current === id} title={level.hint} disabled={disabled} onClick={() => onOptions(qualityPatch(id, options))}>{level.label}</button>; })}
    {current === 'custom' && <span className="quality-custom">Personnalisé</span>}
  </div>;
}
