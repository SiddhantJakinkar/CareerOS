import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { Profile } from '../models/Profile.js';
import { User } from '../models/User.js';
import { AppError } from '../middleware/errorHandler.js';
import { logActivity, refreshProfileScores } from '../services/recommendation.service.js';
import { ACADEMIC_STREAM_IDS } from '../constants/academicStreams.js';
import { cacheGetOrSet, CacheKey, CacheTTL } from '../utils/cache.js';

export const profileUpdateSchema = z.object({
  academicStream: z.enum(ACADEMIC_STREAM_IDS).optional(),
  phone: z.string().trim().max(30).optional(),
  location: z.string().trim().max(120).optional(),
  education: z
    .object({
      collegeName: z.string().trim().max(200).optional(),
      degree: z.string().trim().max(120).optional(),
      branch: z.string().trim().max(120).optional(),
      currentYear: z.number().int().min(1).max(10).nullable().optional(),
      graduationYear: z.number().int().min(1980).max(2050).nullable().optional(),
      cgpa: z.number().min(0).max(100).nullable().optional(),
    })
    .optional(),
  careerPreferences: z
    .object({
      targetRole: z.string().trim().max(120).optional(),
      preferredLocations: z.array(z.string().trim().max(100)).max(20).optional(),
      jobType: z.enum(['internship', 'full-time', 'part-time', 'contract']).optional(),
      workMode: z.enum(['remote', 'hybrid', 'onsite']).optional(),
      expectedSalary: z
        .object({
          min: z.number().min(0).max(100_000_000).optional(),
          max: z.number().min(0).max(100_000_000).optional(),
          currency: z.string().trim().max(10).default('INR'),
        })
        .optional()
        .nullable(),
    })
    .optional(),
  skills: z
    .object({
      languages: z.array(z.string().trim().max(80)).max(100).optional(),
      frameworks: z.array(z.string().trim().max(80)).max(100).optional(),
      databases: z.array(z.string().trim().max(80)).max(100).optional(),
      tools: z.array(z.string().trim().max(80)).max(100).optional(),
      certifications: z.array(z.string().trim().max(80)).max(100).optional(),
    })
    .optional(),
  linkedinUrl: z.string().trim().max(500).url().optional().or(z.literal('')),
  githubUrl: z.string().trim().max(500).url().optional().or(z.literal('')),
  portfolioUrl: z.string().trim().max(500).url().optional().or(z.literal('')),
});

export const onboardingSchema = profileUpdateSchema.extend({
  name: z.string().trim().min(2).max(100).optional(),
});

export async function getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const profile = await cacheGetOrSet(CacheKey.profile(userId), CacheTTL.MEDIUM, async () => {
      const doc = await Profile.findOne({ userId }).lean();
      if (!doc) throw new AppError('Profile not found', 404);
      return doc;
    });
    res.json({ success: true, data: profile });
  } catch (error) {
    next(error);
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const updates = req.body;

    if (updates.name) {
      await User.findByIdAndUpdate(userId, { name: updates.name });
    }

    const profile = await Profile.findOneAndUpdate(
      { userId },
      { $set: updates },
      { new: true, upsert: true }
    );

    await logActivity(userId, 'update', 'profile', profile!._id.toString());
    if (profile) await refreshProfileScores(profile);
    res.json({ success: true, data: profile });
  } catch (error) {
    next(error);
  }
}

export async function completeOnboarding(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const updates = req.body;

    if (updates.name) {
      await User.findByIdAndUpdate(userId, { name: updates.name });
    }

    const profile = await Profile.findOneAndUpdate(
      { userId },
      { $set: updates },
      { new: true, upsert: true }
    );

    await User.findByIdAndUpdate(userId, { onboardingCompleted: true });
    await logActivity(userId, 'complete', 'onboarding');

    if (profile) await refreshProfileScores(profile);
    res.json({ success: true, data: profile });
  } catch (error) {
    next(error);
  }
}
