import { useEffect, useRef } from 'react';
import { contactWeight, type ContactBrush } from '../../../packages/domain/src/brush-contact';

/** The actual scalar contact kernel, not a decorative thumbnail. */
export function ContactPreview({ brush, angle }: { brush: ContactBrush; angle: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const size = 128,
      image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        image.data.set(
          [
            139,
            64,
            86,
            Math.round(
              255 * contactWeight(brush, (x + 0.5 - size / 2) / (size / 2), -(y + 0.5 - size / 2) / (size / 2), angle),
            ),
          ],
          i,
        );
      }
    ctx.putImageData(image, 0, 0);
  }, [brush, angle]);
  return (
    <figure className="contact-preview">
      <canvas
        ref={canvas}
        width={128}
        height={128}
        role="img"
        aria-label={`Empreinte réelle du pinceau, orientation ${Math.round((angle * 180) / Math.PI)} degrés`}
      />
      <figcaption>
        Contact sur la peau<small>L’intensité montre la répartition du dépôt.</small>
      </figcaption>
    </figure>
  );
}
