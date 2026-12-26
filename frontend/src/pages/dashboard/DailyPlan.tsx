import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, CalendarDays } from 'lucide-react';
import { Card, CardTitle } from '@/components/ui/card';
import { useRoadmaps } from '@/hooks/useRoadmaps';
import { currentRoadmap, dailyTasks, type PlanTask } from '@/lib/dailyPlan';
import { useAuthStore } from '@/store';
import type { DashboardData } from '@/types';

function readDone(storageKey: string, day: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (value?.day === day && Array.isArray(value.keys)) return value.keys.filter((key: unknown) => typeof key === 'string');
  } catch {
    // Private browsing can disable local storage. Keep the active checklist usable.
  }
  return [];
}

function Checklist({ tasks, day, userId }: { tasks: PlanTask[]; day: string; userId: string }) {
  const storageKey = 'careeros-plan-' + userId;
  const [done, setDone] = useState(() => readDone(storageKey, day));
  const [temporary, setTemporary] = useState(false);
  const remaining = tasks.filter(task => !done.includes(task.key));
  const minutes = remaining.reduce((sum, task) => sum + task.minutes, 0);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey) setDone(readDone(storageKey, day));
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storageKey, day]);

  function toggle(key: string) {
    const keys = done.includes(key) ? done.filter(item => item !== key) : [...done, key];
    setDone(keys);
    try {
      localStorage.setItem(storageKey, JSON.stringify({ day, keys }));
    } catch {
      setTemporary(true);
    }
  }

  return (
    <Card className="daily-plan">
      <div className="panel-top">
        <div className="flex items-center gap-2">
          <CalendarDays className="text-primary" size={20} />
          <CardTitle>Today’s plan</CardTitle>
        </div>
        <span aria-live="polite" className="text-sm font-semibold text-primary">
          {remaining.length ? (tasks.length - remaining.length) + ' of ' + tasks.length + ' done' : 'All done for today'}
        </span>
      </div>
      <div className="mb-2 flex gap-1.5" aria-hidden>
        {tasks.map((task, index) =>
          <span key={task.key} className={'h-1.5 flex-1 rounded-full ' + (index < tasks.length - remaining.length ? 'bg-success' : 'bg-surface-hover')} />)}
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
        <span>{minutes ? 'About ' + minutes + ' min left' : 'Take a break. Your next plan starts tomorrow.'}</span>
        <span>{temporary ? 'Changes last for this visit' : 'Checked off on this device'}</span>
      </div>
      {tasks.map(task => {
        const checked = done.includes(task.key);
        return (
          <div key={task.key} className="flex items-center gap-2 border-b border-border last:border-0">
            <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 text-sm font-semibold">
              <span className="relative grid size-5 shrink-0 place-items-center">
                <input type="checkbox" checked={checked} onChange={() => toggle(task.key)}
                  className="size-5 cursor-pointer appearance-none rounded-md border border-text-muted/60 checked:border-action checked:bg-action" />
                {checked && <Check className="pointer-events-none absolute text-white" size={14} strokeWidth={3} />}
              </span>
              <span className={checked ? 'text-text-muted line-through' : ''}>{task.title}</span>
            </label>
            <span className="shrink-0 text-xs text-text-muted">{task.minutes} min</span>
            <Link to={task.href} aria-label={'Open task · ' + task.title}
              className="grid size-10 shrink-0 place-items-center rounded-full text-primary transition-colors hover:bg-primary/10">
              <ArrowUpRight size={18} />
            </Link>
          </div>
        );
      })}
    </Card>
  );
}

export function DailyPlan({ data, userId }: { data: DashboardData; userId: string }) {
  const role = useAuthStore(state => state.profile?.careerPreferences?.targetRole);
  const { data: plans } = useRoadmaps();
  const [day, setDay] = useState(() => new Date().toDateString());
  useEffect(() => {
    const refresh = () => setDay(new Date().toDateString());
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(refresh, Math.max(1, midnight.getTime() - Date.now() + 100));
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [day]);

  return <Checklist key={userId + day} day={day} userId={userId}
    tasks={dailyTasks(data, role, currentRoadmap(plans ?? [], role))} />;
}
