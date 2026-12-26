import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, FilePenLine, History, Maximize2, Printer, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/empty-state';
import { PageSkeleton } from '@/components/ui/skeleton';
import { resumeApi, profileApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { useAuthStore } from '@/store';
import { accents, templates, seedResume, type ResumeContent, type ResumeWorkspace } from '@/lib/resumeDraft';
import { ResumeSheet } from './ResumeSheet';
import { ResumeFields } from './ResumeFields';
import './builder.css';

const draftKey = ['resume-draft'];
const workKey = ['resume-edits'];
type WorkingCopy = { content: ResumeContent; revision: number };

function StyleBar({ content, change }: { content: ResumeContent; change: (value: ResumeContent) => void }) {
  return (
    <div className="cv-stylebar">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Template">
        {templates.map(template => (
          <button key={template} aria-pressed={template === content.template} onClick={() => change({ ...content, template })}
            className="rounded-full px-3 py-2 text-sm font-semibold text-text-muted capitalize hover:bg-surface-hover aria-pressed:bg-primary/10 aria-pressed:text-primary">
            {template}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Accent color" className="flex gap-1">
        {(Object.keys(accents) as ResumeContent['accent'][]).map(accent => (
          <button key={accent} aria-label={accent + ' accent'} aria-pressed={content.accent === accent}
            className="grid size-8 place-items-center rounded-full" onClick={() => change({ ...content, accent })}>
            <span className="grid size-6 place-items-center rounded-full border border-white/40 text-white" style={{ backgroundColor: accents[accent] }}>
              {content.accent === accent && <Check size={14} />}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Zoom({ content }: { content: ResumeContent }) {
  const [enlarge, setEnlarge] = useState(true);
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label="Expand preview"><Maximize2 size={17} /></Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-0 z-50 mx-auto flex max-w-[850px] flex-col px-2 pb-4">
          <div className="sticky top-0 z-10 flex items-center justify-between bg-slate-950/90 px-4 py-2 text-white backdrop-blur">
            <Dialog.Title className="text-sm font-semibold">Resume preview</Dialog.Title>
            <button className="cursor-pointer rounded-lg bg-white/15 px-3 py-2 text-sm" onClick={() => setEnlarge(!enlarge)}>
              {enlarge ? 'Fit width' : 'Zoom in'}
            </button>
            <Dialog.Close className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-white/15" aria-label="Close preview">
              <X size={19} />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <div className="cv-paper" style={{ minWidth: enlarge ? 'max(750px, 125%)' : '100%' }}><ResumeSheet content={content} /></div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Editor({ workspace, initial }: { workspace: ResumeWorkspace; initial: ResumeContent }) {
  const client = useQueryClient();
  const [working, setWorking] = useState(() => client.getQueryData<WorkingCopy>(workKey));
  const [preview, setPreview] = useState(false);
  const [history, setHistory] = useState(false);
  const latest = workspace.versions[0];
  const content = working?.content ?? latest?.content ?? initial;
  const dirty = !!working;
  const conflict = working && working.revision !== workspace.revision;

  function change(value: ResumeContent, revision = working?.revision ?? workspace.revision) {
    const next = { content: value, revision };
    // The query client belongs to this sign-in session. No resume text is written to local storage.
    setWorking(client.setQueryData<WorkingCopy>(workKey, next));
  }

  const save = useMutation({
    mutationFn: () => resumeApi.saveDraft(workspace.revision, content),
    onSuccess: ({ data: { data } }) => {
      client.setQueryData(draftKey, data);
      const lastEdit = client.getQueryData<WorkingCopy>(workKey);
      if (!lastEdit || lastEdit.content === content || lastEdit === working) {
        client.removeQueries({ queryKey: workKey });
        setWorking(undefined);
      }
      toast.success('Version ' + data.revision + ' saved');
    },
    onError: error => {
      if (isAxiosError(error) && error.response?.status === 409) {
        setHistory(true);
        void client.invalidateQueries({ queryKey: draftKey });
      }
      toast.error(getErrorMessage(error));
    },
  });

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function print() {
    const title = document.title;
    document.title = content.name.trim() + ' - Resume';
    try { window.print(); } finally { document.title = title; }
  }

  return (
    <div className="resume-studio">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Resume Builder</h1>
          <p className="text-sm text-text-muted" role="status">
            {dirty ? 'Unsaved edits' : latest ? 'Saved · Version ' + latest.number : 'New draft · Started from your profile'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon" variant="secondary" aria-expanded={history} aria-label="Version history" title="Version history" onClick={() => setHistory(!history)}>
            <History size={18} />
          </Button>
          <Button variant="secondary" className="h-10 px-3" disabled={!content.name.trim()} onClick={print}>
            <Printer size={16} /> Print / PDF
          </Button>
          <Button className="h-10 px-3" loading={save.isPending} onClick={() => save.mutate()}
            disabled={!!conflict || !content.name.trim() || (!dirty && !!latest)}>
            <Save size={16} /> Save version
          </Button>
        </div>
      </div>
      {conflict && (
        <div role="alert" className="mt-5 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-text-primary">
          A newer version is available. Open version history to review it or keep your edits as a new version.
          <button className="ml-2 font-bold text-primary underline" onClick={() => change(content, workspace.revision)}>Keep my edits</button>
        </div>
      )}
      {history && (
        <section className="glass-card mt-5 p-5">
          <h2 className="font-bold">Version history</h2>
          <p className="mt-1 text-sm text-text-muted">The last eight saves stay here. Opening one loads it into the editor without changing your uploaded resume.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {workspace.versions.map(version => (
              <button key={version.number} disabled={save.isPending}
                className="rounded-xl border border-border px-4 py-3 text-left hover:border-primary"
                onClick={() => {
                  if (dirty && !window.confirm('Replace your unsaved edits with this version?')) return;
                  change(version.content, workspace.revision);
                  setHistory(false);
                }}>
                <span className="block text-sm font-semibold">Version {version.number} · {version.content.role || version.content.name}</span>
                <span className="text-xs text-text-muted">{new Date(version.createdAt).toLocaleString()}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="cv-tabs" role="group" aria-label="Builder view">
        <button aria-pressed={!preview} onClick={() => setPreview(false)}>Edit resume</button>
        <button aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button>
      </div>
      <div className="cv-columns" data-preview={preview}>
        <fieldset className="cv-inputs min-w-0" disabled={save.isPending}>
          <legend className="sr-only">Resume content</legend>
          <ResumeFields content={content} onChange={change} />
          <p className="mt-4 flex gap-2 text-sm leading-relaxed text-text-muted">
            <FilePenLine size={17} className="mt-0.5 shrink-0" />
            Save a version to keep your changes in your account. Your uploaded resume stays separate.
          </p>
        </fieldset>
        <div className="cv-stage">
          <fieldset className="min-w-0" disabled={save.isPending}>
            <legend className="sr-only">Resume design</legend>
            <StyleBar content={content} change={change} />
          </fieldset>
          <div className="cv-paper"><ResumeSheet content={content} /></div>
          <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
            <span>A4 · Choose “Save as PDF” in the print dialog. Longer resumes flow onto more pages.</span>
            <Zoom content={content} />
          </div>
        </div>
      </div>
      {createPortal(<div className="cv-print" aria-hidden><ResumeSheet content={content} /></div>, document.body)}
    </div>
  );
}

export default function ResumeBuilderPage() {
  const user = useAuthStore(state => state.user);
  const profile = useQuery({ queryKey: ['profile'], queryFn: async () => (await profileApi.get()).data.data });
  const draft = useQuery({
    queryKey: draftKey,
    queryFn: async () => (await resumeApi.getDraft()).data.data,
    refetchOnWindowFocus: false,
  });
  if (draft.isLoading || profile.isLoading) return <PageSkeleton />;
  if (!user || !draft.data || draft.isError) {
    return <ErrorState message="Couldn’t load your saved versions." onRetry={() => draft.refetch()} />;
  }
  return <Editor workspace={draft.data} initial={seedResume(user, profile.data)} />;
}
