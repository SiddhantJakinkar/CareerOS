import type { InterviewEvaluation } from '../ai/prompts/index.js';
import type { IInterview } from '../models/Interview.js';

export const metricKeys = ['technicalKnowledge', 'communication', 'confidence', 'problemSolving', 'clarity'] as const;

export function scoreAnswer(interview: IInterview, evaluation: InterviewEvaluation, skipped = false) {
  // Earlier sessions only have rounded averages. Use those as the baseline if they are resumed.
  const count = interview.scoreTotals?.count ?? interview.currentQuestionIndex;
  const totals = interview.scoreTotals ?? {
    technicalKnowledge: 0, communication: 0, confidence: 0, problemSolving: 0, clarity: 0, count,
  };
  const answered = skipped ? count : count + 1;
  let sum = 0;
  for (const key of metricKeys) {
    const previous = interview.scoreTotals?.[key] ?? interview.metrics[key] * count;
    totals[key] = previous + (skipped ? 0 : evaluation[key]);
    sum += totals[key];
    interview.metrics[key] = answered ? Math.round(totals[key] / answered) : 0;
  }
  totals.count = answered;
  interview.scoreTotals = totals;
  interview.overallScore = answered ? Math.round(sum / (answered * metricKeys.length)) : 0;
}
