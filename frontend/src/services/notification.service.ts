import { apiRequest } from '@/lib/api-client';
import type { AppNotification, NotificationListResponse } from '@/types/api';

/** GET /api/v1/notifications — the caller's own notifications, newest first. */
export async function listNotifications(
  page = 1,
  limit = 12,
): Promise<NotificationListResponse> {
  return apiRequest<NotificationListResponse>(
    `/notifications?page=${page}&limit=${limit}`,
  );
}

/** GET /api/v1/notifications/unread-count — the caller's unread total. */
export async function getUnreadNotificationCount(): Promise<{ unreadCount: number }> {
  return apiRequest<{ unreadCount: number }>('/notifications/unread-count');
}

/** PATCH /api/v1/notifications/:notificationId/read — marks one notification as read. */
export async function markNotificationAsRead(
  notificationId: string,
): Promise<{ notification: AppNotification }> {
  return apiRequest<{ notification: AppNotification }>(
    `/notifications/${notificationId}/read`,
    { method: 'PATCH', body: JSON.stringify({}) },
  );
}

/** POST /api/v1/notifications/read-all — marks every unread notification as read. */
export async function markAllNotificationsAsRead(): Promise<{ markedReadCount: number }> {
  return apiRequest<{ markedReadCount: number }>('/notifications/read-all', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
