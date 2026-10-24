import { ChevronDown, RotateCcw } from 'lucide-react';
import type { StudioOptions } from './studio';
import { KELVIN_RANGE, LIGHTING_PRESETS, TONE_MAPPINGS, isLightingPreset, isToneMapping, lightingPreset, lightingSettings, rememberLighting, type LightingSettings } from './lighting';

interface Props { options: StudioOptions; patchOptions: (patch: Partial<StudioOptions>) => void }

const formatEV = (ev: number) => `${ev > 0 ? '+' : ev < 0 ? '−' : ''}${Math.abs(ev).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

/** Rendering settings only: the look, its fields and the project never change. */
export function LightingControls({ options, patchOptions }: Props) {
  const settings = lightingSettings(options), preset = lightingPreset(settings.preset);
  const update = (patch: Partial<LightingSettings>) => {
    const next = { ...settings, ...patch };
    rememberLighting(next);
    patchOptions({ lighting: next.preset, kelvin: next.kelvin, exposureEV: next.exposureEV, toneMapping: next.toneMapping, ambientOcclusion: next.ambientOcclusion });
  };
  const adjusted = settings.kelvin !== preset.kelvin || settings.exposureEV !== 0;
  return <>
    <label className="select-label" htmlFor="lighting">Éclairage</label>
    <div className="select-wrap"><select id="lighting" value={settings.preset} aria-describedby="lighting-hint" onChange={e => {
      const id = e.target.value; if (isLightingPreset(id)) update({ preset: id, kelvin: lightingPreset(id).kelvin, exposureEV: 0 });
    }}>{LIGHTING_PRESETS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select><ChevronDown size={14} /></div>
    <p className="microcopy" id="lighting-hint">{preset.hint}</p>
    <div className="lighting-adjust">
      <label className="range-label" htmlFor="light-kelvin"><span>Température</span><output htmlFor="light-kelvin">{settings.kelvin.toLocaleString('fr-FR')} <small>K</small></output></label>
      <input id="light-kelvin" type="range" min={KELVIN_RANGE.min} max={KELVIN_RANGE.max} step="100" value={settings.kelvin}
        aria-valuetext={`${settings.kelvin} kelvins`} onChange={e => update({ kelvin: Number(e.target.value) })} />
      <label className="range-label" htmlFor="light-exposure"><span>Exposition</span><output htmlFor="light-exposure">{formatEV(settings.exposureEV)} <small>IL</small></output></label>
      <input id="light-exposure" type="range" min="-2" max="2" step=".1" value={settings.exposureEV}
        aria-valuetext={`${formatEV(settings.exposureEV)} indice de lumination`} onChange={e => update({ exposureEV: Number(e.target.value) })} />
      {adjusted && <button className="text-button lighting-reset" onClick={() => update({ kelvin: preset.kelvin, exposureEV: 0 })}><RotateCcw size={13} />Valeurs de l’éclairage</button>}
    </div>
    <label className="select-label" htmlFor="tone-mapping">Rendu des couleurs</label>
    <div className="select-wrap"><select id="tone-mapping" value={settings.toneMapping} onChange={e => {
      const id = e.target.value; if (isToneMapping(id)) update({ toneMapping: id });
    }}>{TONE_MAPPINGS.map(mode => <option key={mode.id} value={mode.id}>{mode.label}</option>)}</select><ChevronDown size={14} /></div>
    <label className="skin-details-toggle"><input type="checkbox" checked={settings.ambientOcclusion} onChange={e => update({ ambientOcclusion: e.target.checked })} /><span>Ombres de contact<small>Occlusion ambiante dans les creux</small></span></label>
  </>;
}
