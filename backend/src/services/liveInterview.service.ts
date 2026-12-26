import { trusted } from 'mongoose';
import { scoreAnswer } from './interviewScoring.js';
import { Interview, type IInterview, type ILiveInterviewMeta } from '../models/Interview.js';
import { InterviewAnswer } from '../models/InterviewAnswer.js';
import { InterviewInvite } from '../models/InterviewInvite.js';
import { Job } from '../models/Job.js';
import { Profile } from '../models/Profile.js';
import {
  evaluateInterviewAnswer,
  generateLiveInterviewQuestion,
  generateLiveInterviewOverallReview,
  getFallbackOverallReview,
  getSkippedEvaluation,
  type LiveInterviewJobContext,
} from '../ai/prompts/index.js';
import {
  DOMAIN_LABELS,
  inferInterviewDomain,
  inferInterviewDomainFromJob,
  type InterviewDomainId,
} from '../constants/interviewDomains.js';
import { LIVE_INTERVIEW_CONFIG } from '../constants/liveInterview.js';
import { AppError } from '../middleware/errorHandler.js';
import { transcribeAudio } from '../ai/whisper.service.js';

const DOMAIN_LABELS_MAP = DOMAIN_LABELS;

function isMeaningfulAnswer(text: string): boolean {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  return cleaned.length >= 8 && !/^(um+|uh+|hmm+|\.+)$/i.test(cleaned);
}

function jobContextFromMeta(
  meta: ILiveInterviewMeta | undefined,
  targetRole?: string,
  experience?: string
): LiveInterviewJobContext | undefined {
  if (!meta?.jobTitle && !meta?.companyName && !meta?.jobDescription) return undefined;
  return {
    jobTitle: meta.jobTitle,
    companyName: meta.companyName,
    targetRole,
    jobDescription: meta.jobDescription,
    jobSkills: meta.jobSkills,
    experience,
  };
}

async function loadInvite(token: string) {
  const invite = await InterviewInvite.findOne({ token }, '+attemptId');
  if (!invite) throw new AppError('Interview link is invalid or expired', 404);
  if (invite.status === 'expired' || invite.expiresAt <= new Date()) {
    throw new AppError('This interview link has expired', 410);
  }
  return invite;
}

export async function resolveInvite(token: string) {
  const invite = await loadInvite(token);
  if (invite.status === 'used') throw new AppError('This interview link has already been used', 409);
  return invite;
}

