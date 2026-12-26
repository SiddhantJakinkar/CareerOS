import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { Interview } from '../models/Interview.js';
import { InterviewAnswer } from '../models/InterviewAnswer.js';
import {
  generateInterviewQuestions,
} from '../ai/prompts/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { logActivity } from '../services/recommendation.service.js';
import { Profile, type IProfile } from '../models/Profile.js';
import {
  DOMAIN_LABELS,
  INTERVIEW_DOMAIN_IDS,
  getInterviewDomainsPayload,
} from '../constants/interviewDomains.js';
import { VIDEO_INTERVIEW_CONFIG } from '../constants/videoInterview.js';
import { getStreamLabel } from '../constants/academicStreams.js';
import { uploadVideoToCloudinary } from '../config/cloudinary.js';
import { transcribeAudio } from '../ai/whisper.service.js';
import { Job } from '../models/Job.js';
import { objectIdSchema, questionIndexSchema } from '../middleware/validate.js';
import { recordPracticeAnswer } from '../services/practice.service.js';
import { cacheGetOrSet, CacheKey, CacheTTL } from '../utils/cache.js';
import { assertAllowedExtension, assertFileSignature } from '../utils/fileValidation.js';

export const startInterviewSchema = z.object({
  domain: z.enum(INTERVIEW_DOMAIN_IDS),
  type: z.enum(['mock', 'voice', 'video']).default('mock'),
  jobId: objectIdSchema.optional(),
  count: z.union([z.literal(3), z.literal(5), z.literal(8)]).default(5),
});

export const answerSchema = z.object({
  interviewId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid interviewId'),
  questionIndex: questionIndexSchema,
  answer: z.string().trim().min(1).max(15000),
});

export const videoAnswerSchema = z.object({
  interviewId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid interviewId'),
  questionIndex: questionIndexSchema,
  durationSeconds: z.coerce.number().min(0).max(3600).optional(),
});

const DOMAIN_LABELS_MAP = DOMAIN_LABELS;

export async function getInterviewDomains(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const data = await cacheGetOrSet(CacheKey.interviewDomains(userId), CacheTTL.MEDIUM, async () => {
      const profile = await Profile.findOne({ userId }).lean();
      return getInterviewDomainsPayload(profile as IProfile | null);
    });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function startInterview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { domain, type, jobId, count } = req.body as z.infer<typeof startInterviewSchema>;
    const job = jobId ? await Job.findById(jobId) : null;
    if (jobId && !job) throw new AppError('Job not found', 404);
    const role = job ? {
      jobId: job._id, jobTitle: job.title, companyName: job.company,
      jobDescription: job.description.slice(0, 2500), jobSkills: job.skills.slice(0, 40), maxQuestions: count,
    } : undefined;

    const profile = await Profile.findOne({ userId }).lean();
    const streamContext = profile
      ? {
          academicStream: profile.academicStream,
          streamLabel: getStreamLabel(profile.academicStream),
          branch: profile.education?.branch,
          targetRole: profile.careerPreferences?.targetRole,
        }
      : undefined;

    const questions = await generateInterviewQuestions(
      userId,
      DOMAIN_LABELS_MAP[domain] ?? domain,
      count,
      streamContext,
      role
    );

    const interview = await Interview.create({
      userId,
      type,
      domain,
      questions,
      liveMeta: role,
      currentQuestionIndex: 0,
      status: 'in_progress',
    });

    await logActivity(userId, 'start', 'interview', interview._id.toString());
    res.status(201).json({
      success: true,
      data: {
        interview,
        currentQuestion: questions[0],
        ...(type === 'video' ? { config: VIDEO_INTERVIEW_CONFIG } : {}),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function submitAnswer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { interviewId, answer } = req.body;

    const interview = await Interview.findOne({ _id: interviewId, userId });
    if (!interview) throw new AppError('Interview not found', 404);
    const data = await recordPracticeAnswer(userId, interview, answer, req.body.questionIndex,
      interview.type === 'voice' ? { transcript: answer } : undefined);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function submitVideoAnswer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { interviewId, questionIndex, durationSeconds } = req.body as z.infer<typeof videoAnswerSchema>;

    if (!req.file) throw new AppError('No video recording uploaded', 400);
    assertAllowedExtension(req.file.originalname, ['mp4', 'webm', 'mov', 'mpeg', 'mpg']);
    assertFileSignature(req.file.buffer, req.file.mimetype);

    const interview = await Interview.findOne({
      _id: interviewId,
      userId,
      type: 'video',
      status: 'in_progress',
    });
    if (!interview) throw new AppError('Video interview not found or already completed', 404);

    if (interview.currentQuestionIndex !== questionIndex) throw new AppError('This question was already answered.', 409);

    // A transcription failure leaves the question open. Never grade a placeholder or upload an unusable video.
    const transcript = await transcribeAudio(req.file.buffer, req.file.mimetype);
    const { url, publicId, duration } = await uploadVideoToCloudinary(
      req.file.buffer,
      'interview-answers'
    );

    const data = await recordPracticeAnswer(userId, interview, transcript, questionIndex, {
      transcript, videoUrl: url, videoPublicId: publicId, durationSeconds: durationSeconds ?? duration ?? 0,
    });
    res.json({ success: true, data: { ...data, videoUrl: url, transcript } });
  } catch (error) {
    next(error);
  }
}

export async function getInterviewReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const session = await Interview.findOne({ _id: req.params.id, userId }).select('+practiceAnswers').lean();
    if (!session) throw new AppError('Interview not found', 404);
    const { practiceAnswers = [], ...interview } = session;
    // Earlier sessions kept individual answer documents.
    const earlier = practiceAnswers.length < interview.currentQuestionIndex
      ? await InterviewAnswer.find({ interviewId: session._id, userId }).sort({ questionIndex: 1 }).lean() : [];
    const answers = [...earlier, ...practiceAnswers];
    res.json({ success: true, data: { interview, answers } });
  } catch (error) {
    next(error);
  }
}

export async function getInterviews(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const interviews = await Interview.find({ userId: req.user!.userId }).sort({ updatedAt: -1 }).lean();
    res.json({ success: true, data: interviews });
  } catch (error) {
    next(error);
  }
}
