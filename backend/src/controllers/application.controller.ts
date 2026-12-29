import { cacheDel, CacheKey, invalidateDashboard } from '../utils/cache.js';
import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { requireOpenJob } from '../services/job.service.js';
import { SavedJob } from '../models/SavedJob.js';
import { Application } from '../models/Application.js';
import { CoverLetter } from '../models/CoverLetter.js';
import { Job } from '../models/Job.js';
import { Profile } from '../models/Profile.js';
import { Resume } from '../models/Resume.js';
import { generateCoverLetter } from '../ai/prompts/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { logActivity, createNotification } from '../services/recommendation.service.js';

export const applicationSchema = z.object({
  jobId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid jobId'),
  status: z
    .enum(['saved', 'applied', 'interview_scheduled', 'technical_round', 'hr_round', 'rejected', 'selected', 'offer_received'])
    .optional(),
  notes: z.string().max(2000).optional(),
});

export const updateApplicationSchema = z.object({
  status: z
    .enum(['saved', 'applied', 'interview_scheduled', 'technical_round', 'hr_round', 'rejected', 'selected', 'offer_received'])
    .optional(),
  notes: z.string().max(2000).optional(),
});

export const coverLetterSchema = z.object({
  jobId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid jobId'),
});

async function ensureBookmark(userId: string, jobId: string) {
  await requireOpenJob(jobId);
  await SavedJob.updateOne({ userId, jobId }, { $setOnInsert: { userId, jobId } }, { upsert: true });
}

export async function createApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { jobId, status = 'saved', notes } = req.body;

    if (status === 'saved') await ensureBookmark(userId, jobId);
    else if (!await Job.exists({ _id: jobId })) throw new AppError('Job not found', 404);
    const previous = await Application.findOne({ userId, jobId });
    if (previous && (previous.status === status || ['saved', 'applied'].includes(status) && previous.status !== 'saved')) {
      res.json({ success: true, data: previous });
      return;
    }

    const application = await Application.findOneAndUpdate(
      { userId, jobId },
      {
        userId,
        jobId,
        status,
        ...(notes !== undefined ? { notes } : {}),
        $push: { timeline: { status, note: notes, date: new Date() } },
        ...(status === 'applied' ? { appliedAt: new Date() } : {}),
      },
      { upsert: true, new: true }
    );

    await invalidateDashboard(userId);
    await logActivity(userId, 'create', 'application', application!._id.toString());
    res.status(201).json({ success: true, data: application });
  } catch (error) {
    next(error);
  }
}

export async function getApplications(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const [rows, bookmarks] = await Promise.all([
      Application.find({ userId }).populate('jobId').sort({ updatedAt: -1 }),
      SavedJob.distinct('jobId', { userId }),
    ]);
    // Only an active bookmark belongs in Saved. Keep notes and history for re-saving.
    const bookmarked = new Set(bookmarks.map(String));
    const applications = rows.filter(row =>
      row.status !== 'saved' || (row.jobId && bookmarked.has(String(row.jobId._id)))
    );
    res.json({ success: true, data: applications });
  } catch (error) {
    next(error);
  }
}

export async function updateApplication(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { status, notes } = req.body;

    const application = await Application.findOne({ _id: req.params.id, userId });
    if (!application) throw new AppError('Application not found', 404);

    const changed = status !== undefined && application.status !== status;
    if (status === 'saved') await ensureBookmark(userId, String(application.jobId));
    if (changed) {
      application.status = status;
      application.timeline.push({ status, note: notes, date: new Date() });
      if (status === 'applied' && !application.appliedAt) {
        application.appliedAt = new Date();
      }
    }
    if (notes !== undefined) application.notes = notes;
    await application.save();
    await invalidateDashboard(userId);

    if (changed) {
      await createNotification(
        userId,
        'Application Updated',
        'Status changed to ' + status.replaceAll('_', ' '),
        'application',
        '/applications'
      );
      await cacheDel(CacheKey.notifUnread(userId));
    }

    res.json({ success: true, data: application });
  } catch (error) {
    next(error);
  }
}

export async function generateCoverLetterHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { jobId } = req.body;

    const [job, profile, resume] = await Promise.all([
      Job.findById(jobId),
      Profile.findOne({ userId }),
      Resume.findOne({ userId, isActive: true, generatedForJobId: null }).sort({ createdAt: -1 }),
    ]);

    if (!job) throw new AppError('Job not found', 404);
    if (!profile) throw new AppError('Profile not found', 404);

    const profileData = JSON.stringify(profile);
    const resumeText = resume?.rawText ?? '';

    const result = await generateCoverLetter(
      userId,
      profileData,
      resumeText,
      job.description,
      job.company
    );

    const coverLetter = await CoverLetter.findOneAndUpdate(
      { userId, jobId },
      {
        userId,
        jobId,
        content: result.content,
        companyName: job.company,
        jobTitle: job.title,
      },
      { upsert: true, new: true }
    );

    await logActivity(userId, 'generate', 'cover_letter', coverLetter!._id.toString());
    res.json({ success: true, data: coverLetter });
  } catch (error) {
    next(error);
  }
}

export async function getCoverLetter(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const coverLetter = await CoverLetter.findOne({
      userId: req.user!.userId,
      jobId: req.params.jobId,
    });
    if (!coverLetter) throw new AppError('Cover letter not found', 404);
    res.json({ success: true, data: coverLetter });
  } catch (error) {
    next(error);
  }
}
