import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { getPlacementOverview, getStudentDetail, getColleges } from '../services/placement.service.js';
import { Profile } from '../models/Profile.js';
import { AppError } from '../middleware/errorHandler.js';

export const overviewQuerySchema = z.object({
  college: z.string().trim().max(120).optional(),
});

export function resolveCounselorCollege(
  role: string | undefined,
  collegeName: string | undefined
): string | undefined {
  if (role === 'admin') return undefined;
  const trimmed = collegeName?.trim();
  if (!trimmed) {
    throw new AppError('Counselor institution not assigned', 403);
  }
  return trimmed;
}

async function getScopedCollegeForStaff(req: Request): Promise<string | undefined> {
  if (req.user?.role === 'admin') return undefined;
  const staffProfile = await Profile.findOne({ userId: req.user!.userId })
    .select('education.collegeName')
    .lean();
  return resolveCounselorCollege(req.user?.role, staffProfile?.education?.collegeName);
}

export async function getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const scopedCollege = await getScopedCollegeForStaff(req);
    const college = scopedCollege ?? (req.query.college as string | undefined);
    const overview = await getPlacementOverview(college, Boolean(scopedCollege));
    res.json({ success: true, data: overview });
  } catch (error) {
    next(error);
  }
}

export async function getCollegesList(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const scopedCollege = await getScopedCollegeForStaff(req);
    if (scopedCollege) {
      res.json({ success: true, data: [scopedCollege] });
      return;
    }
    const colleges = await getColleges();
    res.json({ success: true, data: colleges });
  } catch (error) {
    next(error);
  }
}

export async function getStudent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const scopedCollege = await getScopedCollegeForStaff(req);
    const detail = await getStudentDetail(String(req.params.userId), scopedCollege);
    if (!detail) {
      res.status(404).json({ success: false, message: 'Student not found' });
      return;
    }
    res.json({ success: true, data: detail });
  } catch (error) {
    next(error);
  }
}
