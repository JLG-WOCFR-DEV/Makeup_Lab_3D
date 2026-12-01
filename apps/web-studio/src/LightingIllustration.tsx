import { useId } from 'react';
import type { LightingDefinition } from './lighting';
import { LIGHTING_GUIDE, type LightSymbol } from './lighting-guide';

function SourceSymbol({ kind }: { kind: LightSymbol }) {
  switch (kind) {
    case 'ring':
      return (
        <>
          <circle r="17" fill="none" stroke="currentColor" strokeWidth="7" />
          <circle r="11" fill="none" stroke="#555951" />
        </>
      );
    case 'dish':
      return (
        <>
          <ellipse rx="24" ry="15" fill="currentColor" />
          <ellipse rx="21" ry="12" fill="none" stroke="#fff" strokeOpacity=".65" />
          <ellipse rx="7" ry="5" fill="#5d625b" />
        </>
      );
    case 'sun':
      return (
        <>
          <circle r="11" fill="currentColor" />
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} d="M0 -16v-5" transform={`rotate(${i * 45})`} stroke="currentColor" strokeWidth="2" />
          ))}
        </>
      );
    case 'sky':
      return (
        <path
          d="M-29 8C-42 7-40-8-28-10C-26-24-6-27 1-15C16-24 29-14 28-4C43-1 40 12 27 12H-27Z"
          fill="currentColor"
          stroke="#758c96"
        />
      );
    case 'bulbs':
      return (
        <>
          <rect x="-23" y="-27" width="46" height="54" rx="4" fill="#bfc9c5" stroke="#555951" />
          {[-1, 0, 1].flatMap(y =>
            [-1, 1].map(x => <circle key={`${x},${y}`} cx={x * 23} cy={y * 21} r="4" fill="currentColor" />),
          )}
          <path d="m-12 12 16-24m-8 29 16-24" stroke="#e8eeea" strokeWidth="2" />
        </>
      );
    case 'window':
      return (
        <>
          <rect x="-24" y="-29" width="48" height="58" rx="2" fill="currentColor" stroke="#555951" strokeWidth="3" />
          <path d="M0-28V28M-23 0H23" stroke="#fdfdfb" strokeWidth="3" />
        </>
      );
    case 'lamp':
      return (
        <>
          <path d="M-13-19H13L23 8H-23Z" fill="currentColor" stroke="#555951" />
          <path d="M0 8V28M-12 28H12" stroke="#555951" strokeWidth="2" />
        </>
      );
    case 'ceiling':
      return (
        <>
          <path d="M-29-10 19-15 29 10-19 15Z" fill="currentColor" stroke="#73796e" />
          <path d="m-21-5 38-4m-34 9 38-4m-34 9 38-4" stroke="#fff" strokeWidth="2" />
        </>
      );
    case 'reflector':
      return (
        <>
          <ellipse rx="30" ry="11" fill="#fdfdfb" stroke="#92958a" strokeWidth="2" />
          <ellipse rx="25" ry="7" fill="currentColor" fillOpacity=".25" />
        </>
      );
    case 'strip':
      return (
        <>
          <rect x="-8" y="-29" width="16" height="58" rx="3" fill="#555951" />
          <rect x="-5" y="-26" width="10" height="52" rx="1" fill="currentColor" />
        </>
      );
    case 'softbox':
      return (
        <>
          <path d="M-18-24H18L24-16V16L18 24H-18L-24 16V-16Z" fill="#555951" />
          <path d="M-15-20H15L20-13V13L15 20H-15L-20 13V-13Z" fill="currentColor" />
        </>
      );
  }
}