export async function startLiveInterview(
  userId: string,
  options: {
    domain?: InterviewDomainId;
    inviteToken?: string;
    attemptId?: string;
    jobId?: string;
    jobTitle?: string;
    companyName?: string;
  }
): Promise<{ interview: IInterview; currentQuestion: string; config: typeof LIVE_INTERVIEW_CONFIG; recovered?: boolean }> {
  let domain = options.domain;
  let jobTitle = options.jobTitle;
  let companyName = options.companyName;
  let jobDescription: string | undefined;
  let jobSkills: string[] | undefined;
  let jobExperience: string | undefined;
  let jobRefId;
  let maxQuestions: number = LIVE_INTERVIEW_CONFIG.maxQuestions;
  let inviteId;

  if (options.inviteToken) {
    const invite = await loadInvite(options.inviteToken);
    if (invite.status === 'used') {
      // A dropped response may hide a committed claim. Only the original start can recover it.
      if (options.attemptId && invite.attemptId === options.attemptId &&
          invite.usedBy?.toString() === userId && invite.interviewId) {
        const saved = await Interview.findOne({
          _id: invite.interviewId, userId, 'liveMeta.inviteId': invite._id,
          type: 'live', status: 'in_progress', currentQuestionIndex: 0,
        });
        if (saved?.questions[0]) {
          return { interview: saved, currentQuestion: saved.questions[0], config: LIVE_INTERVIEW_CONFIG, recovered: true };
        }
      }
      throw new AppError('This interview link has already been used', 409);
    }
    domain = invite.domain;
    jobTitle = invite.jobTitle;
    companyName = invite.companyName;
    maxQuestions = invite.maxQuestions;
    inviteId = invite._id;
  } else if (options.jobId) {
    const job = await Job.findById(options.jobId);
    if (!job) throw new AppError('Job not found', 404);
    domain = inferInterviewDomainFromJob(job);
    jobTitle = job.title;
    companyName = job.company;
    jobDescription = job.description.slice(0, 3000);
    jobSkills = job.skills ?? [];
    jobExperience = job.experience;
    jobRefId = job._id;
  }

  const profile = await Profile.findOne({ userId });

  if (!domain) {
    domain = inferInterviewDomain(profile).domain;
  }

  const domainLabel = DOMAIN_LABELS_MAP[domain] ?? domain;
  const jobContext: LiveInterviewJobContext = {
    jobTitle,
    companyName,
    targetRole: profile?.careerPreferences?.targetRole,
    jobDescription,
    jobSkills,
    experience: jobExperience,
  };

  const firstQuestion = await generateLiveInterviewQuestion(userId, domainLabel, [], jobContext);

  const interview = new Interview({
    userId,
    type: 'live',
    domain,
    questions: [firstQuestion],
    currentQuestionIndex: 0,
    status: 'in_progress',
    liveMeta: {
      companyName,
      jobTitle,
      jobId: jobRefId,
      jobDescription,
      jobSkills,
      inviteId,
      maxQuestions,
      questionTimeSeconds: LIVE_INTERVIEW_CONFIG.questionTimeSeconds,
      silenceSeconds: LIVE_INTERVIEW_CONFIG.silenceSeconds,
    },
  });

  if (options.inviteToken && inviteId) {
    // The question is generated outside the transaction, so a retry never calls the AI twice.
    await Interview.db.transaction(async session => {
      const claim = await InterviewInvite.updateOne(
        { _id: inviteId, status: 'active', expiresAt: trusted({ $gt: new Date() }) },
        { $set: { status: 'used', usedBy: userId, interviewId: interview._id, attemptId: options.attemptId } },
        { session }
      );
      if (!claim.modifiedCount) throw new AppError('This interview link was already used or expired.', 409);
      await interview.save({ session });
    });
  } else {
    await interview.save();
  }

  return {
    interview,
    currentQuestion: firstQuestion,
    config: LIVE_INTERVIEW_CONFIG,
  };
}

