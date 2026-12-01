import { LIGHTING_PRESETS } from '../apps/web-studio/src/lighting';

/** Production button and encoder, with downloads intercepted only in this isolated fixture. */
export async function verifyLightingGridExport() {
  const check = (value: boolean, message: string) => {
    if (!value) throw new Error(message);
  };
  const pause = () => new Promise(resolve => setTimeout(resolve, 30));
  const wait = async (predicate: () => boolean) => {
    const start = performance.now();
    while (!predicate()) {
      if (performance.now() - start > 15000) throw new Error('Délai de preuve dépassé');
      await pause();
    }
  };
  const button = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('button')].find(e => e.textContent?.trim() === label)!;
  const report = document.createElement('pre');
  report.id = 'grid-export-report';
  document.body.append(report);
  const originalClick = HTMLAnchorElement.prototype.click,
    originalDecode = HTMLImageElement.prototype.decode,
    originalText = CanvasRenderingContext2D.prototype.fillText,
    originalBlob = HTMLCanvasElement.prototype.toBlob;
  const downloads: { name: string; blob: Promise<Blob> }[] = [],
    labels: string[] = [];
  HTMLAnchorElement.prototype.click = function () {
    if (this.download === 'makeup-lab-grille-15-eclairages.png')
      downloads.push({ name: this.download, blob: fetch(this.href).then(r => r.blob()) });
    else originalClick.call(this);
  };
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, width) {
    labels.push(text);
    originalText.call(this, text, x, y, width);
  };
  try {
    await wait(() => !!button('Voir les 15 éclairages'));
    button('Voir les 15 éclairages').click();
    await wait(() => !!button('Exporter la grille'));
    check(button('Exporter la grille').disabled, 'Export avant les quinze captures');
    await wait(() => !button('Exporter la grille').disabled);
    const captureCount = document.documentElement.dataset.captureCount;
    const sources = [...document.querySelectorAll<HTMLImageElement>('.lighting-guide-thumb img')];
    await Promise.all(sources.map(image => image.decode()));
    check(sources.length === 15, 'Il manque des portraits');
    button('Exporter la grille').click();
    button('Exporter la grille')?.click();
    await wait(() => downloads.length === 1 && !button('Exporter la grille')?.disabled);
    const blob = await downloads[0]!.blob,
      bitmap = await createImageBitmap(blob);
    check(blob.type === 'image/png' && bitmap.width === 2064 && bitmap.height === 1748, 'Format PNG incorrect');
    check(
      LIGHTING_PRESETS.every(preset => labels.includes(preset.label)),
      'Noms manquants',
    );
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const tile = document.createElement('canvas');
    tile.width = canvas.width;
    tile.height = canvas.height;
    const expected = tile.getContext('2d')!;
    // Draw the whole sheet before any readback, as the exporter does. Repeated reads
    // between draws can switch Chromium to a different software resampling path.
    sources.forEach((image, i) =>
      expected.drawImage(image, 24 + (i % 5) * 408, 104 + Math.floor(i / 5) * 548, 384, 480),
    );
    let maxError = 0;
    sources.forEach((_, i) => {
      const x = 24 + (i % 5) * 408,
        y = 104 + Math.floor(i / 5) * 548;
      const a = expected.getImageData(x, y, 384, 480).data,
        b = context.getImageData(x, y, 384, 480).data;
      for (let p = 0; p < a.length; p++) maxError = Math.max(maxError, Math.abs(a[p]! - b[p]!));
    });
    check(maxError <= 2, `Les portraits exportés diffèrent des aperçus : ${maxError}/255`);
    check(document.documentElement.dataset.captureCount === captureCount, 'Nouvelle capture pendant l’export');
    const preview = document.createElement('img');
    preview.id = 'grid-export-image';
    preview.alt = 'Grille PNG exportée';
    preview.src = canvas.toDataURL('image/png');
    preview.style.maxWidth = '100%';
    document.body.append(preview);
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error('Erreur simulée'));
    button('Exporter la grille').click();
    await wait(() => !!document.querySelector('.lighting-grid-export')?.textContent?.includes('Export impossible'));
    check(!button('Exporter la grille').disabled && downloads.length === 1, 'Erreur non récupérable');
    HTMLImageElement.prototype.decode = originalDecode;
    button('Exporter la grille').click();
    await wait(() => downloads.length === 2 && !button('Exporter la grille')?.disabled);
    let finish: (() => void) | undefined;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      finish = () => originalBlob.call(this, callback, type, quality);
    };
    button('Exporter la grille').click();
    await wait(() => !!finish);
    document.querySelector<HTMLButtonElement>('[aria-label="Fermer le guide des éclairages"]')!.click();
    finish!();
    await pause();
    await pause();
    check(downloads.length === 2, 'Téléchargement après fermeture');
    report.textContent = JSON.stringify(
      {
        passed: true,
        portraits: 15,
        labels: 15,
        width: canvas.width,
        height: canvas.height,
        maxPixelError: maxError,
        loadingGuard: true,
        noDuplicate: true,
        noRecapture: true,
        errorAndRetry: true,
        cancelOnClose: true,
      },
      null,
      2,
    );
  } catch (error) {
    report.textContent = JSON.stringify({ passed: false, error: String(error) }, null, 2);
  } finally {
    HTMLAnchorElement.prototype.click = originalClick;
    HTMLImageElement.prototype.decode = originalDecode;
    CanvasRenderingContext2D.prototype.fillText = originalText;
    HTMLCanvasElement.prototype.toBlob = originalBlob;
  }
}
