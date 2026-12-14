import { describe, expect, it } from 'vitest';
import {
  DIAGNOSTIC_FORMAT,
  buildDiagnosticReport,
  sanitizeDiagnosticText,
} from '../apps/web-studio/src/diagnostic-report';

describe('diagnostic-report (A08)', () => {
  it('expurge les chemins privés, URLs et doubles points sans dénaturer les erreurs utiles', () => {
    expect(sanitizeDiagnosticText('')).toBeNull();
    expect(sanitizeDiagnosticText(null)).toBeNull();
    expect(sanitizeDiagnosticText('Device was destroyed..')).toBe('Device was destroyed.');
    expect(sanitizeDiagnosticText('Échec /Users/alice/Makeup/secret.png et C:\\Users\\Alice\\file.glb')).toBe(
      'Échec [chemin-masque] et [chemin-masque]',
    );
    expect(
      sanitizeDiagnosticText('Connexion http://localhost:5194/assets/private.glb ou file:///Volumes/Dev/test'),
    ).toBe('Connexion [url-masquee] ou [url-masquee]');
  });

  it('construit un rapport makeup-diagnostic-v1 par liste blanche sans aucune fuite de look ou de portrait', () => {
    const rawSnapshotWithExtras = {
      backend: 'WebGPU',
      paintingBackend: 'WebGPU compute',
      adapter: 'Apple M4 · /Users/alice/driver',
      compute: { status: 'passed', detail: 'OK depuis https://internal.local/probe' },
      resolution: '1280 × 800',
      dpr: 2,
      triangles: 59426,
      textureBytes: 12_345_678,
      avatarBytes: 24_000_000,
      fps: 60,
      p95FrameMs: 16.2,
      p99FrameMs: 18.4,
      maxFrameMs: 24.1,
      lastPaintMs: 1.2,
      lastComposeMs: 0.9,
      renderIdle: false,
      ready: false,
      strokes: 4,
      error: 'Connexion au GPU perdue : Device was destroyed..',
      browError: null,
      paintMapping: 'applied',
      // Champs qui ne doivent jamais se retrouver dans le rapport exporté :
      faceProfile: { jawWidth: 0.42 },
      metahumanFace: 'ada-portrait-secret',
      hover: { label: 'Joue droite', allowed: true },
      uv: { u: 0.25, v: 0.5 },
      region: 'rightCheek',
    };

    const report = buildDiagnosticReport({
      snapshot: rawSnapshotWithExtras,
      rawDiagnostics: {
        three: '188',
        interactive: false,
        gpuCells: 1_048_576,
        cpuPaintFields: 0,
        replay: {
          cacheEntries: 2,
          cacheBytes: 4096,
          cacheBudget: 64_000_000,
          cacheEvictions: 0,
          captureErrors: 0,
          scheduler: 'adaptive',
        },
        // Champs supplémentaires ignorés par la liste blanche :
        ...({ browser: 'Mozilla/5.0 SecretUserAgent', look: { title: 'Look Prive Secret' } } as Record<
          string,
          unknown
        >),
      },
      step: 'lips',
      mobile: false,
      graphics: 'high',
      pigmentModel: 'pigment-km-v1',
      lookSchemaVersion: '0.25.0',
      draft: {
        state: 'interrupted',
        savedAt: 1_700_000_000_000,
        unsaved: true,
        error: 'Échec à /Volumes/Dev/Code/secret',
      },
    });

    expect(report.format).toBe(DIAGNOSTIC_FORMAT);
    expect(report.versions.three).toBe('188');
    expect(report.versions.lookSchemaVersion).toBe('0.25.0');
    expect(report.capabilities.adapter).toBe('Apple M4 · [chemin-masque]');
    expect(report.capabilities.compute.detail).toBe('OK depuis [url-masquee]');
    expect(report.errors.studioError).toBe('Connexion au GPU perdue : Device was destroyed.');
    expect(report.errors.draftError).toBe('Échec à [chemin-masque]');
    expect(report.session.strokesCount).toBe(4);
    expect(report.session.draftState).toBe('interrupted');

    const serialized = JSON.stringify(report);
    for (const forbidden of [
      'faceProfile',
      'metahumanFace',
      'ada-portrait-secret',
      'Look Prive Secret',
      'SecretUserAgent',
      'hover',
      'products',
      'faceGems',
      '/Users/alice',
      '/Volumes/Dev',
      'internal.local',
      'Device was destroyed..',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
