import { Router } from 'express';
import {
  getNotifications,
  markAsRead,
  markAllRead,
  getUnreadCount,
} from '../controllers/notification.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate, objectIdParamSchema } from '../middleware/validate.js';

const router = Router();

router.use(authenticate);

router.get('/', getNotifications);
router.get('/unread-count', getUnreadCount);
router.patch('/read-all', markAllRead);
router.patch('/:id/read', validate(objectIdParamSchema('id'), 'params'), markAsRead);

export default router;
