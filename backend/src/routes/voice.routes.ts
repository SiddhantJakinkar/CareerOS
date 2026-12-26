import { Router } from 'express';
import { transcribeVoice, evaluateVoice, voiceEvaluateSchema } from '../controllers/voice.controller.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { uploadAudio } from '../middleware/upload.js';
import { aiLimiter, uploadLimiter, limitAttachedAudio } from '../middleware/rateLimiter.js';

const router = Router();

router.use(authenticate);

router.post('/transcribe', uploadLimiter, aiLimiter, uploadAudio.single('audio'), transcribeVoice);
router.post('/evaluate', aiLimiter, uploadAudio.single('audio'), limitAttachedAudio, validate(voiceEvaluateSchema), evaluateVoice);

export default router;