export async function processLiveTurn(
  userId: string,
  interviewId: string,
  options: {
    questionIndex: number;
    transcript?: string;
    skipped?: boolean;
    silenceTimeout?: boolean;
    afterRetry?: boolean;
    durationSeconds?: number;
    audioBuffer?: Buffer;
    audioMime?: string;
  }
): Promise<{
  interview: IInterview;
  evaluation: Awaited<ReturnType<typeof evaluateInterviewAnswer>> | ReturnType<typeof getSkippedEvaluation>;
  transcript: string;
  nextQuestion: string | null;
  isComplete: boolean;
  questionNumber: number;
  wasSkipped: boolean;
}> {
  const interview = await Interview.findOne({
    _id: interviewId,
    userId,
    type: 'live',
    status: 'in_progress',
  }).select('+practiceAnswers');
  if (!interview) throw new AppError('Live interview not found or already completed', 404);

  const questionIndex = interview.currentQuestionIndex;
  if (options.questionIndex !== questionIndex) {
    throw new AppError('This answer has already been submitted.', 409);
  }
  const question = interview.questions[questionIndex];
  const domainLabel = DOMAIN_LABELS_MAP[interview.domain as InterviewDomainId] ?? interview.domain;
  const maxQ = interview.liveMeta?.maxQuestions ?? LIVE_INTERVIEW_CONFIG.maxQuestions;
  const profile = await Profile.findOne({ userId });
  const jobContext = jobContextFromMeta(
    interview.liveMeta,
    profile?.careerPreferences?.targetRole
  );

  let transcript = (options.transcript ?? '').trim();

  if (!transcript && options.audioBuffer && options.audioMime && !options.skipped && !options.silenceTimeout) {
    transcript = (await transcribeAudio(options.audioBuffer, options.audioMime)).trim();
  }
  if (!transcript && !(options.skipped || options.silenceTimeout || options.afterRetry)) {
    throw new AppError('No speech detected. Please record your answer again.', 400);
  }

  const skipped =
    !isMeaningfulAnswer(transcript) &&
    !!(options.skipped || options.silenceTimeout || options.afterRetry);

  let evaluation: Awaited<ReturnType<typeof evaluateInterviewAnswer>>;

  if (skipped) {
    evaluation = getSkippedEvaluation();
    if (options.silenceTimeout) {
      evaluation.feedback =
        options.afterRetry
          ? 'No response was provided even after I repeated the question.'
          : 'No response was detected.';
    }
    transcript = transcript || '(no answer)';
  } else {
    evaluation = await evaluateInterviewAnswer(userId, question, transcript, domainLabel, jobContext);
  }

  const answer = {
    interviewId: interview._id,
    userId,
    questionIndex: interview.currentQuestionIndex,
    question,
    answer: transcript,
    transcript,
    durationSeconds: options.durationSeconds ?? 0,
    evaluation: {
      score: evaluation.score,
      feedback: evaluation.feedback,
      strengths: evaluation.strengths,
      improvements: evaluation.improvements,
    },
  };
  const embedded = interview.practiceAnswers ?? [];
  const earlier = embedded.length < questionIndex
    ? await InterviewAnswer.find({ userId, interviewId }).sort({ questionIndex: 1 }).lean() : [];
  const allAnswers = [...earlier, ...embedded, answer];

  scoreAnswer(interview, evaluation, skipped);

  interview.currentQuestionIndex += 1;
  const answeredCount = interview.currentQuestionIndex;
  const isComplete = answeredCount >= maxQ;

  let nextQuestion: string | null = null;

  if (!isComplete) {
    const history = allAnswers.map((a) => ({
      question: a.question,
      answer: a.answer,
      skipped: a.evaluation.score === 0 && a.answer === '(no answer)',
    }));

    nextQuestion = await generateLiveInterviewQuestion(userId, domainLabel, history, jobContext);

    interview.questions.push(nextQuestion);
  } else {
    interview.status = 'completed';
    interview.completedAt = new Date();

    const answeredOnly = interview.scoreTotals?.count ?? 0;
    let overallReview;

    try {
      overallReview = await generateLiveInterviewOverallReview(
        userId,
        domainLabel,
        interview.metrics,
        allAnswers.map((a) => ({
          question: a.question,
          answer: a.answer,
          score: a.evaluation.score,
          feedback: a.evaluation.feedback,
          skipped: a.evaluation.score === 0 && a.answer === '(no answer)',
        })),
        jobContextFromMeta(interview.liveMeta, profile?.careerPreferences?.targetRole)
      );
    } catch {
      overallReview = getFallbackOverallReview(interview.metrics, answeredOnly);
    }

    interview.feedback = overallReview.overallReview;
    interview.suggestions = overallReview.suggestions;
    interview.strengths = overallReview.strengths;
    interview.focusAreas = overallReview.focusAreas;
  }

  const saved = await Interview.findOneAndUpdate(
    { _id: interview._id, userId, status: 'in_progress', currentQuestionIndex: questionIndex },
    {
      $inc: { currentQuestionIndex: 1 },
      $push: { practiceAnswers: answer },
      $set: {
        questions: interview.questions, metrics: interview.metrics, scoreTotals: interview.scoreTotals,
        ...(isComplete && {
          status: 'completed', completedAt: interview.completedAt, overallScore: interview.overallScore,
          feedback: interview.feedback, suggestions: interview.suggestions,
          strengths: interview.strengths, focusAreas: interview.focusAreas,
        }),
      },
    },
    { new: true, runValidators: true }
  );
  if (!saved) throw new AppError('Another turn was saved for this question.', 409);

  return {
    interview: saved,
    evaluation,
    transcript,
    nextQuestion,
    isComplete,
    questionNumber: answeredCount,
    wasSkipped: skipped,
  };
}
