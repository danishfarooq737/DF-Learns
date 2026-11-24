import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import * as notificationService from '@/services/notification.service';
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '@/services/notification.service';
import type { AppNotification } from '@/types/api';

/**
 * Frontend notification tests: the service layer is verified against a
 * mocked api-client (URLs + payloads), and the bell is verified as a
 * component with mocked services — no network is involved.
 */

vi.mock('@/lib/api-client', () => ({
  apiRequest: vi.fn(),
  apiDownload: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

/** Fresh mock call history for every test (the apiRequest mock is shared file-wide). */
beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const sampleNotifications: AppNotification[] = [
  {
    id: 'notification-1',
    type: 'enrollment_confirmed',
    title: 'Enrolled — React for Beginners',
    message: 'You are enrolled in "React for Beginners".',
    courseId: 'course-1',
    read: false,
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
  },
  {
    id: 'notification-2',
    type: 'quiz_passed',
    title: 'Quiz passed — React Basics Check',
    message: 'You passed "React Basics Check" with 100%.',
    courseId: 'course-1',
    quizId: 'quiz-1',
    read: true,
    createdAt: new Date(Date.now() - 3_600_000).toISOString(),
    updatedAt: new Date(Date.now() - 3_600_000).toISOString(),
  },
];

const firstSampleNotification = sampleNotifications[0] as AppNotification;

describe('notification.service', () => {
  it('lists notifications, counts unread, and marks read / read-all', async () => {
    const { apiRequest } = await import('@/lib/api-client');
    const mockedRequest = vi.mocked(apiRequest);
    mockedRequest
      .mockResolvedValueOnce({ notifications: sampleNotifications, pagination: {} })
      .mockResolvedValueOnce({ unreadCount: 1 })
      .mockResolvedValueOnce({ notification: { ...firstSampleNotification, read: true } })
      .mockResolvedValueOnce({ markedReadCount: 1 });

    const listed = await listNotifications(1, 10);
    expect(listed.notifications).toEqual(sampleNotifications);
    expect(mockedRequest.mock.calls[0]).toEqual(['/notifications?page=1&limit=10']);

    const counted = await getUnreadNotificationCount();
    expect(counted.unreadCount).toBe(1);
    expect(mockedRequest.mock.calls[1]).toEqual(['/notifications/unread-count']);

    const marked = await markNotificationAsRead('notification-1');
    expect(marked.notification.read).toBe(true);
    expect(mockedRequest.mock.calls[2]).toEqual([
      '/notifications/notification-1/read',
      { method: 'PATCH', body: JSON.stringify({}) },
    ]);
    const allRead = await markAllNotificationsAsRead();
    expect(allRead.markedReadCount).toBe(1);
    expect(mockedRequest.mock.calls[3]).toEqual([
      '/notifications/read-all',
      { method: 'POST', body: JSON.stringify({}) },
    ]);
  });
});

/** Component tests stub the service with spies (the service itself is real and tested above). */
function renderWithProviders(node: React.ReactNode): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('NotificationBell', () => {
  it('shows the unread badge, opens the panel, and marks a notification read on click', async () => {
    vi.spyOn(notificationService, 'getUnreadNotificationCount').mockResolvedValue({
      unreadCount: 1,
    });
    vi.spyOn(notificationService, 'listNotifications').mockResolvedValue({
      notifications: sampleNotifications,
      pagination: {
        page: 1,
        limit: 10,
        totalItems: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    const markReadSpy = vi
      .spyOn(notificationService, 'markNotificationAsRead')
      .mockResolvedValue({
        notification: { ...firstSampleNotification, read: true },
      });
    renderWithProviders(<NotificationBell />);

    const bellButton = await screen.findByRole('button', {
      name: /Notifications, 1 unread/,
    });
    expect(bellButton).toBeInTheDocument();

    fireEvent.click(bellButton);
    expect(
      await screen.findByText('Enrolled — React for Beginners'),
    ).toBeInTheDocument();
    expect(screen.getByText('Quiz passed — React Basics Check')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Enrolled — React for Beginners'));
    await waitFor(() => {
      expect(markReadSpy).toHaveBeenCalledWith('notification-1');
    });
  });

  it('marks all notifications read from the panel', async () => {
    vi.spyOn(notificationService, 'getUnreadNotificationCount').mockResolvedValue({
      unreadCount: 2,
    });
    vi.spyOn(notificationService, 'listNotifications').mockResolvedValue({
      notifications: sampleNotifications,
      pagination: {
        page: 1,
        limit: 10,
        totalItems: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    const markAllReadSpy = vi
      .spyOn(notificationService, 'markAllNotificationsAsRead')
      .mockResolvedValue({ markedReadCount: 2 });
    renderWithProviders(<NotificationBell />);

    fireEvent.click(
      await screen.findByRole('button', { name: /Notifications, 2 unread/ }),
    );
    expect(
      await screen.findByText('Enrolled — React for Beginners'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Mark all read/ }));
    await waitFor(() => {
      expect(markAllReadSpy).toHaveBeenCalled();
    });
  });

  it('closes the panel when Escape is pressed', async () => {
    vi.spyOn(notificationService, 'getUnreadNotificationCount').mockResolvedValue({
      unreadCount: 1,
    });
    vi.spyOn(notificationService, 'listNotifications').mockResolvedValue({
      notifications: sampleNotifications,
      pagination: {
        page: 1,
        limit: 10,
        totalItems: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    renderWithProviders(<NotificationBell />);

    fireEvent.click(
      await screen.findByRole('button', { name: /Notifications, 1 unread/ }),
    );
    expect(
      await screen.findByText('Enrolled — React for Beginners'),
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(
        screen.queryByText('Enrolled — React for Beginners'),
      ).not.toBeInTheDocument();
    });
  });

  it('shows the empty state when there are no notifications', async () => {
    vi.spyOn(notificationService, 'getUnreadNotificationCount').mockResolvedValue({
      unreadCount: 0,
    });
    vi.spyOn(notificationService, 'listNotifications').mockResolvedValue({
      notifications: [],
      pagination: {
        page: 1,
        limit: 10,
        totalItems: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    renderWithProviders(<NotificationBell />);

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText('No notifications yet.')).toBeInTheDocument();
  });
});
