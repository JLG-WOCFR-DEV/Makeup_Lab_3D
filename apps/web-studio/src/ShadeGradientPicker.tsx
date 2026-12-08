import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Pipette } from 'lucide-react';
import { sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { swatchClass } from './kit';
import {
  SHADE_GRADIENTS,
  buildCustomShadeProduct,
  primaryTrackGradient,
  sampleShadeGradient,
  secondaryTrackGradient,
  type GradientCollectionId,
} from './shade-gradient';
import './shade-gradient-picker.css';

export interface ShadeGradientPickerProps {
  collectionId: GradientCollectionId;
  template?: CosmeticProduct;
  activeId: string;
  depositing: boolean;
  ready: boolean;
  canAddProducts: boolean;
  onPreview?: (product: CosmeticProduct | null) => void;
  onApply: (collectionId: GradientCollectionId, product: CosmeticProduct) => Promise<void> | void;
}

/**
 * Sélecteur continu de teinte (lot 41c, chargé en React.lazy) :
 * - curseurs accessibles (`input[type="range"]`, cibles >= 44 px) avec pistes CSS en dégradé réel ;
 * - prévisualisation en direct sur la pastille vivante + aperçu visage ;
 * - application KM 100 % compatible `.makeup` au relâchement ou via le bouton dédié, avec réutilisation du slot custom.
 */
export default function ShadeGradientPicker({
  collectionId,
  template,
  activeId,
  depositing,
  ready,
  canAddProducts,
  onPreview,
  onApply,
}: ShadeGradientPickerProps) {
  const spec = SHADE_GRADIENTS[collectionId];
  const [position, setPosition] = useState(0.45);
  const [secondary, setSecondary] = useState(0);
  const [applying, setApplying] = useState(false);
  const primaryId = useId();
  const secondaryId = useId();
  const previewing = useRef(false);

  const sample = useMemo(
    () => sampleShadeGradient(collectionId, position, spec.secondary ? secondary : 0),
    [collectionId, position, secondary, spec.secondary],
  );
  const custom = useMemo(
    () => buildCustomShadeProduct(collectionId, template, sample),
    [collectionId, template, sample],
  );

  const isApplied = depositing && (activeId === custom.product.id || activeId === `${custom.product.id}-free`);
  const primaryBg = useMemo(
    () => primaryTrackGradient(collectionId, spec.secondary ? secondary : 0),
    [collectionId, secondary, spec.secondary],
  );
  const secondaryBg = useMemo(
    () => (spec.secondary ? secondaryTrackGradient(collectionId, position) : ''),
    [collectionId, position, spec.secondary],
  );

  useEffect(
    () => () => {
      if (previewing.current) {
        previewing.current = false;
        onPreview?.(null);
      }
    },
    [onPreview],
  );

  const commit = async (nextPos = position, nextSec = secondary) => {
    if (!ready || !canAddProducts) return;
    const nextSample = sampleShadeGradient(collectionId, nextPos, spec.secondary ? nextSec : 0);
    const nextCustom = buildCustomShadeProduct(collectionId, template, nextSample);
    if (previewing.current) {
      previewing.current = false;
      onPreview?.(null);
    }
    setApplying(true);
    try {
      await onApply(collectionId, nextCustom.product);
    } finally {
      setApplying(false);
    }
  };

  const previewAt = (nextPos: number, nextSec: number) => {
    if (!ready || !onPreview) return;
    const nextSample = sampleShadeGradient(collectionId, nextPos, spec.secondary ? nextSec : 0);
    const nextCustom = buildCustomShadeProduct(collectionId, template, nextSample);
    previewing.current = true;
    onPreview(nextCustom.product);
  };

  const sourceMatch = template ? sourceProductId(template) : '';
  const meanK = (custom.absorption[0] + custom.absorption[1] + custom.absorption[2]) / 3;
  const meanS = (custom.scattering[0] + custom.scattering[1] + custom.scattering[2]) / 3;

  return (
    <section
      className="shade-gradient-picker"
      aria-label={`Dégradé continu · ${spec.label}`}
      data-template={sourceMatch}
    >
      <div className="shade-gradient-head">
        <span
          className={swatchClass('shade-gradient-swatch', custom.product)}
          style={{ background: custom.previewRgb }}
          aria-hidden="true"
        />
        <div className="shade-gradient-meta">
          <strong>{custom.product.label}</strong>
          <small>
            {custom.hex.toUpperCase()}
            <span className="shade-optics">
              {' '}
              · K {meanK.toFixed(2)} / S {meanS.toFixed(2)}
            </span>
          </small>
        </div>
      </div>

      <div className="shade-gradient-field">
        <div className="shade-gradient-labels">
          <label htmlFor={primaryId}>{spec.primaryLabel}</label>
          <span>{sample.nearestLabel}</span>
        </div>
        <input
          id={primaryId}
          type="range"
          className="shade-gradient-range"
          min={0}
          max={1000}
          step={1}
          disabled={!ready}
          value={Math.round(position * 1000)}
          aria-valuetext={`${sample.nearestLabel}, ${custom.hex.toUpperCase()}`}
          style={{ '--track-gradient': primaryBg, '--thumb-color': custom.previewRgb } as Record<string, string>}
          onChange={event => {
            const next = Number(event.target.value) / 1000;
            setPosition(next);
            previewAt(next, secondary);
          }}
          onPointerUp={() => void commit()}
          onKeyUp={event => {
            if (event.key === 'Enter' || event.key === ' ') void commit();
          }}
          onBlur={() => {
            if (previewing.current) {
              previewing.current = false;
              onPreview?.(null);
            }
          }}
        />
        <div className="shade-gradient-scale" aria-hidden="true">
          <span>{spec.stops[0]!.label}</span>
          <span>{spec.stops.at(-1)!.label}</span>
        </div>
      </div>

      {spec.secondary && (
        <div className="shade-gradient-field">
          <div className="shade-gradient-labels">
            <label htmlFor={secondaryId}>{spec.secondary.label}</label>
            <span>
              {secondary < -0.15
                ? spec.secondary.lowLabel
                : secondary > 0.15
                  ? spec.secondary.highLabel
                  : spec.secondary.midLabel}
            </span>
          </div>
          <input
            id={secondaryId}
            type="range"
            className="shade-gradient-range"
            min={-100}
            max={100}
            step={1}
            disabled={!ready}
            value={Math.round(secondary * 100)}
            aria-valuetext={`${spec.secondary.label} ${Math.round(secondary * 100)} %`}
            style={{ '--track-gradient': secondaryBg, '--thumb-color': custom.previewRgb } as Record<string, string>}
            onChange={event => {
              const next = Number(event.target.value) / 100;
              setSecondary(next);
              previewAt(position, next);
            }}
            onPointerUp={() => void commit()}
            onKeyUp={event => {
              if (event.key === 'Enter' || event.key === ' ') void commit();
            }}
            onBlur={() => {
              if (previewing.current) {
                previewing.current = false;
                onPreview?.(null);
              }
            }}
          />
          <div className="shade-gradient-scale" aria-hidden="true">
            <span>{spec.secondary.lowLabel}</span>
            <span>{spec.secondary.midLabel}</span>
            <span>{spec.secondary.highLabel}</span>
          </div>
        </div>
      )}

      <button
        type="button"
        className="secondary-button shade-gradient-apply"
        disabled={!ready || !canAddProducts || applying || isApplied}
        onClick={() => void commit()}
      >
        <Pipette size={14} aria-hidden="true" />
        {applying ? 'Application…' : isApplied ? 'Au pinceau' : 'Appliquer au pinceau'}
      </button>
    </section>
  );
}
