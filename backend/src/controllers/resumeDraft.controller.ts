import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { draftContent, ResumeDraft } from '../models/ResumeDraft.js';
import { AppError } from '../middleware/errorHandler.js';

export const saveDraftSchema = z.object({
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1),
  content: draftContent,
}).strict();

export async function getDraft(req: Request, res: Response, next: NextFunction) {
  try {
    const draft = await ResumeDraft.findById(req.user!.userId).lean();
    res.json({ success: true, data: { revision: draft?.revision ?? 0, versions: draft?.versions ?? [] } });
  } catch (error) {
    next(error);
  }
}

function versionConflict() {
  return new AppError('A newer resume was saved in another tab. Review the latest version before saving again.', 409);
}

export async function saveDraft(req: Request, res: Response, next: NextFunction) {
  try {
    const { revision, content }: z.infer<typeof saveDraftSchema> = req.body;
    const version = { number: revision + 1, createdAt: new Date(), content };
    const draft = await ResumeDraft.findOneAndUpdate(
      { _id: req.user!.userId, revision },
      { $inc: { revision: 1 }, $push: { versions: { $each: [version], $position: 0, $slice: 8 } } },
      { new: true, upsert: revision === 0, setDefaultsOnInsert: false }
    ).lean();
    if (!draft) throw versionConflict();
    res.json({ success: true, data: { revision: draft.revision, versions: draft.versions } });
  } catch (error) {
    next((error as { code?: number })?.code === 11000 ? versionConflict() : error);
  }
}
