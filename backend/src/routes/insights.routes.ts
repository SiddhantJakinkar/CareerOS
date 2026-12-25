import { Router } from 'express';
import {
  companyResearch,
  getCompanyResearch,
  salaryPrediction,
  getSalaryPrediction,
  autoApplyPrepare,
  jobIdSchema,
  salarySchema,
  salaryQuerySchema,
} from '../controllers/insights.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate, objectIdParamSchema } from '../middleware/validate.js';
import { aiLimiter } from '../middleware/rateLimiter.js';

const router = Router();
const validateJobIdParam = validate(objectIdParamSchema('jobId'), 'params');

router.use(authenticate);

router.post('/company-research', aiLimiter, validate(jobIdSchema), companyResearch);
router.get('/company-research/:jobId', validateJobIdParam, getCompanyResearch);
router.post('/salary-prediction', aiLimiter, validate(salarySchema), salaryPrediction);
router.get('/salary-prediction', validate(salaryQuerySchema, 'query'), getSalaryPrediction);
router.post('/auto-apply/:jobId', validateJobIdParam, aiLimiter, autoApplyPrepare);

export default router;
