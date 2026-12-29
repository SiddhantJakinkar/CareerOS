import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CircularProgress } from '@/components/ui/motion';
import { jobApi } from '@/services/endpoints';
import type { JobDetails } from '@/types';

export function JobFit({ job, matchAnalysis }: JobDetails) {
  const match = matchAnalysis?.algorithmic;
  const advice = useQuery({
    queryKey: ['job-match', job._id],
    queryFn: async () => (await jobApi.getMatch(job._id)).data.data.ai,
    enabled: false, retry: false,
  });
  const listed = new Map<string, string>();
  for (const value of job.skills ?? []) {
    if (value.trim()) listed.set(value.trim().toLowerCase(), value.trim());
  }
  const display = (s: string) => listed.get(s) || s;
  const strengths = (match?.matchedSkills ?? []).map(display);
  const gaps = (match?.missingSkills ?? []).map(display);
  return <Card className="space-y-5">
    <h2 className="text-xl font-bold">Your match</h2>
    {match ? <>
      <div className="flex flex-wrap items-center gap-4">
        <CircularProgress label="Job match" size={94} value={match.totalScore} />
        <div className="min-w-36 flex-1 space-y-1">
          <p className="font-semibold">{listed.size ? strengths.length + ' of ' + listed.size + ' skills matched' : 'No skills listed'}</p>
          <p className="text-sm leading-relaxed text-text-muted">Based on your profile, preferences and practice scores.</p>
        </div>
      </div>
      {strengths.length > 0 && <div className="flex flex-wrap gap-2">
        {strengths.map(skill => <Badge key={skill} variant="success"><Check size={13} className="mr-1" />{skill}</Badge>)}
      </div>}
      {gaps.length > 0 && <div>
        <h3 className="mb-2 text-sm font-semibold">Not on your profile</h3>
        <div className="flex flex-wrap gap-2">{gaps.map(skill => <Badge key={skill} variant="warning">{skill}</Badge>)}</div>
        <Link to={'/roadmap?role=' + encodeURIComponent(job.title)} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
          Plan your learning <ArrowRight size={16} />
        </Link>
      </div>}
      <details className="border-y border-border py-4">
        <summary className="cursor-pointer text-sm font-semibold">How the match is calculated</summary>
        <p className="my-3 text-xs leading-relaxed text-text-muted">The score weighs skills most heavily. Education reflects profile completeness. Unattempted practice counts as zero.</p>
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="text-xs text-text-muted"><tr>
            <th scope="col" className="font-medium">Factor</th><th scope="col" className="px-2 text-right font-medium">Weight</th>
            <th scope="col" className="text-right font-medium">Score</th>
          </tr></thead>
          <tbody>{([
            ['Skills', 'skillsMatch'], ['Role and work preferences', 'preferencesMatch'],
            ['Education details', 'educationMatch'], ['Assessment', 'codingScore'],
            ['Interview', 'interviewScore'], ['Location', 'locationMatch'],
          ] as const).map(([label, key]) => <tr key={key}>
            <th scope="row" className="py-1.5 font-normal">{label}</th>
            <td className="px-2 text-right text-text-muted">{match.weights?.[key] != null ? match.weights[key] + '%' : '—'}</td>
            <td className="text-right font-bold">{match[key]}%</td>
          </tr>)}</tbody>
        </table>
        {!listed.size && <p className="mt-2 text-xs text-text-muted">Skills use a neutral 50% when the listing has none.</p>}
      </details>
    </> : <p className="text-sm text-text-muted">Match unavailable. <Link to="/profile" className="font-semibold text-primary">Check your profile</Link></p>}
    {advice.data ? <div className="space-y-3 text-sm leading-relaxed">
      <h3 className="flex items-center gap-2 font-bold text-primary"><Sparkles size={17} /> AI review</h3>
      <p>{advice.data.reason}</p>
      {advice.data.strengthAreas.length > 0 && <p className="text-success">{advice.data.strengthAreas.join(' · ')}</p>}
      <ol className="list-decimal space-y-2 pl-4 text-text-secondary">{advice.data.recommendations.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </div> : <div className="space-y-2">
      <Button variant="secondary" className="w-full rounded-full" loading={advice.isFetching} onClick={() => advice.refetch()}>
        <Sparkles size={16} /> {advice.isError ? 'Retry AI review' : 'Get AI advice'}
      </Button>
      {advice.isError && <p className="text-sm text-error" role="alert">AI advice is unavailable right now.</p>}
    </div>}
  </Card>;
}
