import { Router } from 'express';
import {
  getSkillGap,
  generateRoadmapHandler,
  getRoadmaps,
  updateRoadmapProgress,
  skillGapSchema,
  roadmapSchema,
  updateRoadmapSchema,
} from '../controllers/skills.controller.js';
import { validate, objectIdParamSchema } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.use(authenticate);

router.get('/gap', validate(skillGapSchema, 'query'), aiLimiter, getSkillGap);
router.post('/roadmap', aiLimiter, validate(roadmapSchema), generateRoadmapHandler);
router.get('/roadmap', getRoadmaps);
router.patch(
  '/roadmap/:id',
  validate(objectIdParamSchema('id'), 'params'),
  validate(updateRoadmapSchema),
  updateRoadmapProgress
);

export default router;
