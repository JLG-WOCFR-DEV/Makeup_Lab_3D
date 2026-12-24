import { Slider } from 'dialkit';
import './dialkit-styles';
import type { BrushSettings } from './brush-presets';

/** Curseurs de la palette de pinceaux, chargés à son ouverture : DialKit reste hors du démarrage. */
export default function BrushDials({
  settings,
  angle,
  onAngle,
  onAdjust,
}: {
  settings: BrushSettings;
  angle: number;
  onAngle: (angle: number) => void;
  onAdjust: (patch: Partial<BrushSettings>) => void;
}) {
  return (
    <>
      <Slider
        label="Orientation · °"
        value={Math.round((angle * 180) / Math.PI)}
        min={-180}
        max={180}
        step={5}
        onChange={value => onAngle((value * Math.PI) / 180)}
      />
      <Slider
        label="Diamètre · UV"
        value={Math.round(settings.radius * 2000)}
        min={12}
        max={180}
        step={2}
        onChange={value => onAdjust({ radius: value / 2000 })}
      />
      <Slider
        label="Pression souris · %"
        value={Math.round(settings.pressure * 100)}
        min={5}
        max={100}
        step={5}
        onChange={value => onAdjust({ pressure: value / 100 })}
      />
      <Slider
        label="Débit"
        value={settings.flow}
        min={0.1}
        max={2}
        step={0.1}
        onChange={value => onAdjust({ flow: value })}
      />
      <Slider
        label="Charge à la recharge · %"
        value={Math.round(settings.brushLoad * 100)}
        min={5}
        max={100}
        step={5}
        onChange={value => onAdjust({ brushLoad: value / 100 })}
      />
    </>
  );
}
