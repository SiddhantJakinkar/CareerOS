import { Router } from 'express';
import {
  getOverview,
  getCollegesList,
  getStudent,
  overviewQuerySchema,
} from '../controllers/placement.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate, objectIdParamSchema } from '../middleware/validate.js';

const router = Router();

router.use(authenticate);
router.use(authorize('admin', 'counselor'));

router.get('/overview', validate(overviewQuerySchema, 'query'), getOverview);
router.get('/colleges', getCollegesList);
router.get('/students/:userId', validate(objectIdParamSchema('userId'), 'params'), getStudent);

export default router;
