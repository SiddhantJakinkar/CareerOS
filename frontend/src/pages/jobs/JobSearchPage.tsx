import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bookmark, MapPin, Search } from 'lucide-react';
import { toast } from 'sonner';
import { jobApi } from '@/services/endpoints';
import { useAuthStore } from '@/store';
import { getErrorMessage } from '@/services/api';
import { INDIA_CITIES, getDefaultIndiaLocation, isJobClosed } from '@/lib/indiaJobs';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { ToolArt } from '@/components/ToolArt';
import type { Job } from '@/types';
import { ApplyAction } from '@/components/jobs/ApplyAction';

const pageSize = 12;
const views = {
  search: ['All jobs', 'No jobs match your filters', 'Try a different city, job type or keyword.'],
  recommended: ['Recommended', 'No recommendations yet', 'Add your skills to your profile to get personalized matches.'],
  saved: ['Saved', 'No saved jobs', 'Bookmark a job to keep it here for later.'],
};
const jobTypes = ['Internship', 'Full-time', 'Part-time', 'Contract'];
const modes = ['Remote', 'Hybrid', 'Onsite'];

function JobCard({ job, saved }: { job: Job; saved?: boolean }) {
  const client = useQueryClient();
  const toggle = useMutation({
    mutationFn: () => saved ? jobApi.unsave(job._id) : jobApi.save(job._id),
    onSuccess: async () => {
      toast.success(saved ? 'Job removed from saved' : 'Job saved');
      await Promise.all(['saved-jobs', 'applications', 'dashboard'].map(key => client.invalidateQueries({ queryKey: [key] })));
    },
    onError: error => toast.error(getErrorMessage(error)),
  });
  const url = '/jobs/' + job._id;
  return (
    <Card className="flex flex-col gap-4 hover:border-primary/40">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-lg font-bold text-primary">{job.company?.[0]}</span>
        <div className="min-w-0">
          <p className="font-semibold">{job.company}</p>
          <p className="flex items-center gap-1 text-sm text-text-muted"><MapPin size={14} className="shrink-0" /> {job.location}</p>
        </div>
        <Button variant="ghost" size="icon" className="ml-auto shrink-0" disabled={saved === undefined || toggle.isPending || (!saved && isJobClosed(job))}
          aria-label={(saved ? 'Unsave ' : 'Save ') + job.title} aria-pressed={saved} onClick={() => toggle.mutate()}>
          <Bookmark size={19} className={saved ? 'fill-current text-primary' : ''} />
        </Button>
      </div>
      <h2 className="text-xl leading-tight font-bold"><Link to={url} className="hover:text-primary">{job.title}</Link></h2>
      <div className="flex flex-wrap gap-2">
        {job.matchScore && <Badge variant="success">{job.matchScore.totalScore}% match</Badge>}
        {[job.jobType, job.workMode, job.salary].filter(Boolean).map(tag =>
          <span key={tag} className="rounded-full bg-surface-hover px-3 py-1.5 text-xs font-medium text-text-secondary capitalize">{tag}</span>)}
      </div>
      {job.skills?.length > 0 && <p className="text-sm text-text-muted">{job.skills.slice(0, 4).join(' · ')}</p>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <Link to={url} className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline">View details <ArrowRight size={15} /></Link>
        <ApplyAction job={job} compact />
      </div>
    </Card>
  );
}

function FilterSelect({ name, label, options, value }: { name: string; label: string; options: string[]; value: string }) {
  return (
    <select name={name} aria-label={label} defaultValue={value}
      className="h-12 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-sm">
      <option value="">{label}</option>
      {options.map(option => <option key={option} value={option.toLowerCase()}>{option}</option>)}
    </select>
  );
}

export default function JobSearchPage() {
  const profile = useAuthStore(s => s.profile);
  const [params, setParams] = useSearchParams();
  const view = params.get('view');
  const tab = view === 'recommended' || view === 'saved' ? view : 'search';
  const city = params.get('location') ?? getDefaultIndiaLocation(profile);
  const location = INDIA_CITIES.find(value => value === city) ?? 'India (All)';
  const page = Math.max(1, Math.min(1000, parseInt(params.get('page') || '1', 10) || 1));
  const filters = {
    search: params.get('search') || '',
    location: location === 'India (All)' ? 'India' : location,
    jobType: params.get('jobType') || '',
    workMode: params.get('workMode') || '',
    page, limit: pageSize, live: false,
  };
  const search = useQuery({
    queryKey: ['jobs', filters],
    queryFn: async () => (await jobApi.search(filters)).data.data,
    enabled: tab === 'search',
    staleTime: 2 * 60 * 1000,
  });
  const recommended = useQuery({
    queryKey: ['jobs-recommended'],
    staleTime: 0,
    queryFn: async () => (await jobApi.recommended()).data.data,
    enabled: tab === 'recommended',
  });
  const saved = useQuery({
    queryKey: ['saved-jobs'],
    queryFn: async () => (await jobApi.saved()).data.data as Array<{ jobId: Job | null }>,
  });
  const savedJobs = (saved.data ?? []).map(entry => entry.jobId).filter((job): job is Job => !!job?._id);
  const active = { search, recommended, saved }[tab];
  const results = tab === 'search' ? search.data?.jobs ?? [] : tab === 'saved' ? savedJobs : recommended.data ?? [];
  const total = search.data?.total ?? 0;
  const pages = Math.min(1000, Math.ceil(total / pageSize));
  const [, emptyTitle, description] = views[tab];
  const first = (page - 1) * pageSize + 1;
  const last = first + results.length - 1;
  const count = tab === 'search' && results.length
    ? (first === last ? first : first + '–' + last) + ' of ' + total
    : results.length;

  function goToPage(value: number) {
    const next = new URLSearchParams(params);
    next.set('page', String(value));
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <div className="hidden rounded-2xl bg-orange-400/15 p-3 sm:block [&>.tool-art]:w-12"><ToolArt index={2} /></div>
        <div>
          <h1 className="text-3xl font-bold">Job Search</h1>
          <p className="text-text-muted">Explore open roles and internships across India.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5 border-b border-border sm:gap-x-8">
        {Object.entries(views).map(([key, [name]]) =>
          <button key={key} aria-pressed={key === tab} onClick={() => {
            const next = new URLSearchParams(params);
            if (key === 'search') next.delete('view');
            else next.set('view', key);
            setParams(next);
          }} className="border-b-2 border-transparent py-3 text-sm font-semibold text-text-muted hover:text-primary aria-pressed:border-primary aria-pressed:text-primary">
            {name}{key === 'saved' && saved.isSuccess && ' (' + savedJobs.length + ')'}
          </button>)}
      </div>
      {tab === 'search' && (
        <Card className="sm:p-4">
          <form key={params.toString() + location} id="job-filters" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.8fr_1fr_1fr_1fr_auto]"
            onSubmit={event => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              const next = new URLSearchParams();
              values.forEach((value, key) => { if (String(value).trim()) next.set(key, String(value).trim()); });
              setParams(next);
            }}>
            <Input name="search" aria-label="Job title or company" placeholder="Job title or company" maxLength={120} defaultValue={filters.search} />
            <select name="location" aria-label="Location" className="h-12 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-sm" defaultValue={location}>
              {INDIA_CITIES.map(city => <option key={city}>{city}</option>)}
            </select>
            <FilterSelect name="jobType" label="All job types" options={jobTypes} value={filters.jobType} />
            <FilterSelect name="workMode" label="All work modes" options={modes} value={filters.workMode} />
            <Button type="submit" className="sm:col-span-2 xl:col-span-1"><Search size={16} /> Search</Button>
          </form>
        </Card>
      )}

      {active.isLoading ? <PageSkeleton /> : active.isError ? (
        <ErrorState message="We couldn’t load these jobs." onRetry={() => active.refetch()} />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 text-sm font-medium text-text-muted">
            <p aria-live="polite">{count} {count === 1 ? 'job' : 'jobs'}</p>
            {tab === 'search' && <button type="reset" form="job-filters" onClick={() => setParams({ location: 'India (All)' })} className="font-semibold text-primary hover:underline">Clear filters</button>}
          </div>
          {saved.isError && <p className="text-sm text-error">Bookmarks unavailable. <button className="underline" onClick={() => saved.refetch()}>Retry</button></p>}
          {results.length ? (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {results.map(job => <JobCard key={job._id} job={job} saved={saved.isSuccess ? savedJobs.some(item => item._id === job._id) : undefined} />)}
            </div>
          ) : <EmptyState title={emptyTitle} description={description} />}
          {tab === 'search' && (pages > 1 || page > 1) && (
            <nav aria-label="Job results" className="flex items-center justify-center gap-6">
              <Button aria-label="Previous page" variant="secondary" size="icon" disabled={page <= 1} onClick={() => goToPage(page - 1)}><ArrowLeft size={16} /></Button>
              <span className="text-sm font-semibold">Page {page}{pages >= page && ' of ' + pages}</span>
              <Button aria-label="Next page" variant="secondary" size="icon" disabled={page >= pages} onClick={() => goToPage(page + 1)}><ArrowRight size={16} /></Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
