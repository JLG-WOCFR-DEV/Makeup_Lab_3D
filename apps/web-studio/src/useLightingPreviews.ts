import { useEffect, useState } from 'react';
import type { LightingPreset } from './lighting';
import type { CaptureLightingPreviews, LightingFraming, LightingPortraits } from './lighting-previews';

/** Captures live only as long as their view; closing or leaving cancels the pending lot. */
export function useLightingPreviews(
  capture: CaptureLightingPreviews,
  presets?: readonly LightingPreset[],
  height: 480 | 960 = 480,
) {
  const [portraits, setPortraits] = useState<LightingPortraits>({});
  const [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [framing, setFraming] = useState<LightingFraming>({});
  useEffect(() => {
    const controller = new AbortController();
    void capture({
      signal: controller.signal,
      presets,
      height,
      onFraming: value => {
        if (!controller.signal.aborted) setFraming(value);
      },
      onPreview: (id, image) => {
        if (!controller.signal.aborted) setPortraits(previous => ({ ...previous, [id]: image }));
      },
    })
      .then(() => {
        if (!controller.signal.aborted) setLoading(false);
      })
      .catch(reason => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : String(reason));
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [capture, presets, height, revision]);
  const refresh = () => {
    setPortraits({});
    setFraming({});
    setError('');
    setLoading(true);
    setRevision(value => value + 1);
  };
  return { portraits, framing, loading, error, revision, refresh };
}
