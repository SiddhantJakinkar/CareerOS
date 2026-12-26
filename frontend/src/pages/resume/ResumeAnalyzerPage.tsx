import { refreshResume } from '@/lib/refreshResume';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { ResumeUpload } from '@/components/ResumeUpload';
import { ErrorState } from '@/components/ui/empty-state';
import { isAxiosError } from 'axios';
import { FilePenLine, Sparkles, CheckCircle, AlertCircle } from 'lucide-react';
import { resumeApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/ui/skeleton';
import { CircularProgress } from '@/components/ui/motion';

export default function ResumeAnalyzerPage() {
  const client = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);

  const { data: resume, refetch, isLoading, isError } = useQuery({
    queryKey: ['resume-report'],
    queryFn: async () => {
      try {
        const res = await resumeApi.getReport();
        return res.data.data;
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) return null;
        throw error;
      }
    },
  });

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      await resumeApi.upload(file);
      toast.success('Resume uploaded!');
      refreshResume(client);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const handleAnalyze = async () => {
    setAnalyzing(true);
    try {
      await resumeApi.analyze();
      toast.success('Analysis complete!');
      refreshResume(client);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setAnalyzing(false);
    }
  };

  if (isLoading) return <PageSkeleton />;

  if (isError) return <ErrorState message="We couldn’t load your resume." onRetry={() => refetch()} />;

  const analysis = resume?.analysis;
  const previous = resume?.previousAnalysis;
  const delta = previous && analysis ? analysis.atsScore - previous.atsScore : 0;
  const missing = new Set(analysis?.missingKeywords?.map(keyword => keyword.trim().toLowerCase()));
  const resolved = previous?.missingKeywords.filter(keyword => !missing.has(keyword.trim().toLowerCase())) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Resume Analyzer</h1>
          <p className="text-text-muted">Check your ATS score and see which skills and details to add.</p>
        </div>
        <Button asChild variant="secondary" className="rounded-full">
          <Link to="/resume-builder"><FilePenLine size={17} /> Resume Builder</Link>
        </Button>
      </div>

      <Card>
        <ResumeUpload onUpload={handleUpload} fileName={resume?.fileName} busy={uploading} disabled={analyzing} />
        {resume?._id && (
          <div className="mt-5 flex justify-center">
            <Button onClick={handleAnalyze} disabled={uploading} loading={analyzing} className="rounded-full">
              <Sparkles size={17} /> Analyze resume with AI
            </Button>
          </div>
        )}
      </Card>

      {!resume?._id && (
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ['ATS score', 'Check how well your resume is structured for screening.'],
            ['Missing keywords', 'Find relevant terms to add when they match your experience.'],
            ['Writing suggestions', 'Get specific feedback on how to describe your work.'],
          ].map(([title, copy], i) => (
            <Card key={title}>
              <span className="text-sm font-bold text-primary">0{i + 1}</span>
              <CardTitle className="mt-2">{title}</CardTitle>
              <p className="mt-1.5 text-sm leading-relaxed text-text-muted">{copy}</p>
            </Card>
          ))}
        </div>
      )}

      {analysis && (resume.analyzedAt || analysis.atsScore > 0 || !!analysis.summary) && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {previous && (
            <Card className="border-primary/20 bg-primary/5 lg:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <CardTitle>Change since your last analyzed upload</CardTitle>
                  <p className="mt-1 text-sm text-text-muted">{previous.fileName} · {previous.atsScore}% → {analysis.atsScore}%</p>
                </div>
                <Badge variant={delta > 0 ? 'success' : delta < 0 ? 'warning' : 'default'} className="text-sm">
                  {delta === 0 ? 'No change' : (delta > 0 ? '+' : '') + delta + (Math.abs(delta) === 1 ? ' point' : ' points')}
                </Badge>
              </div>
              {!!resolved.length && <p className="mt-3 text-sm font-medium text-success">No longer flagged as missing · {resolved.join(', ')}</p>}
            </Card>
          )}
          <Card className="flex flex-col items-center">
            <CardHeader><CardTitle>ATS Score</CardTitle></CardHeader>
            <CardContent>
              <CircularProgress value={analysis.atsScore} size={140} />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>Summary</CardTitle></CardHeader>
            <CardContent>
              <p className="text-text-secondary">{analysis.summary}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {analysis.extractedSkills.map((s) => <Badge key={s}>{s}</Badge>)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-warning" />Missing Keywords</CardTitle></CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {!analysis.missingKeywords.length && <span className="text-sm text-text-muted">No missing keywords flagged.</span>}
                {analysis.missingKeywords.map((k) => <Badge key={k} variant="warning">{k}</Badge>)}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-success" />Suggestions</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {!analysis.suggestions.length && <li className="text-sm text-text-muted">No writing suggestions for this upload.</li>}
                {analysis.suggestions.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-text-secondary">
                    <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-success" />{s}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </motion.div>
      )}
    </div>
  );
}
