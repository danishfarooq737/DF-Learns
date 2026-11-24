import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { requireAuthenticatedUserId } from '../../utils/requestUser';
import {
  getUnreadNotificationCount as getUnreadNotificationCountService,
  listMyNotifications as listMyNotificationsService,
  markAllNotificationsAsRead as markAllNotificationsAsReadService,
  markNotificationAsRead as markNotificationAsReadService,
} from './notification.service';
import type { NotificationListQuery } from './notification.validators';

/** GET /api/v1/notifications — the caller's own notifications, newest first. */
export async function listNotifications(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const query = request.validatedQuery as NotificationListQuery;
  const result = await listMyNotificationsService(userId, query);
  sendSuccess(response, 200, result, 'Notifications retrieved');
}

/** GET /api/v1/notifications/unread-count — the caller's unread total. */
export async function getUnreadCount(request: Request, response: Response): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const result = await getUnreadNotificationCountService(userId);
  sendSuccess(response, 200, result, 'Unread count retrieved');
}

/** PATCH /api/v1/notifications/:notificationId/read — marks one notification as read. */
export async function markNotificationRead(
  request: Request,
  response: Response,
): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const notificationId = request.params.notificationId as string;
  const result = await markNotificationAsReadService(userId, notificationId);
  sendSuccess(response, 200, { notification: result }, 'Notification marked as read');
}

/** POST /api/v1/notifications/read-all — marks every unread notification as read. */
export async function markAllNotificationsRead(
  request: Request,
  response: Response,
): Promise<void> {
  const userId = requireAuthenticatedUserId(request);
  const result = await markAllNotificationsAsReadService(userId);
  sendSuccess(response, 200, result, 'All notifications marked as read');
}
