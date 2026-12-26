import { Router } from 'express';
import {
  listJobs,
  getRecommended,
  getTrending,
  getLatest,
  getJob,
  getJobMatchAnalysis,
  saveJob,
  unsaveJob,
  getSavedJobs,
  syncJobsFromNetwork,
  getSyncStatus,
  jobSearchSchema,
  jobSyncSchema,
} from '../controllers/job.controller.js';
import { validate, objectIdParamSchema } from '../middleware/validate.js';
import { authenticate, authorize, optionalAuthenticate } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimiter.js';

const router = Router();
const validateJobIdParam = validate(objectIdParamSchema('id'), 'params');

router.get('/', optionalAuthenticate, validate(jobSearchSchema, 'query'), listJobs);
router.get('/sync/status', authenticate, authorize('admin', 'counselor'), getSyncStatus);
router.post('/sync', authenticate, authorize('admin', 'counselor'), validate(jobSyncSchema), syncJobsFromNetwork);
router.get('/trending', getTrending);
router.get('/latest', getLatest);
router.get('/recommended', authenticate, getRecommended);
router.get('/saved', authenticate, getSavedJobs);
router.get('/:id', optionalAuthenticate, validateJobIdParam, getJob);
router.get('/:id/match', authenticate, validateJobIdParam, aiLimiter, getJobMatchAnalysis);
router.post('/:id/save', authenticate, validateJobIdParam, saveJob);
router.delete('/:id/save', authenticate, validateJobIdParam, unsaveJob);

export default router;
