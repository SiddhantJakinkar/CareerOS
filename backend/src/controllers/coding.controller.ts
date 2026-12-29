import { trusted } from 'mongoose';
import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { CodingTest } from '../models/CodingTest.js';
import { CodingResult } from '../models/CodingResult.js';
import { Report } from '../models/Report.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  logActivity,
  updatePlacementReadiness,
} from '../services/recommendation.service.js';
import {
  buildAssessmentHub,
  generatePersonalizedTest,
  getAssessmentTestForClient,
  assertUserCanAccessTest,
} from '../services/assessment.service.js';
import { ASSESSMENT_SEED_TESTS } from '../data/assessmentSeedTests.js';
import { invalidateAssessmentCatalog, cacheDel, CacheKey } from '../utils/cache.js';

export const submitTestSchema = z.object({
  attemptId: z.string().uuid().optional(),
  testId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid testId'),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(64),
        answer: z.string().max(2000),
        timeSpent: z.number().min(0).max(36000).default(0),
      })
    )
    .max(100)
    .refine((answers) => new Set(answers.map((a) => a.questionId)).size === answers.length,
      'Each question can only be answered once'),
  timeTaken: z.number().min(0).max(36000).default(0),
});

const SEED_TESTS = ASSESSMENT_SEED_TESTS;

let assessmentTestsSeeded = false;

export async function seedAssessmentTestsIfNeeded(): Promise<void> {
  if (assessmentTestsSeeded) return;

  for (const test of SEED_TESTS) {
    await CodingTest.findOneAndUpdate(
      { title: test.title, isPersonalized: trusted({ $ne: true }) },
      { ...test, isActive: true },
      { upsert: true }
    );
  }
  await invalidateAssessmentCatalog();
  assessmentTestsSeeded = true;
}

export async function getTests(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const hub = await buildAssessmentHub(userId);

    res.json({
      success: true,
      data: hub,
    });
  } catch (error) {
    next(error);
  }
}

export async function generatePersonalized(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const test = await generatePersonalizedTest(userId);
    res.status(201).json({
      success: true,
      data: {
        id: test._id,
        category: test.category,
        title: test.title,
        description: test.description,
        duration: test.duration,
        totalPoints: test.totalPoints,
        isPersonalized: true,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getTest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const test = await getAssessmentTestForClient(String(req.params.id), userId);
    if (!test) throw new AppError('Test not found', 404);

    res.json({
      success: true,
      data: test,
    });
  } catch (error) {
    next(error);
  }
}

export async function submitTest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { testId, attemptId, answers, timeTaken }: z.infer<typeof submitTestSchema> = req.body;

    const test = await CodingTest.findById(testId);
    if (!test) throw new AppError('Test not found', 404);
    assertUserCanAccessTest(test, userId);

    const submissions = new Map(answers.map(answer => [answer.questionId, answer]));
    if (answers.some(answer => !test.questions.some(q => q.id === answer.questionId))) {
      throw new AppError('Unknown question', 400);
    }

    const topics = new Map<string, { correct: number; total: number; percentage: number }>();
    let score = 0;
    // Skips count toward both the overall score and the relevant topic's denominator.
    const graded = test.questions.map(question => {
      const submission = submissions.get(question.id);
      const answer = submission?.answer ?? '';
      const isCorrect = !!answer.trim() && answer.trim().toLowerCase() === question.correctAnswer.trim().toLowerCase();
      const pointsEarned = isCorrect ? question.points : 0;
      score += pointsEarned;

      const topic = topics.get(question.topic) ?? { correct: 0, total: 0, percentage: 0 };
      topics.set(question.topic, topic);
      topic.total++;
      if (isCorrect) topic.correct++;
      return { questionId: question.id, answer, isCorrect, pointsEarned, timeSpent: submission?.timeSpent ?? 0 };
    });
    for (const stats of topics.values()) {
      stats.percentage = Math.round(stats.correct / stats.total * 100);
    }
    const topicAnalysis = Object.fromEntries(topics);
    const weakAreas = Object.keys(topicAnalysis).filter(topic => topicAnalysis[topic].percentage < 60);
    const record = {
      userId, attemptId, testId, category: test.category, score, maxScore: test.totalPoints,
      percentage: Math.round(score / test.totalPoints * 100), answers: graded, topicAnalysis, weakAreas,
      recommendations: weakAreas.map(topic => `Practice more ${topic} problems`), timeTaken,
    };

    let result;
    try {
      result = await CodingResult.create(record);
    } catch (error) {
      if (!attemptId || (error as { code?: number }).code !== 11000) throw error;
      result = await CodingResult.findOne({ userId, attemptId });
      if (!result) throw error;
      if (String(result.testId) !== testId || result.answers.length !== graded.length ||
          result.answers.some(a => a.answer !== (submissions.get(a.questionId)?.answer ?? ''))) {
        throw new AppError('Different answers were already recorded for this attempt. Check Progress & reports.', 409);
      }
    }

    // A lost response may occur between writes. Repair missing work without creating a
    // second report or replacing a newer score with the result of an old attempt.
    await updatePlacementReadiness(userId);
    const reportKey = { _id: result._id, userId, type: 'coding' };
    const report = await Report.updateOne(
      reportKey,
      { $setOnInsert: {
        title: `${test.title} Results`, data: { result, topicAnalysis: result.topicAnalysis },
        score: result.percentage, createdAt: result.completedAt,
      } },
      { upsert: true }
    ).catch(async error => {
      // Concurrent upserts can both see a missing report before one wins the _id insert.
      // A duplicate is only success if that exact student's report references this result.
      if (error.code !== 11000 || !await Report.exists({ ...reportKey, 'data.result._id': reportKey._id })) {
        throw error;
      }
      return { upsertedCount: 0 };
    });
    if (report.upsertedCount) await logActivity(userId, 'complete', 'coding_test', result._id.toString());
    await cacheDel(CacheKey.assessmentTest(testId));
    if (test.isPersonalized) {
      await cacheDel(CacheKey.assessmentTest(`${testId}:${userId}`));
    }
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getResults(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const results = await CodingResult.find({ userId: req.user!.userId })
      .populate('testId', 'title category description duration totalPoints isPersonalized')
      .sort({ completedAt: -1 })
      .lean();
    res.json({ success: true, data: results });
  } catch (error) {
    next(error);
  }
}
