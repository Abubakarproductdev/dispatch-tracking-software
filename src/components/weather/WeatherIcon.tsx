import type { WxHour } from '@/types/weather';

const LABELS: Record<WxHour['icon'], string> = {
  clear: 'Clear', cloud: 'Cloudy', rain: 'Rain', snow: 'Snow', mix: 'Rain and snow', ice: 'Ice', thunder: 'Thunderstorm', fog: 'Fog', wind: 'Wind',
};

/** A small drawn weather picture. Moves gently unless the user asked for less motion. */
export function WeatherIcon({ icon, size = 40, title }: { icon: WxHour['icon']; size?: number; title?: string }) {
  const cloud = <path d="M12 30h20a7 7 0 0 0 0-14 10 10 0 0 0-19-2 7.5 7.5 0 0 0-1 16z" className="fill-slate-300 dark:fill-slate-500" />;
  const drops = (cls: string, shape: 'drop' | 'flake' | 'pellet') =>
    [14, 22, 30].map((x, i) => (
      <g key={x} className="wx-fall" style={{ animationDelay: `${i * 0.45}s` }}>
        {shape === 'drop' && <path d={`M${x} 33 l-1.6 4 a1.7 1.7 0 0 0 3.2 0z`} className={cls} />}
        {shape === 'flake' && <text x={x - 3} y={39} fontSize="8" className={cls}>✻</text>}
        {shape === 'pellet' && <circle cx={x} cy={36} r="1.8" className={cls} />}
      </g>
    ));
  return (
    <svg viewBox="0 0 44 44" width={size} height={size} role="img" aria-label={title ?? LABELS[icon]} className="shrink-0">
      <title>{title ?? LABELS[icon]}</title>
      {icon === 'clear' && (
        <g className="wx-spin">
          <circle cx="22" cy="22" r="8" className="fill-amber-400" />
          {Array.from({ length: 8 }, (_, i) => (
            <line key={i} x1="22" y1="6" x2="22" y2="10" strokeWidth="2.5" strokeLinecap="round" className="stroke-amber-400" transform={`rotate(${i * 45} 22 22)`} />
          ))}
        </g>
      )}
      {icon === 'cloud' && (
        <g className="wx-drift">
          <circle cx="30" cy="14" r="6" className="fill-amber-300" />
          {cloud}
        </g>
      )}
      {icon === 'rain' && (
        <>
          {cloud}
          {drops('fill-sky-500', 'drop')}
        </>
      )}
      {icon === 'snow' && (
        <>
          {cloud}
          {drops('fill-sky-400 dark:fill-sky-200', 'flake')}
        </>
      )}
      {icon === 'mix' && (
        <>
          {cloud}
          <g className="wx-fall"><path d="M14 33 l-1.6 4 a1.7 1.7 0 0 0 3.2 0z" className="fill-sky-500" /></g>
          <g className="wx-fall" style={{ animationDelay: '0.5s' }}><text x="19" y="39" fontSize="8" className="fill-sky-400">✻</text></g>
          <g className="wx-fall" style={{ animationDelay: '0.9s' }}><path d="M30 33 l-1.6 4 a1.7 1.7 0 0 0 3.2 0z" className="fill-sky-500" /></g>
        </>
      )}
      {icon === 'ice' && (
        <>
          {cloud}
          {drops('fill-cyan-500', 'pellet')}
          <rect x="8" y="40" width="28" height="2.5" rx="1.2" className="fill-cyan-300" />
        </>
      )}
      {icon === 'thunder' && (
        <>
          <path d="M12 26h20a7 7 0 0 0 0-14 10 10 0 0 0-19-2 7.5 7.5 0 0 0-1 16z" className="fill-slate-400 dark:fill-slate-500" />
          <path d="M23 24l-5 9h5l-3 8 9-11h-5l3-6z" className="wx-flash fill-amber-400" />
        </>
      )}
      {icon === 'fog' && (
        <g className="wx-drift">
          {[14, 21, 28, 35].map((y, i) => (
            <line key={y} x1={8 + (i % 2) * 3} y1={y} x2={36 - (i % 2) * 3} y2={y} strokeWidth="3" strokeLinecap="round" className="stroke-slate-400" />
          ))}
        </g>
      )}
      {icon === 'wind' && (
        <g className="wx-drift" fill="none" strokeWidth="3" strokeLinecap="round">
          <path d="M6 16h22a5 5 0 1 0-5-5" className="stroke-sky-500" />
          <path d="M6 24h30a5 5 0 1 1-5 5" className="stroke-sky-400" />
          <path d="M6 32h16" className="stroke-sky-300" />
        </g>
      )}
    </svg>
  );
}

/** Coloured dot and word for a risk level. */
export const LEVEL_STYLE = {
  red: { dot: 'bg-red-600', ring: 'ring-red-600', text: 'text-red-700 dark:text-red-300', soft: 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40', word: 'Danger' },
  amber: { dot: 'bg-amber-500', ring: 'ring-amber-500', text: 'text-amber-800 dark:text-amber-300', soft: 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40', word: 'Caution' },
  green: { dot: 'bg-emerald-600', ring: 'ring-emerald-600', text: 'text-emerald-700 dark:text-emerald-300', soft: 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40', word: 'No warnings' },
} as const;
