import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AdminDashboardPage } from '@/pages/AdminDashboardPage';
import { AdminUsersPage } from '@/pages/AdminUsersPage';
import { InstructorAnalyticsPage } from '@/pages/InstructorAnalyticsPage';
import type {
  AdminOverview,
  AdminUserListResponse,
  AuditLogListResponse,
  InstructorOverview,
  TrendsResponse,
} from '@/types/api';

/**
 * Sprint 8 page tests with mocked services (following courses.test.tsx).
 * Recharts' ResponsiveContainer needs ResizeObserver, which jsdom does
 * not provide — a no-op stub keeps the dashboard chart from crashing
 * the test render; the chart itself is asserted only via its heading.
 */
class ResizeObserverStub {
  public observe(): void {}
  public unobserve(): void {}
  public disconnect(): void {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub);

const sampleOverview: AdminOverview = {
  users: { total: 14, byRole: { student: 10, instructor: 3, admin: 1 } },
  courses: {
    total: 8,
    byStatus: { draft: 2, submitted: 0, approved: 0, published: 6, archived: 0 },
  },
  enrollments: { total: 12, active: 9, completed: 3, withdrawn: 0 },
  certificates: { total: 3 },
  quizAttempts: { total: 4, submitted: 4, passed: 2, passRate: 50, averagePercentage: 75 },
  aiUsage: { totalRequests: 0, totalTokensUsed: null, byFeature: [] },
};

const sampleTrends: TrendsResponse = {
  days: 30,
  from: '2026-10-25',
  to: '2026-11-23',
  series: [
    { date: '2026-11-21', newUsers: 0, newEnrollments: 0, completedEnrollments: 0, certificatesIssued: 0 },
    { date: '2026-11-22', newUsers: 2, newEnrollments: 1, completedEnrollments: 0, certificatesIssued: 0 },
    { date: '2026-11-23', newUsers: 12, newEnrollments: 11, completedEnrollments: 3, certificatesIssued: 3 },
  ],
};

const sampleAuditLogs: AuditLogListResponse = {
  auditLogs: [
    {
      id: 'audit-1',
      actor: { id: 'admin-1', name: 'Admin User', email: 'admin@dflearn.dev' },
      action: 'course.approved',
      targetType: 'course',
      targetId: 'course-1',
      details: { previousStatus: 'submitted', newStatus: 'approved' },
      createdAt: '2026-11-23T10:00:00.000Z',
    },
    {
      id: 'audit-2',
      actor: { id: 'admin-1', name: 'Admin User', email: 'admin@dflearn.dev' },
      action: 'user.role_changed',
      targetType: 'user',
      targetId: 'user-2',
      details: { previousRole: 'student', newRole: 'instructor' },
      createdAt: '2026-11-23T11:00:00.000Z',
    },
  ],
  pagination: {
    page: 1,
    limit: 8,
    totalItems: 2,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

const sampleInstructorOverview: InstructorOverview = {
  totalCourses: 2,
  totalStudentsTaught: 5,
  totalEnrollments: 6,
  courses: [
    {
      courseId: 'course-1',
      courseTitle: 'React for Beginners',
      courseStatus: 'published',
      enrollmentCount: 3,
      completedCount: 2,
      completionRate: 67,
      averageQuizScore: 67,
      quizAttempts: 2,
      studentsTaught: 3,
    },
    {
      courseId: 'course-2',
      courseTitle: 'Advanced React Patterns',
      courseStatus: 'draft',
      enrollmentCount: 0,
      completedCount: 0,
      completionRate: null,
      averageQuizScore: null,
      quizAttempts: 0,
      studentsTaught: 0,
    },
  ],
};

const sampleUsers: AdminUserListResponse = {
  users: [
    {
      id: 'user-1',
      name: 'Danish Farooq',
      email: 'danish@dflearn.dev',
      role: 'student',
      emailVerified: true,
      status: 'active',
      createdAt: '2026-11-23T10:00:00.000Z',
      updatedAt: '2026-11-23T10:00:00.000Z',
    },
    {
      id: 'user-2',
      name: 'Ayesha Khan',
      email: 'ayesha@dflearn.dev',
      role: 'instructor',
      emailVerified: true,
      status: 'suspended',
      createdAt: '2026-11-23T10:00:00.000Z',
      updatedAt: '2026-11-23T10:00:00.000Z',
    },
  ],
  pagination: {
    page: 1,
    limit: 12,
    totalItems: 2,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

const changeUserRoleMock = vi.fn(async (..._args: unknown[]) => sampleUsers.users[0]);
const changeUserStatusMock = vi.fn(async (..._args: unknown[]) => sampleUsers.users[1]);

vi.mock('@/services/analytics.service', () => ({
  getAdminOverview: vi.fn(async (): Promise<AdminOverview> => sampleOverview),
  getAdminTrends: vi.fn(async (): Promise<TrendsResponse> => sampleTrends),
  getInstructorOverview: vi.fn(async (): Promise<InstructorOverview> => sampleInstructorOverview),
  getInstructorCourseAnalytics: vi.fn(async () => {
    throw new Error('not used in these tests');
  }),
}));

vi.mock('@/services/admin.service', () => ({
  listAdminUsers: vi.fn(async (): Promise<AdminUserListResponse> => sampleUsers),
  getAdminUser: vi.fn(async () => sampleUsers.users[0]),
  changeUserRole: (...args: unknown[]) => changeUserRoleMock(...args),
  changeUserStatus: (...args: unknown[]) => changeUserStatusMock(...args),
  listAuditLogs: vi.fn(async (): Promise<AuditLogListResponse> => sampleAuditLogs),
}));

function renderWithProviders(element: React.ReactElement): void {
  const testQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={testQueryClient}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminDashboardPage', () => {
  it('shows real stat cards, the trends chart, and recent activity', async () => {
    renderWithProviders(<AdminDashboardPage />);

    await waitFor(() => expect(screen.getByText('Admin dashboard')).toBeInTheDocument());
    expect(screen.getByText('Total users')).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('10 students · 3 instructors · 1 admin')).toBeInTheDocument();
    expect(screen.getByText('Courses')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(screen.getByText('6 published · 2 draft · 0 awaiting review')).toBeInTheDocument();
    expect(screen.getByText('Enrollments')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('Certificates issued')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Quiz attempts')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('50% passed · 75% avg score')).toBeInTheDocument();
    expect(screen.getByText('Last 30 days')).toBeInTheDocument();
    expect(screen.getByText('Recent admin activity')).toBeInTheDocument();
    expect(screen.getByText('course.approved')).toBeInTheDocument();
    expect(screen.getByText('user.role_changed')).toBeInTheDocument();
  });
});

describe('InstructorAnalyticsPage', () => {
  it('shows totals and a per-course table with real numbers', async () => {
    renderWithProviders(<InstructorAnalyticsPage />);

    await waitFor(() => expect(screen.getByText('React for Beginners')).toBeInTheDocument());
    expect(screen.getByText('Students taught')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('React for Beginners')).toBeInTheDocument();
    expect(screen.getAllByText('67%')).toHaveLength(2);
    expect(screen.getByText('Advanced React Patterns')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Details' })).toHaveLength(2);
  });
});

describe('AdminUsersPage', () => {
  it('lists users with role selects and suspend/reactivate actions', async () => {
    renderWithProviders(<AdminUsersPage />);

    await waitFor(() => expect(screen.getByText('Danish Farooq')).toBeInTheDocument());
    expect(screen.getByText('danish@dflearn.dev')).toBeInTheDocument();
    expect(screen.getByText('Ayesha Khan')).toBeInTheDocument();
    expect(screen.getByLabelText('Role for Danish Farooq')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reactivate' })).toBeInTheDocument();
  });

  it('asks for confirmation before suspending, then calls the service', async () => {
    renderWithProviders(<AdminUsersPage />);

    await waitFor(() => expect(screen.getByText('Danish Farooq')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));

    await waitFor(() =>
      expect(screen.getByRole('alertdialog')).toBeInTheDocument(),
    );
    expect(screen.getByText(/will not be able to log in until reactivated/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Suspend user' }));

    await waitFor(() =>
      expect(changeUserStatusMock).toHaveBeenCalledWith('user-1', 'suspended'),
    );
  });

  it('asks for confirmation before changing a role, then calls the service', async () => {
    renderWithProviders(<AdminUsersPage />);

    await waitFor(() => expect(screen.getByText('Danish Farooq')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Role for Danish Farooq'), {
      target: { value: 'instructor' },
    });

    await waitFor(() =>
      expect(screen.getByRole('alertdialog')).toBeInTheDocument(),
    );
    expect(screen.getByText(/will change from student to instructor/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change role' }));

    await waitFor(() =>
      expect(changeUserRoleMock).toHaveBeenCalledWith('user-1', 'instructor'),
    );
  });
});
