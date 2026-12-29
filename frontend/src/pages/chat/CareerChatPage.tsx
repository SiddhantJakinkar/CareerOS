import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { ArrowUp, ArrowUpRight, Copy, History, MessageCircle, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { chatApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ToolArt } from '@/components/ToolArt';
import { cn, formatDate } from '@/lib/utils';
import type { ChatConversation, ChatMessage } from '@/types';
import { useAuthStore } from '@/store';
import { getSuggestedPrompts } from '@/lib/academicStreams';
import './chat.css';

function Reply({ text }: { text: string }) {
  // Keep all model content as plain text nodes, with a small set of readable formatting cues.
  return <div className="space-y-2 text-[0.95rem] leading-7 text-text-secondary">
    {text.split(/\n+/).map((line, i) => {
      const heading = /^#{1,6}\s/.test(line);
      const bullet = /^\s*[-*]\s/.test(line);
      const words = line.replace(/^(?:#{1,6}|\s*[-*])\s+/, '');
      return <p key={i} className={cn(heading && 'pt-2 font-bold text-text-primary', bullet && 'flex gap-2')}>
        {bullet && <span aria-hidden className="text-primary">•</span>}
        <span>{words.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, j) =>
          part.startsWith('**') && part.endsWith('**') ? <strong key={j} className="text-text-primary">{part.slice(2, -2)}</strong>
          : part.startsWith('`') && part.endsWith('`') ? <code key={j} className="rounded bg-surface-hover px-1 text-sm">{part.slice(1, -1)}</code>
          : part)}</span>
      </p>;
    })}
  </div>;
}

function Message({ message }: { message: ChatMessage }) {
  const mine = message.role === 'user';
  return <article className={cn('space-y-2', mine ? 'ml-auto w-fit max-w-[90%]' : 'mr-auto w-full')}>
    <div className={cn('flex items-center gap-2 text-xs text-text-muted', mine && 'justify-end')}>
      {!mine && <img width="24" height="24" src="/favicon.svg" alt="" />}
      <strong className="text-sm text-text-primary">{mine ? 'You' : 'Career Copilot'}</strong>
      <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
    </div>
    {mine ? <p className="rounded-2xl rounded-tr-sm bg-primary/10 px-4 py-3 text-[.95rem] leading-relaxed whitespace-pre-wrap">{message.content}</p>
      : <><Reply text={message.content} />
      <Button size="sm" variant="ghost" className="px-2 text-text-muted" onClick={async () => {
        try { await navigator.clipboard.writeText(message.content); toast.success('Reply copied'); }
        catch { toast.error('Select the reply and copy it manually.'); }
      }}><Copy size={14} /> Copy reply</Button></>}
  </article>;
}

const starters = [
  { label: 'Improve my resume', art: 0 }, { label: 'Find skill gaps', art: 3 },
  { label: 'Practice an interview', art: 1 }, { label: 'Plan my job search', art: 2 },
];

function Welcome({ fill }: { fill: (prompt: string) => void }) {
  const { user, profile } = useAuthStore();
  const name = user?.name.trim().split(/\s+/)[0];
  const prompts = getSuggestedPrompts(profile?.academicStream);
  const role = profile?.careerPreferences?.targetRole;
  if (role) prompts[1] = 'Which skills matter most for “' + role + '” roles?';
  return <div className="m-auto w-full max-w-[660px] py-3 text-center">
    <div aria-hidden className="copilot-flight">
      <svg viewBox="0 0 180 96" fill="none">
        <path d="M9 65C28 83 78 79 76 57S27 64 73 83Q119 98 144 55" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
        <path d="M32 22Q32 30 42 32Q32 33 32 42Q31 33 22 32Q31 31 32 22" fill="#f6a817" />
        <path d="M157 31Q156 37 149 38Q156 39 157 46Q158 39 165 38Q158 37 157 31" fill="currentColor" />
        <circle cx="61" cy="16" r="3" fill="#9a7afe" />
      </svg>
      <img src="/favicon.svg" alt="" width="80" height="80" />
    </div>
    <h2 className="text-2xl font-bold sm:text-3xl">What’s next{name ? ', ' + name : ''}?</h2>
    <p className="mx-auto mt-2 max-w-md text-sm text-text-muted">Ask about your profile or pick a question to get started.</p>
    <div className="starter-grid mt-6 grid gap-3 text-left">
      {starters.map(({ label, art }, index) => <button type="button" key={label} onClick={() => fill(prompts[index])}
        className="group flex items-start gap-3 rounded-2xl border border-border p-3 text-left transition-colors hover:border-primary/60 hover:bg-primary/5 sm:p-4">
        <ToolArt index={art} className="w-8" />
        <span className="min-w-0 flex-1"><strong className="block text-sm">{label}</strong>
          <span className="mt-1 block text-[13px] leading-5 text-text-muted">{prompts[index]}</span></span>
        <ArrowUpRight size={15} className="shrink-0 text-text-muted group-hover:text-primary" />
      </button>)}
    </div>
  </div>;
}

const historyKey = ['chat-conversations'] as const;

export default function CareerChatPage() {
  const client = useQueryClient();
  const [selected, setSelected] = useState<ChatConversation>();
  const active = selected?._id;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [deleting, setDeleting] = useState<ChatConversation>();
  const editor = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = drafts[active ?? 'new'] ?? '';
  const setInput = (value: string) => setDrafts(prev => ({ ...prev, [active ?? 'new']: value }));
  const chats = useQuery({
    queryKey: historyKey,
    queryFn: async ({ signal }) => (await chatApi.getConversations(signal)).data.data,
  });
  const rows = chats.data ?? [];
  const saved = rows.find(chat => chat._id === active);
  const current = saved ?? selected;
  const historyRows = !saved && selected ? [selected, ...rows] : rows;
  const results = historyRows.filter(chat => chat.title.toLowerCase().includes(filter.trim().toLowerCase()));
  const send = useMutation({
    mutationFn: (message: string) => chatApi.sendMessage(message, active),
    onSuccess: async ({ data }) => {
      const { chat } = data.data;
      // An earlier history request can finish after a send. Never let it replace the reply.
      const state = client.getQueryState(historyKey);
      await client.cancelQueries({ queryKey: historyKey });
      client.setQueryData<ChatConversation[]>(historyKey, (items = []) => [chat, ...items.filter(row => row._id !== chat._id)]);
      if (!state?.data || state.status === 'error' || state.fetchStatus !== 'idle') {
        void client.invalidateQueries({ queryKey: historyKey });
      }
      setInput('');
      setSelected(chat);
      setFilter('');
      editor.current?.focus({ preventScroll: true });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => chatApi.deleteConversation(id),
    onSuccess: async (_, id) => {
      const refreshing = client.isFetching({ queryKey: historyKey });
      await client.cancelQueries({ queryKey: historyKey });
      client.setQueryData<ChatConversation[]>(historyKey, (items = []) => items.filter(row => row._id !== id));
      if (refreshing) void client.invalidateQueries({ queryKey: historyKey });
      if (active === id) setSelected(undefined);
      setDrafts(prev => { const next = { ...prev }; delete next[id]; return next; });
      setDeleting(undefined);
      toast.success('Conversation deleted');
    },
  });
  function open(chat?: ChatConversation) {
    if (send.isPending) return;
    setSelected(chat);
    send.reset();
    setDrawer(false);
    setFilter('');
    requestAnimationFrame(() => editor.current?.focus({ preventScroll: true }));
  }
  function insertPrompt(value: string) {
    const next = input.trim() ? input.trimEnd() + '\n' + value : value;
    if (next.length <= 2000) setInput(next);
    else toast.error('Shorten your draft before adding this question.');
    editor.current?.focus({ preventScroll: true });
  }
  function submit() {
    if (input.trim() && !send.isPending) send.mutate(input.trim());
  }
  useLayoutEffect(() => {
    const el = editor.current;
    if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 132) + 'px'; }
  }, [input, send.isPending]);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    const last = el.querySelector('article:last-of-type');
    el.scrollTop = send.isPending ? el.scrollHeight : last instanceof HTMLElement ? last.offsetTop - 16 : 0;
  }, [current, send.isPending]);

  const history = <div className="flex min-h-0 flex-1 flex-col gap-4">
    <label className="relative block">
      <Search className="absolute top-3.5 left-3 text-text-muted" size={16} />
      <input type="search" aria-label="Search conversations" placeholder="Search conversations" className="h-11 w-full rounded-xl border border-border bg-background pr-2 pl-9 text-sm"
        value={filter} onChange={e => setFilter(e.target.value)} />
    </label>
    <div className="min-h-0 flex-1 overflow-y-auto p-1">
      {chats.isError && <Button variant="secondary" className="mb-3" onClick={() => chats.refetch()}>Retry history</Button>}
      {chats.isLoading ? <Skeleton className="h-24" /> : results.length ? results.map(chat => <div key={chat._id} className={cn('mb-1 flex items-center rounded-xl hover:bg-surface-hover',
        chat._id === active && 'bg-primary/10 text-primary')}>
        <button type="button" className="min-w-0 flex-1 rounded-xl px-3 py-3 text-left" aria-current={chat._id === active || undefined}
          onClick={() => open(chat)} disabled={send.isPending}>
          <span className="block truncate text-sm font-semibold">{chat.title}</span>
          <span className="mt-1 block text-xs text-text-muted">{formatDate(chat.updatedAt)}{drafts[chat._id] && ' · Draft'}</span>
        </button>
        <Button variant="ghost" size="icon" className="size-10 shrink-0 text-text-muted hover:text-error" disabled={send.isPending}
          aria-label={'Delete ' + chat.title} onClick={() => { remove.reset(); setDeleting(chat); }}><Trash2 size={15} /></Button>
      </div>) : !chats.isError && <p className="text-sm leading-6 text-text-muted">{filter ? 'No conversations found.' : 'Your conversations will appear here after your first reply.'}</p>}
    </div>
  </div>;

  return <div className="copilot-layout grid gap-4">
    <Card className="copilot flex min-h-0 flex-col p-0 sm:p-0">
      <div className="flex items-center gap-1 border-b border-border p-3 sm:gap-3 sm:px-6 sm:py-4">
        <Sparkles className="hidden text-primary sm:block" size={21} />
        <h1 className="mr-auto text-xl font-bold sm:text-2xl">Career Copilot</h1>
        <Dialog.Root open={drawer} onOpenChange={setDrawer}>
          <Dialog.Trigger asChild><Button variant="ghost" size="icon" className="copilot-toggle shrink-0" aria-label="Conversation history"><History size={19} /></Button></Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-50 flex w-[min(90vw,360px)] flex-col gap-5 bg-surface p-5">
              <div className="flex items-center justify-between"><Dialog.Title className="text-lg font-bold">Conversations</Dialog.Title>
                <Dialog.Close asChild><Button size="icon" variant="ghost" aria-label="Close history"><X size={20} /></Button></Dialog.Close></div>
              {history}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <Button size="sm" className="h-10 shrink-0 rounded-full px-3 sm:px-4" disabled={send.isPending} onClick={() => open()} aria-label="New chat">
          <Plus size={16} /><span className="hidden min-[420px]:inline">New chat</span>
        </Button>
      </div>
      <div ref={log} role="log" aria-label="Conversation" tabIndex={0} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-3 outline-offset-[-3px] sm:px-7">
        {!current && !send.isPending ? <Welcome fill={insertPrompt} /> :
          <div className="mx-auto w-full max-w-[700px] space-y-6 py-5">
            {current?.messages.map((message, i) => <Message key={current._id + i} message={message} />)}
            {send.isPending && <>
              <p className="ml-auto w-fit max-w-[90%] rounded-2xl bg-primary/10 px-4 py-3 whitespace-pre-wrap">{input}</p>
              <p className="flex items-center gap-2 text-sm text-primary"><Sparkles size={16} className="animate-pulse" /> Preparing your reply…</p>
            </>}
          </div>}
      </div>
      <form className="mx-auto w-full max-w-[770px] px-3 pt-2 pb-4 sm:px-7" onSubmit={e => { e.preventDefault(); submit(); }}>
        {send.isError && <p role="alert" className="mb-2 text-sm text-error">{getErrorMessage(send.error)} Your draft is still here.</p>}
        <div className="flex items-end gap-2 rounded-[22px] border border-border bg-background py-2 pr-2 pl-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30">
          <textarea ref={editor} rows={1} placeholder="Ask a career question…" aria-label="Message Career Copilot" maxLength={2000}
            className="min-h-11 min-w-0 flex-1 resize-none py-2.5 text-base outline-none" readOnly={send.isPending}
            value={send.isPending ? '' : input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
            }} />
          <Button size="icon" aria-label="Send message" loading={send.isPending} disabled={!input.trim()} className="size-11 shrink-0 rounded-full"><ArrowUp size={20} /></Button>
        </div>
        <p className="mt-2 text-center text-xs text-text-muted">{input.length >= 1800 ? (2000 - input.length) + ' characters remaining' : 'Enter to send · Shift + Enter for a new line'}</p>
      </form>
    </Card>
    <Card className="copilot-rail hidden min-h-0 flex-col gap-5 p-4 sm:p-4">
      <h2 className="flex items-center gap-2 pt-1 text-lg font-bold"><MessageCircle size={18} className="text-primary" /> Conversations</h2>
      {history}
    </Card>
    <Dialog.Root open={!!deleting} onOpenChange={value => { if (!value && !remove.isPending) setDeleting(undefined); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/50" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[61] w-[min(91vw,410px)] -translate-1/2 rounded-2xl bg-surface p-6">
          <Dialog.Title className="text-xl font-bold">Delete conversation?</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm break-words text-text-secondary">“{deleting?.title}” and its messages will be permanently removed.</Dialog.Description>
          {remove.isError && <p role="alert" className="mt-3 text-sm text-error">{getErrorMessage(remove.error)}</p>}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Dialog.Close asChild><Button variant="secondary" disabled={remove.isPending}>Cancel</Button></Dialog.Close>
            <Button variant="destructive" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting._id)}>Delete</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}
