import { useId } from 'react';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface InterviewDomainOption {
  id: string;
  label: string;
  description: string;
}

export interface InterviewDomainsData {
  domains: InterviewDomainOption[];
  recommended: string;
  reason: string;
  targetRole: string | null;
  academicStream?: string;
  defaultTargetRole?: string;
}

interface DomainSelectorProps extends Omit<InterviewDomainsData, 'targetRole'> {
  value: string;
  targetRole?: string | null;
  onChange: (domainId: string) => void;
  className?: string;
}

export function DomainSelector({ domains, value, recommended, reason, onChange, className }: DomainSelectorProps) {
  const id = useId();
  const selected = domains.find(item => item.id === value);
  return <div className={cn('space-y-2', className)}>
    <label className="text-sm font-semibold" htmlFor={id}>Interview focus</label>
    <select id={id} className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3 text-sm"
      value={value} onChange={event => onChange(event.target.value)}>
      {domains.map(item => <option key={item.id} value={item.id}>
        {item.label}{item.id === recommended ? ' · Suggested' : ''}
      </option>)}
    </select>
    <div className="flex items-start gap-2 text-sm leading-relaxed text-text-muted">
      {value === recommended && <Sparkles className="mt-0.5 shrink-0 text-primary" size={16} />}
      {value === recommended ? reason : selected?.description}
    </div>
  </div>;
}