/** Oblique diagram of the preset's actual panel directions, not a photometric preview. */
export function LightingIllustration({ preset, compact = false }: { preset: LightingDefinition; compact?: boolean }) {
  const id = useId(),
    guide = LIGHTING_GUIDE[preset.id];
  const sources = preset.panels.map((panel, index) => {
    const length = Math.hypot(...panel.direction);
    const [x, y, z] = panel.direction.map(value => value / length) as [number, number, number];
    const dx = x * 125 + z * 30,
      dy = -y * 89 + z * 47;
    // Keep equipment clear of the bust in this schematic projection.
    const spacing = Math.max(1, 70 / Math.hypot(dx, dy));
    return {
      x: 153 + dx * spacing,
      y: 115 + dy * spacing,
      floorY: 195 + z * 39,
      guide: guide.sources[index]!,
      index,
      behind: z < 0,
    };
  });
  const sourceDrawing = (source: (typeof sources)[number]) => (
    <g key={source.index} color={source.guide.color ?? '#eddaa9'}>
      <path d={`M${source.x} ${source.y} L137 113 L166 132Z`} fill="currentColor" opacity=".23" />
      <path d={`M${source.x} ${source.y}L153 122`} stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
      {!['sky', 'sun', 'ceiling'].includes(source.guide.symbol) && (
        <path d={`M${source.x} ${source.y}V${source.floorY}m-9 3 9-3 9 3`} stroke="#9c9e93" fill="none" />
      )}
      <g transform={`translate(${source.x} ${source.y}) scale(${compact ? 0.82 : 0.9})`}>
        <SourceSymbol kind={source.guide.symbol} />
      </g>
      {!compact && (
        <g transform={`translate(${source.x + 24} ${source.y - 21})`}>
          <circle r="10" fill="#fdfdfb" stroke="#b6b9ae" />
          <text textAnchor="middle" y="3.5" fill="#292b26" fontSize="11" fontWeight="600">
            {source.index + 1}
          </text>
        </g>
      )}
    </g>
  );
  return (
    <svg
      className="lighting-illustration"
      viewBox="0 -30 320 290"
      role={compact ? undefined : 'img'}
      aria-hidden={compact || undefined}
      aria-labelledby={compact ? undefined : `${id}-title`}
      aria-describedby={compact ? undefined : `${id}-desc`}
    >
      {!compact && <title id={`${id}-title`}>Disposition des sources : {preset.label}</title>}
      {!compact && (
        <desc id={`${id}-desc`}>
          {guide.sources.map((source, i) => `${i + 1}. ${source.label}`).join('. ')}. {guide.effect}
        </desc>
      )}
      <defs>
        <linearGradient id={`${id}-head`} x1="0" x2="1">
          <stop stopColor="#adb3a6" />
          <stop offset=".55" stopColor="#e0e2d4" />
          <stop offset="1" stopColor="#c4c9b9" />
        </linearGradient>
      </defs>
      <path d="M20 185 133 145 302 198 187 245Z" fill="#e8e9e1" stroke="#d8dbcf" />
      <path d="m59 199 113-40m-74 53 113-40m-74 53 113-40M58 172l169 53M96 159l169 53" stroke="#d8dbcf" fill="none" />
      {!compact && (
        <text x="17" y="151" fill="#686962" fontSize="10">
          Arrière
        </text>
      )}
      {sources.filter(source => source.behind).map(sourceDrawing)}
      <ellipse cx="154" cy="198" rx="36" ry="10" fill="#babfb0" opacity=".5" />
      <path
        d="M119 193v-12q0-12 23-18v-22h20v22q27 5 28 20v10q-35 13-71 0Z"
        fill={`url(#${id}-head)`}
        stroke="#8c9584"
      />
      <path
        d="M134 111q-2-29 20-30q23 0 24 25l-1 9 8 10-8 3q-1 22-18 22q-20-4-25-24Z"
        fill={`url(#${id}-head)`}
        stroke="#8c9584"
      />
      <path d="M166 110h6m-4 26h7m-32-16q-6-7-6 2t8 9" fill="none" stroke="#8c9584" strokeLinecap="round" />
      {sources.filter(source => !source.behind).map(sourceDrawing)}
      <path d="m219 219-34-32" stroke="#8d9587" strokeDasharray="3 4" />
      <g transform="translate(231 224) rotate(24)">
        <rect x="-12" y="-8" width="24" height="16" rx="3" fill="#697561" />
        <circle r="5" fill="#dfe6d7" />
        <path d="M-7-8v-4h9v4" fill="#697561" />
      </g>
      {!compact && (
        <text x="252" y="239" fill="#686962" fontSize="10" textAnchor="middle">
          Caméra · face
        </text>
      )}
    </svg>
  );
}
