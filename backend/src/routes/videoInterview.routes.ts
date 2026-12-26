import { Router } from 'express';
import {
  uploadVideo,
  listVideos,
  getVideo,
  removeVideo,
  videoUploadSchema,
} from '../controllers/videoInterview.controller.js';
import { authenticate } from '../middleware/auth.js';
import { uploadVideo as uploadMiddleware } from '../middleware/upload.js';
import { uploadLimiter, aiLimiter } from '../middleware/rateLimiter.js';
import { validate, objectIdParamSchema } from '../middleware/validate.js';

const router = Router();
const validateVideoId = validate(objectIdParamSchema('id'), 'params');

router.use(authenticate);

router.get('/', listVideos);
router.get('/:id', validateVideoId, getVideo);
router.post('/', uploadLimiter, aiLimiter, uploadMiddleware.single('video'), validate(videoUploadSchema), uploadVideo);
router.delete('/:id', validateVideoId, removeVideo);

export default router;
