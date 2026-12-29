export interface AssessmentAttempt {
  attemptId: string;
  startedAt: number;
  deadline: number;
  currentQ: number;
  answers: Record<string, string>;
  submittedAt?: number;
}

const prefix = 'careeros:assessment:';
function key(userId: string, testId: string) {
  return prefix + userId + ':' + testId;
}

export function readAttempt(userId: string, testId: string): AssessmentAttempt | undefined {
  try {
    const raw = sessionStorage.getItem(key(userId, testId));
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || typeof data.attemptId !== 'string' || !Number.isFinite(data.startedAt) ||
      !Number.isFinite(data.deadline) || data.deadline <= data.startedAt ||
      !Number.isInteger(data.currentQ) || data.currentQ < 0 ||
      (data.submittedAt !== undefined && !Number.isFinite(data.submittedAt)) ||
      !data.answers || typeof data.answers !== 'object' || Array.isArray(data.answers) ||
      Object.values(data.answers).some(v => typeof v !== 'string')) return;
    return data;
  } catch { return; }
}

export function saveAttempt(userId: string, testId: string, attempt: AssessmentAttempt) {
  try {
    sessionStorage.setItem(key(userId, testId), JSON.stringify(attempt));
    return true;
  } catch { return false; }
}

export function clearAttempt(userId: string, testId: string, attemptId: string) {
  // A late response from an earlier attempt must not clear a new one.
  if (readAttempt(userId, testId)?.attemptId !== attemptId) return;
  try { sessionStorage.removeItem(key(userId, testId)); } catch { /* Storage unavailable. */ }
}

export function clearAssessmentDrafts() {
  try {
    for (const name of Object.keys(sessionStorage)) {
      if (name.startsWith(prefix)) sessionStorage.removeItem(name);
    }
  } catch { /* Storage unavailable. */ }
}

export function submissionFor(testId: string, attempt: AssessmentAttempt, now: number) {
  // Retries must replay the same answers and elapsed time even after a refresh.
  const end = attempt.submittedAt ?? Math.min(now, attempt.deadline);
  return {
    testId,
    attemptId: attempt.attemptId,
    answers: Object.entries(attempt.answers).map(([questionId, answer]) => ({ questionId, answer, timeSpent: 0 })),
    timeTaken: Math.max(0, Math.round((end - attempt.startedAt) / 1000)),
  };
}
