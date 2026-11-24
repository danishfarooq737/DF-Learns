import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { validateQuery } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notification.controller';
import { notificationListQuerySchema } from './notification.validators';

/**
 * Notification routes, mounted under /api/v1/notifications. Every route
 * is authenticated; the service scopes everything to the caller, so a
 * user can only ever see or change their own notifications.
 */
export const notificationRoutes = Router();

notificationRoutes.get(
  '/',
  asyncHandler(authenticate),
  validateQuery(notificationListQuerySchema),
  asyncHandler(listNotifications),
);

notificationRoutes.get(
  '/unread-count',
  asyncHandler(authenticate),
  asyncHandler(getUnreadCount),
);

notificationRoutes.patch(
  '/:notificationId/read',
  asyncHandler(authenticate),
  asyncHandler(markNotificationRead),
);

notificationRoutes.post(
  '/read-all',
  asyncHandler(authenticate),
  asyncHandler(markAllNotificationsRead),
);
