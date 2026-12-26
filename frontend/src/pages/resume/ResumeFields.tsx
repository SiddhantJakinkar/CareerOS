import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { hasEntry, type EntrySection, type ResumeContent, type ResumeEntry } from '@/lib/resumeDraft';

type FieldName = Exclude<keyof ResumeContent, EntrySection | 'accent' | 'template'>;

function Area({ label, value, max, hint, onChange }: {
  label: string; value: string; max: number; hint: string; onChange: (value: string) => void;
}) {
  return (
    <label className="block text-sm font-semibold text-text-secondary">
      {label}
      <textarea rows={4} className="mt-2 block min-h-24 w-full resize-y rounded-xl border border-border bg-surface p-3 text-base font-normal text-text-primary placeholder:text-text-muted focus:border-primary sm:text-sm"
        value={value} maxLength={max} placeholder={hint} onChange={event => onChange(event.target.value)} />
    </label>
  );
}

const fields = {
  experience: ['Position', 'Company', 'experience'],
  projects: ['Project name', 'Tools or project link', 'project'],
  education: ['Degree or course', 'School or university', 'education'],
};

function Entries({ section, entries, onChange }: {
  section: EntrySection; entries: ResumeEntry[]; onChange: (values: ResumeEntry[]) => void;
}) {
  const [title, organization, singular] = fields[section];
  function move(i: number, j: number) {
    const copy = [...entries];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    onChange(copy);
  }
  return (
    <div className="space-y-4">
      {entries.map((entry, index) => {
        function change(values: Partial<ResumeEntry>) {
          onChange(entries.map((item, i) => index === i ? { ...item, ...values } : item));
        }
        return (
          <fieldset key={index} className="min-w-0 space-y-4 border-b border-border pb-5">
            <legend className="sr-only">{singular} {index + 1}</legend>
            <div className="flex items-center gap-1">
              <strong className="mr-auto text-sm capitalize">{singular} {index + 1}</strong>
              <Button size="icon" variant="ghost" aria-label={'Move ' + singular + ' up'} disabled={!index} onClick={() => move(index, index - 1)}><ArrowUp size={16} /></Button>
              <Button size="icon" variant="ghost" aria-label={'Move ' + singular + ' down'} disabled={index === entries.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={16} /></Button>
              <Button size="icon" variant="ghost" aria-label={'Remove ' + singular} className="text-error" onClick={() => {
                if (!hasEntry(entry) || window.confirm('Remove this ' + singular + ' entry from the draft?')) {
                  onChange(entries.filter((_, i) => i !== index));
                }
              }}><Trash2 size={16} /></Button>
            </div>
            <Input label={title} value={entry.title} maxLength={180} onChange={e => change({ title: e.target.value })} />
            <Input label={organization} value={entry.organization} maxLength={180} onChange={e => change({ organization: e.target.value })} />
            <Input label="Dates" value={entry.dates} placeholder="Jun 2025 – Present" maxLength={80} onChange={e => change({ dates: e.target.value })} />
            <Area label="Highlights" value={entry.highlights} max={2500} hint="Write one result per line. What did you do and what changed?" onChange={highlights => change({ highlights })} />
          </fieldset>
        );
      })}
      <Button variant="secondary" className="w-full" disabled={entries.length >= 8} onClick={() => onChange([...entries, {
        title: '', organization: '', dates: '', highlights: '',
      }])}>
        <Plus size={16} /> Add {singular}
      </Button>
    </div>
  );
}

export function ResumeFields({ content, onChange }: {
  content: ResumeContent; onChange: (content: ResumeContent) => void;
}) {
  const [current, setCurrent] = useState('Contact details');
  const field = (name: FieldName) => ({
    value: content[name], onChange: (value: string) => onChange({ ...content, [name]: value }),
  });
  function input(name: FieldName, label: string, maxLength: number, placeholder = '') {
    return <Input label={label} maxLength={maxLength} placeholder={placeholder} value={content[name]}
      onChange={event => field(name).onChange(event.target.value)} />;
  }
  const repeat = (section: EntrySection) => <Entries section={section} entries={content[section]}
    onChange={values => onChange({ ...content, [section]: values })} />;

  const sections = [
    {
      name: 'Contact details', filled: !!(content.name.trim() && content.email.trim()),
      editor: <>
        {input('name', 'Full name', 180)}
        {input('role', 'Target role', 180, 'Role you are applying for')}
        {input('email', 'Email', 254)}
        <div className="grid gap-4 sm:grid-cols-2">
          {input('phone', 'Phone', 50)}
          {input('city', 'Location', 180)}
        </div>
        <Area label="Links" {...field('links')} max={1200} hint="One profile or portfolio URL per line" />
      </>,
    },
    {
      name: 'Profile summary', filled: !!content.summary.trim(),
      editor: <Area label="Summary" {...field('summary')} max={1800}
        hint="Introduce your focus, a relevant strength and one result in two or three sentences." />,
    },
    { name: 'Experience', filled: content.experience.some(hasEntry), editor: repeat('experience') },
    { name: 'Projects', filled: content.projects.some(hasEntry), editor: repeat('projects') },
    { name: 'Education', filled: content.education.some(hasEntry), editor: repeat('education') },
    {
      name: 'Skills & certifications', filled: !!(content.skills.trim() || content.certifications.trim()),
      editor: <>
        <Area label="Skills" {...field('skills')} max={2000} hint="List relevant skills, separated by commas." />
        <Area label="Certifications" {...field('certifications')} max={1500} hint="One certificate per line, with the issuer and year." />
      </>,
    },
  ];
  return (
    <div className="space-y-3">
      {sections.map(({ name, filled, editor }, index) => {
        const active = current === name;
        return (
          <section className="glass-card" key={name}>
            <h2>
              <button aria-expanded={active} aria-controls={'resume-fields-' + index}
                className="flex w-full items-center gap-3 rounded-[inherit] p-4 text-left font-bold sm:px-5"
                onClick={event => {
                  const trigger = event.currentTarget;
                  setCurrent(active ? '' : name);
                  if (!active) requestAnimationFrame(() => {
                    if (trigger.getBoundingClientRect().top < 76) trigger.scrollIntoView({ block: 'start', behavior: 'instant' });
                  });
                }} style={{ scrollMarginTop: 88 }}>
                <span className={'grid size-7 place-items-center rounded-full text-xs ' +
                  (filled ? 'bg-success/10 text-success' : 'bg-surface-hover text-text-muted')}>
                  {filled ? <Check size={15} /> : index + 1}
                </span>
                {name}
                <ChevronDown className={'ml-auto text-text-muted transition-transform ' + (active ? 'rotate-180' : '')} size={17} />
              </button>
            </h2>
            <div hidden={!active} id={'resume-fields-' + index} className="space-y-4 p-4 pt-1 sm:p-5 sm:pt-1">
              {active && editor}
            </div>
          </section>
        );
      })}
    </div>
  );
}
