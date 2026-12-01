import type { CosmeticProduct } from '../../../packages/domain/src';
import { FACE_TARGETS, APPLICATION_SUBZONES, faceTarget } from '../../../packages/domain/src/face-subzones';

export function FaceTargetControl({
  product,
  value = 'all',
  disabled,
  onChange,
}: {
  product: CosmeticProduct;
  value?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const regions = new Set(product.allowedRegions);
  const available = FACE_TARGETS.filter(
    target =>
      !target.bits ||
      APPLICATION_SUBZONES.some(zone => target.bits & zone.bit && zone.regions.some(region => regions.has(region))),
  );
  const groups = [...new Set(available.map(target => target.group))];
  return (
    <div className="face-target-control">
      <label htmlFor="face-target">Limiter le geste à une zone</label>
      <select id="face-target" value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
        {groups.map(group => (
          <optgroup key={group} label={group}>
            {available
              .filter(target => target.group === group)
              .map(target => (
                <option key={target.id} value={target.id}>
                  {target.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <p>
        {faceTarget(value).bits
          ? 'Le dépôt et l’estompe restent dans cette zone. Choisissez « Toutes les zones du produit » pour libérer le geste.'
          : 'Geste libre dans les régions compatibles avec ce produit.'}
      </p>
    </div>
  );
}
