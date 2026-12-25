import { Router } from 'express';
import {
  getConversations,
  getChat,
  postMessage,
  removeChat,
  sendMessageSchema,
} from '../controllers/chat.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate, objectIdParamSchema } from '../middleware/validate.js';
import { aiLimiter } from '../middleware/rateLimiter.js';

const router = Router();
const validateChatId = validate(objectIdParamSchema('id'), 'params');

router.use(authenticate);

router.get('/', getConversations);
router.get('/:id', validateChatId, getChat);
router.post('/', aiLimiter, validate(sendMessageSchema), postMessage);
router.delete('/:id', validateChatId, removeChat);

export default router;
