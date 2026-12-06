import { useEffect, useState } from 'react';
import { MOBILE_LAYOUT } from './graphics-quality';
import { paintsAt, type WorkflowStepId } from './workflow-steps';

export type MobileTab = 'character' | 'makeup' | 'layers' | 'render';
export type MobilePanel = 'inspector' | 'tools' | null;
export const mobileTabFor = (step: WorkflowStepId): MobileTab =>
  step === 'render' || step === 'lighting' ? 'render' : paintsAt(step) || step === 'styles' ? 'makeup' : 'character';
export function useMobileLayout() {
  const [mobile, setMobile] = useState(() => matchMedia(MOBILE_LAYOUT).matches);
  useEffect(() => {
    const query = matchMedia(MOBILE_LAYOUT),
      change = () => setMobile(query.matches);
    query.addEventListener('change', change);
    change();
    return () => query.removeEventListener('change', change);
  }, []);
  return mobile;
}
