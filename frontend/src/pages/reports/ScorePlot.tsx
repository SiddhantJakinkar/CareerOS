import { useId, useState } from 'react';
import type { scoreTrend } from '@/lib/reports';
import { formatDate } from '@/lib/utils';

const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

// ScoreHistory renders the empty and single-attempt cases separately.
export function ScorePlot({ points, title, color, singleDay }: {
  points: ReturnType<typeof scoreTrend>; title: string; color: string; singleDay: boolean;
}) {
  const fillId = useId();
  const [cursor, setCursor] = useState<number | null>(null);
  const last = points.length - 1;
  const index = Math.min(cursor ?? last, last);
  const selected = points[index];
  const x = (i: number) => i * 100 / last;
  const y = (i: number) => 100 - points[i].score;
  const line = points.map((_, i) => x(i) + ',' + y(i)).join(' ');
  const timestamp = formatDate(selected.date) + ' · ' + time.format(new Date(selected.date));
  const labels = last >= 4 ? [0, Math.round(last / 2), last] : [0, last];

  return <div className="h-[190px] min-w-0 rounded-lg pb-8 pl-9 pr-3 pt-2 text-xs text-text-muted focus-within:ring-2 focus-within:ring-primary">
    <div className="relative h-full">
      <div aria-hidden>
        {[0, 25, 50, 75, 100].map(score => <div key={score}
          className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: score + '%' }}>
          <span className="absolute right-full mr-2 w-7 -translate-y-1/2 whitespace-nowrap text-right tabular-nums">{score}</span>
        </div>)}
        {labels.map(i => <span key={i} className={'absolute top-full mt-3 whitespace-nowrap' + (i && i !== last ? ' hidden sm:block' : '')}
          style={{ left: x(i) + '%', transform: 'translateX(-' + x(i) + '%)' }}>
          {(singleDay ? time : day).format(new Date(points[i].date))}
        </span>)}
        <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.23} />
              <stop offset="100%" stopColor={color} stopOpacity={0.015} />
            </linearGradient>
          </defs>
          <polygon points={'0,100 ' + line + ' 100,100'} fill={'url(#' + fillId + ')'} />
          <polyline points={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <svg className="absolute inset-0 h-full w-full overflow-visible" stroke={color} strokeWidth={2} fill="var(--color-surface)">
          {points.length < 25 && points.map((_, i) => <circle key={i} cx={x(i) + '%'} cy={y(i) + '%'} r={3.5} />)}
          {cursor !== null && <circle cx={x(index) + '%'} cy={y(index) + '%'} r={6} />}
        </svg>
        {cursor !== null && <div className="absolute z-10 w-44 max-w-full rounded-xl border border-border bg-surface p-2 shadow-lg"
          style={{ left: 'clamp(0px, calc(' + x(index) + '% - 5.5rem), 100% - 11rem)', [selected.score > 50 ? 'bottom' : 'top']: 0 }}>
          <span>{timestamp}</span>
          <strong className="mt-1 block break-words text-text-primary">{selected.title} · {selected.score}%</strong>
        </div>}
      </div>
      <input type="range" min={0} max={last} value={index}
        className="absolute inset-0 h-full w-full cursor-crosshair opacity-0"
        aria-label={title + ' score history'}
        aria-valuetext={timestamp + ', ' + selected.title + ', ' + selected.score + '%'}
        onFocus={() => setCursor(index)} onBlur={() => setCursor(null)}
        onKeyDown={e => { if (e.key === 'Escape') setCursor(null); }}
        onChange={e => setCursor(e.currentTarget.valueAsNumber)}
        onPointerMove={e => {
          if (e.pointerType !== 'mouse' || e.buttons) return;
          const rect = e.currentTarget.getBoundingClientRect();
          setCursor(Math.max(0, Math.round((e.clientX - rect.left) / rect.width * last)));
        }}
        onPointerLeave={e => { if (document.activeElement !== e.currentTarget) setCursor(null); }} />
    </div>
  </div>;
}
