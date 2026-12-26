interface PracticeSession {
  _id: string;
  title: string;
  date: string;
  score: number;
  category?: string;
  personalized?: boolean;
  feedback?: string;
  weakAreas?: string[];
  suggestions?: string[];
}

interface SavedReport {
  _id: string;
  title: string;
  type: string;
  createdAt: string;
  score?: number;
  data?: Record<string, unknown>;
}

interface HistorySources {
  codingHistory: PracticeSession[];
  interviewHistory: PracticeSession[];
  reports: SavedReport[];
}

export interface ProgressReport extends HistorySources {
  placementReadiness: number;
  scores: { coding: number; interview: number; ats: number; jobMatch: number };
}

export interface Entry {
  sessionId?: string;
  id: string;
  type: string;
  date: string;
  title: string;
  category?: string;
  score?: number;
  feedback?: string;
  focus: string[];
  suggestions: string[];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()) : [];
}

function property(value: unknown, key: string) {
  return value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined;
}

function reportEntry(report: SavedReport): Entry {
  const data = report.data ?? {};
  const suggestions = [...strings(data.suggestions), ...strings(data.recommendations)];
  if (report.type === 'linkedin') {
    suggestions.push(...strings(data.overallSuggestions));
    for (const section of ['headline', 'about', 'skills', 'experience', 'projects']) {
      const label = section[0].toUpperCase() + section.slice(1);
      suggestions.push(...strings(property(data[section], 'suggestions')).map(text => label + ' — ' + text));
    }
  }
  return {
    id: report._id, type: report.type, date: report.createdAt, title: report.title, score: report.score,
    feedback: typeof data.summary === 'string' ? data.summary : undefined,
    focus: [...strings(data.missingKeywords), ...strings(data.missingSkills)], suggestions,
  };
}

export function progressHistory({ codingHistory, interviewHistory, reports }: HistorySources): Entry[] {
  const entries: Entry[] = [];
  const sessions = new Map<string, Entry>();
  for (const [type, rows] of [['coding', codingHistory], ['interview', interviewHistory]] as const) {
    for (const row of rows) {
      const item = {
        id: row._id, sessionId: type === 'interview' ? row._id : undefined, type, date: row.date, title: row.title, score: row.score, feedback: row.feedback,
        category: [row.category, row.personalized && 'Personalized'].filter(Boolean).join(' · '),
        focus: strings(row.weakAreas), suggestions: strings(row.suggestions),
      };
      sessions.set(type + row._id, item);
      entries.push(item);
    }
  }
  // A session and its generated report represent one attempt. Keep unlinked historical reports.
  for (const report of reports) {
    const id = report.type === 'coding' ? property(report.data?.result, '_id') : report.data?.interviewId;
    const type = report.type === 'video_interview' ? 'interview' : report.type;
    const session = typeof id === 'string' && sessions.get(type + id);
    if (session) {
      if (type === 'interview') session.title = report.title;
    } else {
      entries.push(reportEntry(report));
    }
  }
  return entries.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

export function recentHistory(entries: Entry[], days: number, today = new Date()) {
  if (!days) return entries;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1 - days);
  return entries.filter(e => Date.parse(e.date) >= start.getTime());
}

// Lists are newest first. Plot points from oldest to newest, including zero scores.
export function scoreTrend(entries: Entry[], type: string) {
  return entries.filter((e): e is Entry & { score: number } =>
    e.type === type && Number.isFinite(e.score)).reverse();
}
