import { Interview, type IInterview } from '../models/Interview.js';
import { evaluateInterviewAnswer } from '../ai/prompts/index.js';
import { DOMAIN_LABELS } from '../constants/interviewDomains.js';
import { finalizeInterview } from '../controllers/interview.controller.helpers.js';
import { AppError } from '../middleware/errorHandler.js';
import { metricKeys, scoreAnswer } from './interviewScoring.js';

function staleAnswer() {
  return new AppError('This question was already answered. Reload the session to continue.', 409);
}

interface Recording {
  transcript: string;
  videoUrl?: string;
  videoPublicId?: string;
  durationSeconds?: number;
}

export async function recordPracticeAnswer(
  userId: string, session: IInterview, answer: string, index: number, recording?: Recording
) {
  const questionIndex = session.currentQuestionIndex;
  const question = session.questions[questionIndex];
  if (session.status !== 'in_progress' || !question || index !== questionIndex) throw staleAnswer();
  if (session.type === 'live') throw new AppError('Use the live interview controls for this session.', 400);

  const evaluation = await evaluateInterviewAnswer(
    userId, question, answer, DOMAIN_LABELS[session.domain] ?? session.domain, session.liveMeta
  );
  scoreAnswer(session, evaluation);
  const isComplete = questionIndex + 1 === session.questions.length;
  const suggestions = [...new Set([...session.suggestions, ...evaluation.improvements])].slice(0, 12);
  const strengths = [...new Set([...session.strengths, ...evaluation.strengths])].slice(0, 12);
  const ranked = metricKeys.map(key => [key, session.metrics[key]] as const)
    .sort(([, a], [, b]) => a - b);
  const label = (key: string) => key.replace(/([A-Z])/g, ' $1').toLowerCase();
  const weakest = label(ranked[0][0]);
  const strongest = label(ranked[ranked.length - 1][0]);
  const tied = ranked[0][1] === ranked[ranked.length - 1][1];

  // Only the tab still on this question can commit the answer, metrics and progress together.
  const interview = await Interview.findOneAndUpdate(
    { _id: session._id, userId, status: 'in_progress', currentQuestionIndex: questionIndex },
    {
      $inc: { currentQuestionIndex: 1 },
      $push: { practiceAnswers: {
        interviewId: session._id, userId, questionIndex, question, answer, ...recording,
        evaluation: { score: evaluation.score, feedback: evaluation.feedback,
          strengths: evaluation.strengths, improvements: evaluation.improvements },
      } },
      $set: {
        metrics: session.metrics, scoreTotals: session.scoreTotals, strengths, suggestions,
        ...(isComplete && {
          status: 'completed', completedAt: new Date(), overallScore: session.overallScore,
          feedback: tied ? 'Your average was the same across all five areas. Review each answer for specific feedback.'
            : 'Your strongest area was ' + strongest + '. For the next round, focus on ' + weakest + '.',
          focusAreas: tied ? [] : [weakest],
        }),
      },
    },
    { new: true, runValidators: true }
  );
  if (!interview) throw staleAnswer();
  if (isComplete) await finalizeInterview(userId, interview);
  return {
    evaluation, interview, nextQuestion: isComplete ? null : interview.questions[questionIndex + 1],
    isComplete, questionNumber: questionIndex + 1, totalQuestions: interview.questions.length,
  };
}
