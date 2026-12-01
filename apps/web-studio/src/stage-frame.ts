/**
 * Copie réduite (bord long ≤ 1 280 px) de l'image affichée, posée sur la scène pendant une préparation de shaders.
 * Sortie de `Studio.retainStageFrame()` (lot 5.4, suite) sans changement : même échelle, même classe, même attribut.
 * Renvoie `null` si le contexte 2D est indisponible.
 */
export function stageFrameCover(source: HTMLCanvasElement): HTMLCanvasElement | null {
  const cover = document.createElement('canvas');
  const scale = Math.min(1, 1280 / Math.max(source.width, source.height));
  cover.width = Math.max(1, Math.round(source.width * scale));
  cover.height = Math.max(1, Math.round(source.height * scale));
  const context = cover.getContext('2d');
  if (!context) return null;
  context.drawImage(source, 0, 0, cover.width, cover.height);
  cover.className = 'stage-retained';
  cover.setAttribute('aria-hidden', 'true');
  return cover;
}
