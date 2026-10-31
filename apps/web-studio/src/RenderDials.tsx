import { useEffect, useRef } from 'react';
import { DialRoot, useDialKitController, type DialConfig } from 'dialkit';
import dialkitStyles from 'dialkit/styles.css?raw';
import type { StudioOptions, StudioSnapshot } from './studio';
import { HairGallery } from './HairGallery';
import { rememberHairMotion } from './hair-motion';
import { KELVIN_RANGE, LIGHTING_PRESETS, TONE_MAPPINGS, isLightingPreset, isToneMapping, lightingPreset, lightingSettings, rememberLighting, type LightingSettings } from './lighting';
import { HAIR_SHADING_LABELS, PIGMENT_MODEL_LABELS, rememberEyeColor, rememberEyeShading, rememberEyelashes, rememberHairShading, rememberHairTint, rememberPigmentModel, rememberSkinShading, rememberSkinType } from './render-preferences';
import { SKIN_TYPES, isSkinType } from './skin-type';
import { BROW_STYLES, BROW_TINTS, isBrowStyle, isBrowTint, rememberBrowTint, rememberBrows } from './brows';
import { EYE_COLORS, isEyeColor } from './eye-shading';
import { DEFAULT_LASHES, FALSE_LASHES, LASH_COLORS, LASH_STYLING, isLashSettings, rememberLashes, type LashSettings } from './lash-styling';
import { HAIR_SHADING_MODELS, HAIR_TINTS, isHairShadingModel, isHairTint } from './hair-shading';
import { PIGMENT_MODELS, isPigmentModel } from '../../../packages/paint-engine/src/optics';

interface Props { ready: boolean; options: StudioOptions; snapshot: StudioSnapshot; patchOptions: (patch: Partial<StudioOptions>) => void }
type Value = string | number | boolean;

// DialKit labels come from the keys: no dot (path separator); a capital gets a space before it.
const PATH = {
  hairMotion: 'Cheveux.Animer les mèches', hairShading: 'Cheveux.Qualité', hairTint: 'Cheveux.Teinte',
  preset: 'Éclairage.Ambiance', kelvin: 'Éclairage.Température · K', exposureEV: 'Éclairage.Exposition', reset: 'Éclairage.Rétablir',
  toneMapping: 'Éclairage.Rendu des couleurs', ambientOcclusion: 'Éclairage.Ombres de contact',
  lightAngle: 'Lookdev.Orientation de la lumière · °', lightOrbit: 'Lookdev.Lumière tournante', turntable: 'Lookdev.Platine tournante',
  skinDetails: 'Peau.Détails de peau', skinShading: 'Peau.Peau vivante', skinType: 'Peau.Type de peau', eyeShading: 'Yeux.Cornée et larmes', eyeColor: 'Yeux.Couleur de l’iris',
  eyelashes: 'Cils.Afficher', falseLashes: 'Cils.Faux cils', lashLength: 'Cils.Longueur · ×', lashCurl: 'Cils.Recourbés', lashDensity: 'Cils.Densité', lashColor: 'Cils.Couleur',
  brows: 'Sourcils.Style', browTint: 'Sourcils.Couleur', pigmentModel: 'Pigments.Composition',
} as const;
/** Controls that were disabled while the studio is busy; lighting always stays editable. */
const GUARDED = new Set<string>([PATH.hairMotion, PATH.hairShading, PATH.hairTint, PATH.skinDetails, PATH.skinShading, PATH.skinType, PATH.eyeShading, PATH.eyeColor,
  PATH.eyelashes, PATH.falseLashes, PATH.lashLength, PATH.lashCurl, PATH.lashDensity, PATH.lashColor, PATH.brows, PATH.browTint, PATH.pigmentModel]);
/** lash-styling-v1 field edited by each control. */
const LASH_FIELDS: Record<string, keyof LashSettings> = { [PATH.falseLashes]: 'falseLashes', [PATH.lashLength]: 'length', [PATH.lashCurl]: 'curl', [PATH.lashDensity]: 'density', [PATH.lashColor]: 'color' };

// The stylesheet's first rule fetches a font from Google; the studio stays local, with system fonts.
document.head.append(Object.assign(document.createElement('style'), { textContent: dialkitStyles.replace(/@import url\([^)]*\);?/g, '') }));

