import { Bell, CheckCheck } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '@/services/notification.service';
import type { AppNotification } from '@/types/api';

/** Formats a notification time as a short relative label ("2h ago"). */
function relativeTime(isoDate: string): string {
  const seconds = Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000);
  if (seconds < 60) {
    return 'just now';
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function NotificationRow({
  notification,
  onOpen,
}: {
  notification: AppNotification;
  onOpen: (notification: AppNotification) => void;
}): ReactElement {
  return (
    <button
      type="button"
      onClick={() => onOpen(notification)}
      className="w-full rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted"
    >
      <span className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium leading-snug">{notification.title}</span>
        {!notification.read ? (
          <span
            className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
            aria-label="Unread"
          />
        ) : null}
      </span>
      <span className="mt-0.5 block text-sm text-muted-foreground">
        {notification.message}
      </span>
      <span className="mt-1 block text-xs text-muted-foreground">
        {relativeTime(notification.createdAt)}
      </span>
    </button>
  );
}

/**
 * Header notification bell: unread badge, dropdown panel with the
 * newest notifications, mark-as-read on open and a mark-all-read
 * button. The badge refreshes every minute so it stays current while
 * the app is open.
 */
export function NotificationBell(): ReactElement {
  const [panelOpen, setPanelOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Escape closes the open panel (keyboard users have no overlay to click).
  useEffect(() => {
    if (!panelOpen) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setPanelOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [panelOpen]);

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => getUnreadNotificationCount(),
    retry: false,
    refetchInterval: 60_000,
  });
  const unreadCount = unreadQuery.data?.unreadCount ?? 0;

  const listQuery = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () => listNotifications(1, 10),
    retry: false,
    enabled: panelOpen,
  });

  const refreshNotifications = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markReadMutation = useMutation({
    mutationFn: (notificationId: string) => markNotificationAsRead(notificationId),
    onSettled: () => {
      void refreshNotifications();
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => markAllNotificationsAsRead(),
    onSettled: () => {
      void refreshNotifications();
    },
  });

  const onOpenNotification = (notification: AppNotification): void => {
    if (!notification.read) {
      markReadMutation.mutate(notification.id);
    }
    setPanelOpen(false);
    if (notification.courseId !== undefined) {
      navigate(`/courses/${notification.courseId}`);
    } else if (notification.certificateId !== undefined) {
      navigate('/certificates');
    }
  };

  const notifications = listQuery.data?.notifications ?? [];

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setPanelOpen((open) => !open)}
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : 'Notifications'
        }
        aria-expanded={panelOpen}
      >
        <Bell className="size-5" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
            {unreadCount > 99 ? '99+' : String(unreadCount)}
          </span>
        ) : null}
      </Button>

      {panelOpen ? (
        <>
          <button
            type="button"
            aria-label="Close notifications"
            className="fixed inset-0 z-30 cursor-default"
            onClick={() => setPanelOpen(false)}
          />
          <div className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border bg-card shadow-lg sm:w-96">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Notifications</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => markAllReadMutation.mutate()}
                disabled={markAllReadMutation.isPending || unreadCount === 0}
              >
                <CheckCheck className="mr-1.5 size-4" aria-hidden="true" />
                Mark all read
              </Button>
            </div>
            <div className="max-h-96 space-y-1 overflow-y-auto p-2">
              {listQuery.isPending ? (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  Loading notifications…
                </p>
              ) : notifications.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  No notifications yet.
                </p>
              ) : (
                notifications.map((notification) => (
                  <NotificationRow
                    key={notification.id}
                    notification={notification}
                    onOpen={onOpenNotification}
                  />
                ))
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
