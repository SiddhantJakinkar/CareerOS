import { Link } from 'react-router-dom';
import { ArrowRight, ChartNoAxesCombined } from 'lucide-react';
import { AreaChart, Area, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn, formatDate } from '@/lib/utils';
import { scoreTrend, type Entry } from '@/lib/reports';
import { series, seriesKeys, type Series } from './series';

export function ScoreHistory({ entries, type, onChange }: {
  entries: Entry[]; type: Series; onChange: (type: Series) => void;
}) {
  const points = scoreTrend(entries, type);
  const current = series[type];
  const latest = points.at(-1);
  const previous = points.at(-2);
  const change = latest && previous ? latest.score - previous.score : null;
  const best = points.reduce((high, row) => Math.max(high, row.score), 0);
  const singleDay = latest && formatDate(latest.date) === formatDate(points[0].date);
  const label = new Intl.DateTimeFormat('en-US', singleDay
    ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' });
  return <Card className="flex flex-col">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Score history</h2>
      <div className="flex w-full rounded-xl bg-background p-1 sm:w-auto" role="group" aria-label="Score type">
        {seriesKeys.map(key => <button key={key} type="button" aria-pressed={key === type}
          className={cn('min-h-10 flex-auto whitespace-nowrap rounded-lg px-1 text-xs font-semibold sm:px-3 sm:text-sm',
            key === type ? 'bg-surface text-primary shadow-sm' : 'text-text-muted hover:text-primary')}
          onClick={() => onChange(key)}>{series[key].title}</button>)}
      </div>
    </div>
    {latest ? <>
      <div className="my-5 flex items-start justify-between gap-3" aria-live="polite">
        <div>
          <span className="block text-sm text-text-muted">Latest score</span>
          <div className="flex flex-wrap items-center gap-x-3">
            <strong className="text-3xl tracking-tight">{latest.score}%</strong>
            {change !== null && <span className={cn('text-xs font-semibold', change > 0 ? 'text-success' : change < 0 ? 'text-warning' : 'text-text-muted')}>
              {change > 0 && '+'}{change} {Math.abs(change) === 1 ? 'point' : 'points'} vs previous
            </span>}
          </div>
        </div>
        <div className="flex shrink-0 gap-4 text-right text-sm text-text-muted sm:gap-7">
          <div>Best<strong className="mt-1 block text-xl text-text-primary">{best}%</strong></div>
          <div>Attempts<strong className="mt-1 block text-xl text-text-primary">{points.length}</strong></div>
        </div>
      </div>
      {points.length > 1 ? <div className="h-[190px] min-w-0" role="group" aria-label={current.title + ' scores from oldest to newest'}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 270, height: 190 }}>
          <AreaChart data={points} margin={{ left: -21, right: 23, top: 6 }}>
            <defs>
              <linearGradient id="history-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={current.color} stopOpacity={0.23} />
                <stop offset="100%" stopColor={current.color} stopOpacity={0.015} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="4 4" vertical={false} />
            <XAxis dataKey="date" tickFormatter={value => label.format(new Date(value))}
              interval="preserveStartEnd" minTickGap={20} tickMargin={9} tickLine={false} axisLine={false} fontSize={12} stroke="var(--color-text-muted)" />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} fontSize={12} tickLine={false} axisLine={false} stroke="var(--color-text-muted)" />
            <Tooltip content={({ active, payload }) => {
              const item = payload?.[0]?.payload as Entry | undefined;
              return active && item ? <div className="glass-card max-w-48 p-3 text-sm">
                <p className="text-xs text-text-muted">{formatDate(item.date)} · {new Date(item.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</p>
                <strong>{item.title} · {item.score}%</strong>
              </div> : null;
            }} />
            <Area name="Score" type="linear" dataKey="score" stroke={current.color} strokeWidth={2.5}
              isAnimationActive={false} dot={points.length < 25 ? { r: 3.5, strokeWidth: 2, fill: 'var(--color-surface)' } : false}
              fill="url(#history-fill)" />
          </AreaChart>
        </ResponsiveContainer>
      </div> : <div className="my-auto rounded-2xl bg-background p-5">
        <p className="font-semibold">{latest.title} · {formatDate(latest.date)}</p>
        <p className="mt-1 text-sm text-text-muted">Two scores in this period are needed to show a trend.</p>
      </div>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-sm">
        <span className="text-text-muted">{formatDate(points[0].date)}{!singleDay && ' – ' + formatDate(latest.date)}</span>
        <Link className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" to={current.href}>
          {current.action}<ArrowRight size={16} />
        </Link>
      </div>
    </> : <div className="my-auto flex flex-col items-center gap-4 py-8 text-center">
      <ChartNoAxesCombined className="text-primary" size={32} />
      <p className="text-sm text-text-muted">No {type === 'ats' ? 'resume' : type === 'coding' ? 'assessment' : 'interview'} scores in this period.</p>
      <Button asChild><Link to={current.href}>{current.action}<ArrowRight size={16} /></Link></Button>
    </div>}
  </Card>;
}
