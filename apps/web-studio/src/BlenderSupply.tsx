import type { CosmeticProduct } from '../../../packages/domain/src';
import { cottonPadTint } from '../../../packages/paint-engine/src/micellar-cotton';
import { useStudioReading, type StudioReadings } from './studio-readings';

interface Props {
  ready: boolean;
  reserve: number;
  readings?: StudioReadings;
  productLabel?: string;
  product?: CosmeticProduct;
  cotton?: boolean;
  onClean: () => void;
}
export function BlenderSupply({
  ready,
  reserve: fallbackReserve,
  readings,
  productLabel,
  product,
  cotton,
  onClean,
}: Props) {
  const reserve = useStudioReading(readings, value => (readings ? value.blenderReserve : fallbackReserve));
  const percent = reserve > 0 && reserve < 0.005 ? '< 1' : String(Math.round(reserve * 100));
  const padColor = cotton && product ? cottonPadTint(product, reserve) : undefined;
  return (
    <section
      className="brush-supply"
      aria-label={cotton ? 'Saturation du coton micellaire' : 'Matière sur l’estompeur'}
    >
      <div className="supply-heading">
        <h3>{cotton ? 'Coton micellaire' : 'Sur l’estompeur'}</h3>
        <output aria-label={cotton ? 'Saturation du coton' : 'Charge de l’estompeur'}>
          {padColor && (
            <span
              className="tiny-swatch"
              style={{
                background: padColor,
                display: 'inline-block',
                verticalAlign: 'middle',
                marginRight: 6,
                border: '1px solid #00000026',
              }}
              aria-hidden="true"
            />
          )}
          {percent} <small>%</small>
        </output>
      </div>
      <progress
        className="brush-meter"
        max="1"
        value={reserve}
        aria-label={cotton ? 'Saturation du coton' : 'Charge de l’estompeur'}
      />
      <button className="secondary-button refill-button" disabled={!ready || reserve <= 0} onClick={onClean}>
        {cotton ? 'Nouveau coton' : 'Nettoyer l’estompeur'}
      </button>
      {productLabel && (
        <p className="microcopy">
          {cotton ? 'Produit démaquillé : ' : 'Produit estompé : '}
          <strong>{productLabel}</strong>.
        </p>
      )}
      <p className="microcopy">
        {cotton
          ? 'Dissout poudres et films humides plus vite que les films secs.'
          : 'La matière prélevée se redépose au fil des gestes. Chaque produit garde son estompeur.'}
      </p>
    </section>
  );
}