const leaf = (path: string) => path.slice(path.indexOf('.') + 1);
const read = (values: Record<string, unknown>, path: string) => {
  const folder = values[path.slice(0, path.indexOf('.'))] as Record<string, unknown> | undefined;
  return folder?.[leaf(path)] as Value | undefined;
};
const normalize = (path: string, value: Value) => path === PATH.kelvin ? Math.round(Number(value) / 100) * 100
  : path === PATH.exposureEV ? Math.round(Number(value) * 10) / 10 : path === PATH.lightAngle ? Math.round(Number(value) / 5) * 5
  : path === PATH.lashLength || path === PATH.lashCurl || path === PATH.lashDensity ? Math.round(Number(value) * 20) / 20 : value;

/**
 * Rendering settings in a DialKit panel. Like the former controls, they never touch the look,
 * its fields or the project; preferences are still remembered under their own keys.
 */
export function RenderDials({ ready, options, snapshot, patchOptions }: Props) {
  const settings = lightingSettings(options), preset = lightingPreset(settings.preset);
  const metahuman = snapshot.avatar === 'metahuman', hairStyle = options.hairStyle ?? 'bob';
  const pigmentModel = options.pigmentModel ?? 'pigment-km-v1';
  const skinType = options.skinType ?? 'normal', skinTypeEntry = SKIN_TYPES.find(entry => entry.id === skinType)!;
  const hairShading = options.hairShading ?? 'hair-shading-v1', hairTint = options.hairTint ?? 'brown';
  const adjusted = settings.kelvin !== preset.kelvin || settings.exposureEV !== 0;
  const lashes = options.lashStyle ?? DEFAULT_LASHES, browTint = options.browTint ?? 'hair';

  // What the studio currently renders, by control path; also the defaults of new controls.
  const current: Record<string, Value> = {
    ...(metahuman && hairStyle !== 'none' && { [PATH.hairMotion]: snapshot.hairMotionEnabled,
      [PATH.hairShading]: hairShading, ...(hairShading === 'hair-shading-v1' && { [PATH.hairTint]: hairTint }) }),
    [PATH.preset]: settings.preset, [PATH.kelvin]: settings.kelvin, [PATH.exposureEV]: settings.exposureEV,
    [PATH.toneMapping]: settings.toneMapping, [PATH.ambientOcclusion]: settings.ambientOcclusion,
    [PATH.lightAngle]: options.lightAngle ?? 0, [PATH.lightOrbit]: options.lightOrbit ?? false, [PATH.turntable]: options.turntable ?? false,
    ...(snapshot.skinDetailsAvailable && { [PATH.skinDetails]: snapshot.skinDetailsEnabled }),
    ...(snapshot.skinShadingAvailable && { [PATH.skinShading]: snapshot.skinShadingEnabled }),
    ...(snapshot.skinTypeAvailable && { [PATH.skinType]: skinType }),
    ...(snapshot.eyeShadingAvailable && { [PATH.eyeShading]: snapshot.eyeShadingEnabled }),
    ...(snapshot.eyeShadingAvailable && { [PATH.eyeColor]: options.eyeColor ?? 'natural' }),
    ...(snapshot.eyelashesAvailable && { [PATH.eyelashes]: options.eyelashes ?? true, [PATH.falseLashes]: lashes.falseLashes,
      [PATH.lashLength]: lashes.length, [PATH.lashCurl]: lashes.curl, [PATH.lashDensity]: lashes.density, [PATH.lashColor]: lashes.color }),
    ...(metahuman && { [PATH.brows]: options.brows ?? 'natural', [PATH.browTint]: browTint }),
    [PATH.pigmentModel]: pigmentModel,
  };
  const has = (path: string) => path in current;
  const config: DialConfig = {
    ...(has(PATH.hairMotion) && { Cheveux: {
      [leaf(PATH.hairMotion)]: snapshot.hairMotionEnabled,
      ...(has(PATH.hairShading) && { [leaf(PATH.hairShading)]: { type: 'select', options: HAIR_SHADING_MODELS.map(model => ({ value: model, label: HAIR_SHADING_LABELS[model].label })), default: hairShading } }),
      ...(has(PATH.hairTint) && { [leaf(PATH.hairTint)]: { type: 'select', options: HAIR_TINTS.map(({ id, label }) => ({ value: id, label })), default: hairTint } }),
    } }),
    Éclairage: {
      [leaf(PATH.preset)]: { type: 'select', options: LIGHTING_PRESETS.map(({ id, label }) => ({ value: id, label })), default: settings.preset },
      [leaf(PATH.kelvin)]: [settings.kelvin, KELVIN_RANGE.min, KELVIN_RANGE.max, 100],
      [leaf(PATH.exposureEV)]: [settings.exposureEV, -2, 2, .1],
      ...(adjusted && { [leaf(PATH.reset)]: { type: 'action', label: 'Valeurs de l’éclairage' } }),
      [leaf(PATH.toneMapping)]: { type: 'select', options: TONE_MAPPINGS.map(({ id, label }) => ({ value: id, label })), default: settings.toneMapping },
      [leaf(PATH.ambientOcclusion)]: settings.ambientOcclusion,
    },
    // lookdev-v1: session only, like the focus mode; any ambiance can turn, the Lookdev ones are made for it.
    Lookdev: {
      [leaf(PATH.lightAngle)]: [options.lightAngle ?? 0, -180, 180, 5],
      [leaf(PATH.lightOrbit)]: options.lightOrbit ?? false,
      [leaf(PATH.turntable)]: options.turntable ?? false,
    },
    ...((has(PATH.skinDetails) || has(PATH.skinShading)) && { Peau: {
      ...(has(PATH.skinDetails) && { [leaf(PATH.skinDetails)]: snapshot.skinDetailsEnabled }),
      ...(has(PATH.skinShading) && { [leaf(PATH.skinShading)]: snapshot.skinShadingEnabled }),
      ...(has(PATH.skinType) && { [leaf(PATH.skinType)]: { type: 'select', options: SKIN_TYPES.map(({ id, label }) => ({ value: id, label })), default: skinType } }),
    } }),
    ...(has(PATH.eyeShading) && { Yeux: {
      [leaf(PATH.eyeShading)]: snapshot.eyeShadingEnabled,
      [leaf(PATH.eyeColor)]: { type: 'select', options: EYE_COLORS.map(({ id, label }) => ({ value: id, label })), default: options.eyeColor ?? 'natural' },
    } }),
    // lash-styling-v1: the whole system shows or hides together; false lashes sit on the upper lids.
    ...(has(PATH.eyelashes) && { Cils: {
      [leaf(PATH.eyelashes)]: options.eyelashes ?? true,
      [leaf(PATH.falseLashes)]: { type: 'select', options: FALSE_LASHES.map(({ id, label }) => ({ value: id, label })), default: lashes.falseLashes },
      [leaf(PATH.lashLength)]: [lashes.length, LASH_STYLING.length.min, LASH_STYLING.length.max, .05],
      [leaf(PATH.lashCurl)]: [lashes.curl, 0, 1, .05],
      [leaf(PATH.lashDensity)]: [lashes.density, 0, 1, .05],
      [leaf(PATH.lashColor)]: { type: 'select', options: LASH_COLORS.map(({ id, label }) => ({ value: id, label })), default: lashes.color },
    } }),
    ...(has(PATH.brows) && { Sourcils: {
      [leaf(PATH.brows)]: { type: 'select', options: BROW_STYLES.map(({ id, label }) => ({ value: id, label })), default: options.brows ?? 'natural' },
      [leaf(PATH.browTint)]: { type: 'select', options: BROW_TINTS.map(({ id, label }) => ({ value: id, label })), default: browTint },
    } }),
    Pigments: { [leaf(PATH.pigmentModel)]: { type: 'select', options: PIGMENT_MODELS.slice().reverse().map(model => ({ value: model, label: PIGMENT_MODEL_LABELS[model].label })), default: pigmentModel } },
  };

  const updateLighting = (patch: Partial<LightingSettings>) => {
    const next = { ...settings, ...patch };
    rememberLighting(next);
    patchOptions({ lighting: next.preset, kelvin: next.kelvin, exposureEV: next.exposureEV, toneMapping: next.toneMapping, ambientOcclusion: next.ambientOcclusion });
  };
  const dial = useDialKitController('Réglages de rendu', config, {
    onAction: path => { if (path === PATH.reset) updateLighting({ kelvin: preset.kelvin, exposureEV: 0 }); },
  });

  // DialKit keeps its own values: reconcile them with the studio in both directions.
  // `synced` is the studio state last mirrored in the panel; `pending` holds user edits not yet reported back.
  const synced = useRef(current), pending = useRef(new Map<string, Value>());
  const currentKey = JSON.stringify(current);
  useEffect(() => {
    const previous = synced.current, toPanel: Record<string, Value> = {};
    const lighting: Partial<LightingSettings> = {}, patch: Partial<StudioOptions> = {};
    let lashPatch: LashSettings | null = null;
    for (const [path, value] of Object.entries(current)) {
      const shown = read(dial.values, path);
      if (value !== previous[path]) {
        // The studio changed (preset defaults, restored state, availability): it wins over the panel.
        pending.current.delete(path);
        if (shown !== undefined && normalize(path, shown) !== value) toPanel[path] = value;
        continue;
      }
      if (shown === undefined) continue;
      const edited = normalize(path, shown);
      if (edited === value) { pending.current.delete(path); continue; }
      if (pending.current.get(path) === edited) continue;
      if (!ready && GUARDED.has(path)) { toPanel[path] = value; continue; }
      pending.current.set(path, edited);
      if (path === PATH.hairMotion) { rememberHairMotion(edited === true); patch.hairMotion = edited === true; }
      else if (path === PATH.hairShading && isHairShadingModel(edited)) { rememberHairShading(edited); patch.hairShading = edited; }
      else if (path === PATH.hairTint && isHairTint(edited)) { rememberHairTint(edited); patch.hairTint = edited; }
      else if (path === PATH.preset && isLightingPreset(edited)) Object.assign(lighting, { preset: edited, kelvin: lightingPreset(edited).kelvin, exposureEV: 0 });
      // A new ambiance resets its own temperature and exposure.
      else if (path === PATH.kelvin && !('preset' in lighting)) lighting.kelvin = Number(edited);
      else if (path === PATH.exposureEV && !('preset' in lighting)) lighting.exposureEV = Number(edited);
      else if (path === PATH.toneMapping && isToneMapping(edited)) lighting.toneMapping = edited;
      else if (path === PATH.ambientOcclusion) lighting.ambientOcclusion = edited === true;
      else if (path === PATH.lightAngle) patch.lightAngle = Number(edited);
      else if (path === PATH.lightOrbit) patch.lightOrbit = edited === true;
      else if (path === PATH.turntable) patch.turntable = edited === true;
      else if (path === PATH.skinDetails) patch.skinDetails = edited === true;
      else if (path === PATH.skinShading) { rememberSkinShading(edited === true); patch.skinShading = edited === true; }
      else if (path === PATH.skinType && isSkinType(edited)) { rememberSkinType(edited); patch.skinType = edited; }
      else if (path === PATH.eyeShading) { rememberEyeShading(edited === true); patch.eyeShading = edited === true; }
      else if (path === PATH.eyeColor && isEyeColor(edited)) { rememberEyeColor(edited); patch.eyeColor = edited; }
      else if (path === PATH.eyelashes) { rememberEyelashes(edited === true); patch.eyelashes = edited === true; }
      else if (path in LASH_FIELDS && isLashSettings({ ...(lashPatch ?? lashes), [LASH_FIELDS[path]!]: edited })) lashPatch = { ...(lashPatch ?? lashes), [LASH_FIELDS[path]!]: edited };
      else if (path === PATH.browTint && isBrowTint(edited)) { rememberBrowTint(edited); patch.browTint = edited; }
      else if (path === PATH.brows && isBrowStyle(edited)) { rememberBrows(edited); patch.brows = edited; }
      else if (path === PATH.pigmentModel && isPigmentModel(edited)) { rememberPigmentModel(edited); patch.pigmentModel = edited; }
      else { pending.current.delete(path); toPanel[path] = value; }
    }
    synced.current = current;
    if (lashPatch) { rememberLashes(lashPatch); patch.lashStyle = lashPatch; }
    if (Object.keys(lighting).length) updateLighting(lighting);
    if (Object.keys(patch).length) patchOptions(patch);
    if (Object.keys(toPanel).length) for (const [path, value] of Object.entries(toPanel)) dial.setValue(path, value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dial.values, currentKey, ready]);

  return <>
    {metahuman && <HairGallery ready={ready} style={hairStyle} shown={snapshot.hairShown} loading={snapshot.hairLoading} error={snapshot.hairError}
      onChange={style => patchOptions({ hairStyle: style })} />}
    {/* Like the former native inputs, keys typed in a control never reach the studio shortcuts. */}
    <div className="render-dials" aria-busy={!ready} onKeyDown={event => event.stopPropagation()}><DialRoot mode="inline" theme="light" productionEnabled /></div>
    <p className="microcopy" id="lighting-hint">Éclairage : {preset.hint.charAt(0).toLocaleLowerCase('fr-FR') + preset.hint.slice(1)}.</p>
    {snapshot.skinTypeAvailable && <p className="microcopy" id="skin-type-hint">Peau {skinTypeEntry.label.toLocaleLowerCase('fr-FR')} : {skinTypeEntry.hint.charAt(0).toLocaleLowerCase('fr-FR') + skinTypeEntry.hint.slice(1)}</p>}
    {snapshot.browError && <p className="microcopy" id="brow-error" role="status">Sourcils indisponibles : {snapshot.browError}</p>}
    <p className="microcopy" id="pigment-model-hint">Pigments : {PIGMENT_MODEL_LABELS[pigmentModel].hint}</p>
  </>;
}
