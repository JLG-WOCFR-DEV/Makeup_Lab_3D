export type TryOnExportFormat = 'portrait' | 'curtain' | 'pair';

type Comparison = { before: HTMLCanvasElement; curtain?: HTMLInputElement };

/** Exporte les pixels déjà affichés, au format de travail de l’essayage. */
export function saveTryOnPng(
  frame: HTMLCanvasElement,
  filename: string,
  { mirror = false, comparison }: { mirror?: boolean; comparison?: Comparison } = {},
) {
  const { width, height } = frame;
  const pair = Boolean(comparison && !comparison.curtain);
  const output = mirror || comparison ? document.createElement('canvas') : frame;
  if (output !== frame) {
    output.width = pair ? width * 2 : width;
    output.height = height;
    const context = output.getContext('2d');
    if (!context) return;
    const draw = (source: HTMLCanvasElement, x: number) => {
      context.save();
      if (mirror) context.setTransform(-1, 0, 0, 1, x + width, 0);
      else context.translate(x, 0);
      context.drawImage(source, 0, 0);
      context.restore();
    };

    draw(frame, pair ? width : 0);
    if (comparison) {
      const { before, curtain } = comparison;
      if (curtain) {
        // Le repère visible suit le centre de la poignée, dont la largeur est exprimée en pixels CSS.
        const viewport = frame.getBoundingClientRect();
        const divider = curtain.parentElement?.querySelector('.comparison-divider')?.getBoundingClientRect();
        const ratio =
          divider && viewport.width > 0
            ? (divider.left + divider.width / 2 - viewport.left) / viewport.width
            : curtain.valueAsNumber / 100;
        const split = Math.round(width * Math.max(0, Math.min(1, ratio)));
        context.beginPath();
        context.rect(0, 0, split, height);
        context.clip();
        // Une photo PNG peut être transparente de part et d’autre du rideau.
        context.clearRect(0, 0, split, height);
      }
      draw(before, 0);
    }
  }

  output.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}
