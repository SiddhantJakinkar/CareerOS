import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { skillsApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToolArt } from '@/components/ToolArt';
import { CircularProgress } from '@/components/ui/motion';
import { useAuthStore } from '@/store';
import { getDefaultTargetRole } from '@/lib/academicStreams';

interface GapReport {
  currentSkills: string[];
  requiredSkills: string[];
  missingSkills: string[];
  matchPercentage: number;
  recommendations: string[];
}

function SkillList({ skills, empty, variant = 'default' }: {
  skills: string[]; empty: string; variant?: 'default' | 'success' | 'warning';
}) {
  if (!skills.length) return <p className="mt-3 text-sm text-text-muted">{empty}</p>;
  return <div className="mt-3 flex flex-wrap gap-2">
    {[...new Set(skills)].map(skill => <Badge key={skill} variant={variant}>{skill}</Badge>)}
  </div>;
}

export default function SkillGapPage() {
  const client = useQueryClient();
  const profile = useAuthStore(s => s.profile);
  const [params] = useSearchParams();
  const [editedRole, setTargetRole] = useState<string>();
  const targetRole = editedRole ?? (params.get('role') || profile?.careerPreferences?.targetRole || getDefaultTargetRole(profile?.academicStream));
  const currentSkills = Object.values(profile?.skills ?? {}).flat() as string[];
  const mutation = useMutation({
    mutationFn: async (role: string) => ({ role, report: (await skillsApi.getGap(role)).data.data as GapReport }),
    onSuccess: () => {
      for (const key of ['dashboard', 'reports', 'analytics']) client.invalidateQueries({ queryKey: [key] });
    },
    onError: error => toast.error(getErrorMessage(error)),
  });
  const result = mutation.data;
  const analysis = result?.report;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Skill Gap Analysis</h1>
        <p className="text-text-muted">See what your next role needs and decide what to learn first.</p>
      </div>
      <Card className="flex flex-wrap items-center gap-6">
        <div className="hidden rounded-2xl bg-success/10 p-4 md:block [&>.tool-art]:w-16"><ToolArt index={3} /></div>
        <form className="flex min-w-0 flex-1 flex-wrap items-end gap-3" onSubmit={event => {
          event.preventDefault();
          if (targetRole.trim() && !mutation.isPending) mutation.mutate(targetRole.trim());
        }}>
          <div className="min-w-0 flex-[1_1_240px]">
            <Input label="Target role" maxLength={120} value={targetRole} onChange={event => setTargetRole(event.target.value)} />
          </div>
          <Button type="submit" disabled={!targetRole.trim()} loading={mutation.isPending}><Sparkles size={17} /> Analyze skills</Button>
        </form>
      </Card>
      {!analysis && <Card>
        <div className="flex flex-wrap justify-between gap-2">
          <CardTitle>Skills from your profile</CardTitle>
          <Link to="/profile" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">Edit profile <ArrowUpRight size={16} /></Link>
        </div>
        <SkillList skills={currentSkills} empty="Add skills to your profile or analyze a resume to personalize the comparison." />
        {mutation.isPending && <p className="mt-5 text-sm text-primary" role="status">Comparing your skills with the role…</p>}
      </Card>}
      {analysis && result && (
        <section aria-label="Skill analysis results" className="space-y-5">
          <Card className="flex flex-wrap items-center gap-6">
            <CircularProgress label="Skill match" value={analysis.matchPercentage} size={104} />
            <div className="min-w-0 flex-[1_1_200px]">
              <p className="text-sm font-semibold text-primary">Skill match</p>
              <h2 className="mt-1 text-2xl font-bold">{result.role}</h2>
              <p className="mt-2 text-sm text-text-muted">An AI estimate based on the skills in your profile.</p>
            </div>
            <Button asChild className="rounded-full"><Link to={'/roadmap?role=' + encodeURIComponent(result.role)}>Learning roadmap <ArrowRight size={17} /></Link></Button>
          </Card>
          <div className="grid gap-4 md:grid-cols-3">
            <Card><CardTitle>Current skills</CardTitle><SkillList skills={analysis.currentSkills} variant="success" empty="No current skills identified." /></Card>
            <Card><CardTitle>Role requirements</CardTitle><SkillList skills={analysis.requiredSkills} empty="No requirements identified." /></Card>
            <Card><CardTitle>Skills to develop</CardTitle><SkillList skills={analysis.missingSkills} variant="warning" empty="No gaps identified in this comparison." /></Card>
          </div>
          {!!analysis.recommendations.length && <Card>
            <CardTitle>Recommended next steps</CardTitle>
            <ol className="mt-4 divide-y divide-border">
              {analysis.recommendations.map((text, index) => (
                <li key={index} className="flex items-start gap-4 py-3 text-sm leading-relaxed text-text-secondary">
                  <span className="font-bold text-primary">{String(index + 1).padStart(2, '0')}</span>{text}
                </li>
              ))}
            </ol>
          </Card>}
        </section>
      )}
    </div>
  );
}
