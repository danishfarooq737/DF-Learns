import { notFoundError } from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import { logger } from '../../utils/logger';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import { toNotificationView, type NotificationView } from './notification.model';
import {
  countNotificationsForUser,
  countUnreadForUser,
  createNotification as createNotificationRecord,
  findNotificationById,
  listNotificationsForUser,
  markAllNotificationsReadForUser,
  saveNotification,
} from './notification.repository';
import {
  toNotificationAttributes,
  type NotificationListQuery,
  type NotifyUserInput,
} from './notification.validators';

export interface NotificationListView {
  notifications: NotificationView[];
  pagination: PaginationMeta;
}

export interface UnreadCountView {
  unreadCount: number;
}

export interface MarkAllReadView {
  markedReadCount: number;
}

/**
 * Creates a notification for one user. This is a side effect of another
 * operation (enrollment, course workflow, quiz submission, certificate
 * issuance), so a failure here must never break the triggering
 * operation: errors are logged and swallowed, and the caller proceeds.
 */
export async function notifyUser(input: NotifyUserInput): Promise<void> {
  try {
    await createNotificationRecord(toNotificationAttributes(input));
  } catch (error) {
    logger.warn(
      { error, userId: input.userId, type: input.type },
      'Notification could not be created — the triggering operation still succeeded',
    );
  }
}

/** GET /api/v1/notifications — the caller's own notifications, newest first. */
export async function listMyNotifications(
  userId: string,
  query: NotificationListQuery,
): Promise<NotificationListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [notifications, totalItems] = await Promise.all([
    listNotificationsForUser(userId, pagination.skip, pagination.limit),
    countNotificationsForUser(userId),
  ]);
  return {
    notifications: notifications.map((notification) => toNotificationView(notification)),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/** GET /api/v1/notifications/unread-count — the caller's unread total. */
export async function getUnreadNotificationCount(
  userId: string,
): Promise<UnreadCountView> {
  return { unreadCount: await countUnreadForUser(userId) };
}

/**
 * PATCH /api/v1/notifications/:notificationId/read — marks one of the
 * caller's own notifications as read. Another user's notification is a
 * 404 (never a 403) so notification ids cannot be probed.
 */
export async function markNotificationAsRead(
  userId: string,
  notificationId: string,
): Promise<NotificationView> {
  const notification = await findNotificationById(
    assertObjectId(notificationId, 'Notification'),
  );
  if (notification === null || notification.user.toString() !== userId) {
    throw notFoundError('Notification');
  }
  if (!notification.read) {
    notification.read = true;
    await saveNotification(notification);
  }
  return toNotificationView(notification);
}

/** POST /api/v1/notifications/read-all — marks every unread notification as read. */
export async function markAllNotificationsAsRead(
  userId: string,
): Promise<MarkAllReadView> {
  return { markedReadCount: await markAllNotificationsReadForUser(userId) };
}
