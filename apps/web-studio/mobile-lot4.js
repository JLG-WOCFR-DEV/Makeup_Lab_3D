const studio = document.querySelector('#studio');
const start = document.querySelector('#start');
const save = document.querySelector('#save');
const elapsed = document.querySelector('#elapsed');
const status = document.querySelector('#status');
const query = new URLSearchParams(location.search);
const requestedSeconds = Number(query.get('seconds'));
const seconds =
  Number.isInteger(requestedSeconds) && requestedSeconds >= 3 && requestedSeconds < 600 ? requestedSeconds : 600;
if (seconds < 600) start.textContent = `Essai court · ${seconds} s`;
elapsed.max = seconds;

const example = new URL('./', location.href);
example.search = 'step=makeup&example=soft-glam&recette=mobile';
for (const name of ['backend', 'paint', 'textures']) {
  if (query.has(name)) example.searchParams.set(name, query.get(name));
}
studio.src = example.href;
const metrics = () => studio.contentWindow?.readMobileMetrics?.();
const settle = setInterval(() => {
  const current = metrics();
  if (!current?.error && !(current?.interactive && current.strokes > 10)) return;
  clearInterval(settle);
  clearTimeout(deadline);
  start.disabled = !!current.error;
  status.textContent = current.error || `${current.backend} · ${current.paintingBackend}. Soft Glam est prêt.`;
}, 250);
const deadline = setTimeout(() => {
  status.textContent = 'Le chargement de Soft Glam prend plus de temps que prévu.';
}, 120_000);

start.addEventListener(
  'click',
  () => {
    const child = studio.contentWindow;
    const initial = metrics();
    const started = performance.now();
    const sinceStart = () => Math.round(performance.now() - started);
    const listeners = new AbortController();
    const report = {
      version: 2,
      date: new Date().toISOString(),
      browser: navigator.userAgent,
      secureContext: child.isSecureContext,
      screen: { width: screen.width, height: screen.height, dpr: devicePixelRatio },
      look: 'soft-glam',
      initialStrokes: initial.strokes,
      seconds,
      shortRun: seconds < 600,
      backend: initial.backend,
      paintingBackend: initial.paintingBackend,
      adapter: initial.adapter,
      options: example.search,
      samples: [],
      touch: [],
      hidden: [],
    };
    start.disabled = true;
    let visibilityRevision = 0;
    let foregroundBefore = 0;
    let visibleSince = document.hidden ? null : started;
    const foregroundAt = now => foregroundBefore + (visibleSince === null ? 0 : now - visibleSince);
    const showActivity = () => {
      status.textContent = document.hidden ? 'Mesure suspendue en arrière-plan.' : 'Mesure en cours.';
    };
    showActivity();
    if (document.hidden) report.hidden.push({ ms: 0, state: document.visibilityState });
    document.addEventListener(
      'visibilitychange',
      () => {
        visibilityRevision++;
        const now = performance.now();
        foregroundBefore = foregroundAt(now);
        visibleSince = document.hidden ? null : now;
        report.hidden.push({ ms: sinceStart(), state: document.visibilityState });
        showActivity();
      },
      { signal: listeners.signal },
    );
    child.document.addEventListener(
      'pointerdown',
      event => {
        if (
          !event.isTrusted ||
          event.pointerType !== 'touch' ||
          !event.isPrimary ||
          !event.target.closest?.('.stage canvas')
        )
          return;
        if (document.hidden) return;
        const at = sinceStart();
        const begin = performance.now(),
          revision = visibilityRevision;
        child.requestAnimationFrame(() =>
          child.requestAnimationFrame(() => {
            if (!listeners.signal.aborted && revision === visibilityRevision)
              report.touch.push({ ms: at, twoAnimationFramesMs: performance.now() - begin });
          }),
        );
      },
      { capture: true, passive: true, signal: listeners.signal },
    );

    const percentile = (values, fraction) => {
      const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
      return sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
    };
    const sample = () => {
      const current = metrics();
      const ms = sinceStart();
      const error = current?.error || (!current && 'Le studio a été fermé.');
      const foregroundMs = Math.round(foregroundAt(performance.now()));
      elapsed.value = Math.min(seconds, foregroundMs / 1000);
      if (current && !document.hidden)
        report.samples.push({
          ms,
          foregroundMs,
          fps: current.fps,
          p95FrameMs: current.p95FrameMs,
          strokes: current.strokes,
          dpr: current.dpr,
          resolution: current.resolution,
          atlasBytes: current.textureBytes,
          heapUsedBytes: child.performance.memory?.usedJSHeapSize ?? null,
        });
      if (!error && foregroundMs < seconds * 1000) return;
      clearInterval(timer);
      listeners.abort();
      report.completed = !error && foregroundMs >= seconds * 1000;
      report.foregroundMs = foregroundMs;
      report.endedMs = ms;
      report.error = error || null;
      report.summary = {
        fpsP10: percentile(
          report.samples.map(row => row.fps),
          0.1,
        ),
        frameP95PerSampleP90Ms: percentile(
          report.samples.map(row => row.p95FrameMs),
          0.9,
        ),
        touchCount: report.touch.length,
        touchTwoAnimationFramesP95Ms: percentile(
          report.touch.map(item => item.twoAnimationFramesMs),
          0.95,
        ),
        strokesAdded: current ? current.strokes - initial.strokes : null,
      };
      document.querySelector('#observations').hidden = false;
      save.hidden = false;
      status.textContent =
        error || (report.hidden.length ? 'Relevé terminé avec passage en arrière-plan.' : 'Relevé terminé.');
    };
    const timer = setInterval(sample, 1000);
    sample();
    save.addEventListener('click', () => {
      report.observations = {
        appareil: document.querySelector('#appareil').value.trim() || null,
        chauffeRessentie: document.querySelector('#chauffe').value || null,
        retardRessenti: document.querySelector('#retard').value || null,
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
      const file = document.createElement('a');
      file.href = url;
      file.download = `makeup-lab-mobile-${report.date.replaceAll(':', '-')}.json`;
      file.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  },
  { once: true },
);
