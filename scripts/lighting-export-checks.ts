/** Isolated browser proof: intercept the download locally, compare PNG pixels to the visible CSS crop. */
export async function verifyLightingExport() {
  const check = (value: boolean, message: string) => {
    if (!value) throw new Error(message);
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 35));
  const waitFor = async (test: () => boolean) => {
    const start = performance.now();
    while (!test()) {
      if (performance.now() - start > 15000) throw new Error('Attente de l’export dépassée');
      await settle();
    }
  };
  const button = (name: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      node => (node.getAttribute('aria-label') ?? node.textContent?.trim()) === name,
    )!;
  const click = async (name: string) => {
    button(name).click();
    await settle();
  };
  const report = document.createElement('pre');
  report.id = 'export-report';
  document.body.append(report);
  const nativeClick = HTMLAnchorElement.prototype.click,
    nativeDecode = HTMLImageElement.prototype.decode;
  const nativeText = CanvasRenderingContext2D.prototype.fillText,
    nativeBlob = HTMLCanvasElement.prototype.toBlob;
  const downloads: { filename: string; blob: Promise<Blob> }[] = [],
    labels: string[] = [];
  HTMLAnchorElement.prototype.click = function () {
    if (this.download.startsWith('makeup-lab-comparaison-'))
      downloads.push({ filename: this.download, blob: fetch(this.href).then(response => response.blob()) });
    else nativeClick.call(this);
  };
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
    labels.push(text);
    nativeText.call(this, text, x, y, maxWidth);
  };
  try {
    await waitFor(() => !!button('Voir les 15 éclairages'));
    await click('Voir les 15 éclairages');
    await click('Comparer à deux');
    await click('Studio doux');
    await click('Rembrandt');
    await click('Comparer en grand');
    check(button('Exporter la comparaison').disabled, 'L’export est possible avant la fin des captures');
    await waitFor(() => !button('Exporter la comparaison').disabled);
    await click('Lèvres');
    const panels = Array.from(document.querySelectorAll<HTMLDivElement>('.lighting-zoom-viewport'));
    panels[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    panels[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await settle();
    const originalCount = document.documentElement.dataset.captureCount;
    const geometry = panels.map(panel => {
      const img = panel.querySelector('img')!,
        rect = img.getBoundingClientRect(),
        box = panel.getBoundingClientRect();
      return {
        img,
        frameWidth: box.width - panel.clientLeft * 2,
        frameHeight: box.height - panel.clientTop * 2,
        x: rect.left - box.left - panel.clientLeft,
        y: rect.top - box.top - panel.clientTop,
        width: rect.width,
        height: rect.height,
      };
    });
    button('Exporter la comparaison').click();
    button('Exporter la comparaison')?.click();
    // Changing the view during PNG encoding must not change the click-time export.
    button('Vue entière').click();
    await waitFor(() => downloads.length === 1 && !button('Exporter la comparaison')?.disabled);
    const downloaded = downloads[0]!,
      blob = await downloaded.blob;
    check(
      blob.type === 'image/png' && downloaded.filename === 'makeup-lab-comparaison-softbox-rembrandt-350pct.png',
      'Nom ou format du téléchargement incorrect',
    );
    check(
      labels.includes('A · Studio doux') &&
        labels.includes('B · Rembrandt') &&
        labels.some(text => text.includes('350 %')),
      'Noms ou zoom absents de l’image',
    );
    const bitmap = await createImageBitmap(blob),
      output = document.createElement('canvas');
    output.width = bitmap.width;
    output.height = bitmap.height;
    const context = output.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const panelWidth = (output.width - 72) / 2,
      panelHeight = output.height - 156;
    let maxError = 0;
    geometry.forEach((item, index) => {
      const expected = document.createElement('canvas');
      expected.width = panelWidth;
      expected.height = panelHeight;
      const paint = expected.getContext('2d')!;
      paint.fillStyle = '#e7e7e3';
      paint.fillRect(0, 0, panelWidth, panelHeight);
      paint.scale(panelWidth / item.frameWidth, panelHeight / item.frameHeight);
      paint.drawImage(item.img, item.x, item.y, item.width, item.height);
      const actualPixels = context.getImageData(24 + index * (panelWidth + 24), 132, panelWidth, panelHeight).data;
      const expectedPixels = paint.getImageData(0, 0, panelWidth, panelHeight).data;
      for (let pixel = 0; pixel < actualPixels.length; pixel++)
        maxError = Math.max(maxError, Math.abs(actualPixels[pixel]! - expectedPixels[pixel]!));
    });
    check(maxError <= 2, `Le PNG diffère du cadrage affiché : ${maxError}/255`);
    check(document.documentElement.dataset.captureCount === originalCount, 'L’export a relancé le Studio');
    const preview = document.createElement('img');
    preview.id = 'export-image';
    preview.alt = 'PNG de comparaison exporté à 350 %';
    preview.src = output.toDataURL('image/png');
    preview.style.maxWidth = '100%';
    document.body.append(preview);
    HTMLImageElement.prototype.decode = function () {
      return Promise.reject(new Error('Échec de décodage simulé'));
    };
    await click('Exporter la comparaison');
    await waitFor(
      () => !!document.querySelector('.lighting-comparison-export')?.textContent?.includes('Export impossible'),
    );
    check(
      downloads.length === 1 && !button('Exporter la comparaison').disabled,
      'L’erreur empêche de réessayer ou produit un fichier',
    );
    HTMLImageElement.prototype.decode = nativeDecode;
    await click('Exporter la comparaison');
    await waitFor(() => downloads.length === 2);
    await waitFor(() => !button('Exporter la comparaison').disabled);
    let releaseBlob: (() => void) | undefined;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      releaseBlob = () => nativeBlob.call(this, callback, type, quality);
    };
    await click('Exporter la comparaison');
    await waitFor(() => !!releaseBlob);
    await click('Fermer le guide des éclairages');
    releaseBlob!();
    await settle();
    await settle();
    check(downloads.length === 2, 'Fermer le guide laisse partir un téléchargement tardif');
    report.textContent = JSON.stringify(
      {
        passed: true,
        width: output.width,
        height: output.height,
        filename: downloaded.filename,
        maxPixelError: maxError,
        labels: ['Studio doux', 'Rembrandt'],
        zoom: 350,
        translatedCrop: true,
        snapshotAtClick: true,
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
    HTMLAnchorElement.prototype.click = nativeClick;
    HTMLImageElement.prototype.decode = nativeDecode;
    CanvasRenderingContext2D.prototype.fillText = nativeText;
    HTMLCanvasElement.prototype.toBlob = nativeBlob;
  }
}
