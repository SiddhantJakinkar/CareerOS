import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { ApplyAction } from '@/components/jobs/ApplyAction';
import { MapPin, FileText, Mail, Bookmark, MessagesSquare, ArrowRight } from 'lucide-react';
import { jobApi, applicationApi, resumeApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/empty-state';
import { JobInsightsPanel } from '@/components/jobs/JobInsightsPanel';
import { GeneratedArtifactModal } from '@/components/jobs/GeneratedArtifactModal';
import { JobFit } from '@/components/jobs/JobFit';

interface ArtifactState {
  title: string;
  subtitle?: string;
  content: string;
  downloadFileName?: string;
  downloadUrl?: string;
}

export default function JobDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [generatingResume, setGeneratingResume] = useState(false);
  const [generatingCover, setGeneratingCover] = useState(false);
  const [artifact, setArtifact] = useState<ArtifactState | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['job', id],
    queryFn: async () => (await jobApi.getById(id!)).data.data,
    enabled: !!id,
  });

  const { data: savedJobs, isSuccess: bookmarksReady } = useQuery({
    queryKey: ['saved-jobs'],
    queryFn: async () => (await jobApi.saved()).data.data as Array<{ jobId: string | { _id: string } }>,
  });

  const isSaved = savedJobs?.some((s) => {
    const jobRef = s.jobId;
    const savedId = typeof jobRef === 'object' ? jobRef?._id : jobRef;
    return savedId === id;
  });

  const saveMutation = useMutation({
    mutationFn: () => (isSaved ? jobApi.unsave(id!) : jobApi.save(id!)),
    onSuccess: async () => {
      toast.success(isSaved ? 'Job removed from saved' : 'Job saved!');
      await queryClient.invalidateQueries({ queryKey: ['saved-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const handleGenerateResume = async () => {
    setGeneratingResume(true);
    try {
      const res = await resumeApi.generate(id!);
      const payload = res.data.data as {
        resume?: { rawText?: string; fileUrl?: string; fileName?: string };
        generated?: { content?: string };
      };
      const job = data?.job;
      setArtifact({
        title: 'Tailored Resume',
        subtitle: job ? `${job.company} · ${job.title}` : undefined,
        content: payload.generated?.content ?? payload.resume?.rawText ?? '',
        downloadUrl: payload.resume?.fileUrl,
        downloadFileName: payload.resume?.fileName,
      });
      toast.success('Resume generated!');
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setGeneratingResume(false);
    }
  };

  const handleCoverLetter = async () => {
    setGeneratingCover(true);
    try {
      let content = '';
      const job = data?.job;
      try {
        const existing = await applicationApi.getCoverLetter(id!);
        content = (existing.data.data as { content: string }).content;
      } catch {
        const res = await applicationApi.generateCoverLetter(id!);
        content = (res.data.data as { content: string }).content;
      }
      setArtifact({
        title: 'Cover Letter',
        subtitle: job ? `${job.company} · ${job.title}` : undefined,
        content,
        downloadFileName: job ? `cover-letter-${job.company}.txt` : 'cover-letter.txt',
      });
      toast.success('Cover letter ready!');
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setGeneratingCover(false);
    }
  };

  if (isLoading) return <PageSkeleton />;
  if (error || !data?.job) return <ErrorState onRetry={() => refetch()} />;

  const job = data.job;
  const practice = '/ai-interview?jobId=' + job._id;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      <GeneratedArtifactModal
        open={!!artifact}
        onClose={() => setArtifact(null)}
        title={artifact?.title ?? ''}
        subtitle={artifact?.subtitle}
        content={artifact?.content ?? ''}
        downloadFileName={artifact?.downloadFileName}
        downloadUrl={artifact?.downloadUrl}
      />

      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="mb-1 font-semibold text-primary">{job.company}</p>
            <h1 className="text-3xl font-bold">{job.title}</h1>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge><MapPin className="mr-1 size-3" />{job.location}</Badge>
              {[job.workMode, job.jobType, job.experience, job.salary].filter(Boolean).map((tag, i) =>
                <Badge variant="secondary" key={i}>{tag}</Badge>)}
            </div>
          </div>
          <ApplyAction key={job._id} job={job} />
        </div>
        <div className="flex flex-wrap gap-2 border-t border-border pt-4 [&>button]:flex-auto [&>button]:px-4 sm:[&>button]:flex-none">
          <Button variant="secondary" disabled={!bookmarksReady} aria-pressed={!!isSaved} onClick={() => saveMutation.mutate()} loading={saveMutation.isPending}>
            <Bookmark className={`mr-2 h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
            {isSaved ? 'Saved' : 'Save'}
          </Button>
          <Button variant="secondary" onClick={handleGenerateResume} loading={generatingResume}>
            <FileText className="mr-2 h-4 w-4" />
            Resume
          </Button>
          <Button variant="secondary" onClick={handleCoverLetter} loading={generatingCover}>
            <Mail className="mr-2 h-4 w-4" />
            Cover Letter
          </Button>
          <Button asChild variant="secondary" className="flex-auto px-4 sm:flex-none">
            <Link to={practice}><MessagesSquare size={16} /> Practice interview</Link>
          </Button>
        </div>
      </Card>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(320px,1fr)]">
        <div className="min-w-0 space-y-5 xl:col-start-2 xl:row-start-1">
          <JobFit key={job._id} {...data} />
          <Card className="space-y-3 border-secondary/20 bg-secondary/5">
            <h2 className="text-lg font-bold">Prepare for {job.company}</h2>
            <p className="text-sm leading-relaxed text-text-secondary">Practice questions based on this listing in text, voice or video.</p>
            <Button asChild className="w-full rounded-full"><Link to={practice}>Set up an interview <ArrowRight size={16} /></Link></Button>
          </Card>
        </div>
        <div className="min-w-0 space-y-5 xl:col-start-1 xl:row-start-1">
          <Card>
            <CardHeader><CardTitle>Job Description</CardTitle></CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">{job.description}</p>
            </CardContent>
          </Card>

          {[
            ['Required skills', job.skills], ['Responsibilities', job.responsibilities],
            ['Requirements', job.requirements], ['Benefits', job.benefits],
          ].map(([title, items]) => Array.isArray(items) && items.length > 0 && (
            <Card key={String(title)}>
              <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
              {title === 'Required skills' ? <div className="flex flex-wrap gap-2">
                {[...new Set(items)].map(s => <Badge key={s}>{s}</Badge>)}
              </div> : <ul className="list-disc space-y-2 pl-4 text-sm leading-relaxed text-text-secondary">
                {items.map((s, i) => <li key={i}>{s}</li>)}
              </ul>}
            </Card>
          ))}
          <JobInsightsPanel key={job._id} job={job} />
        </div>
      </div>
    </motion.div>
  );
}
