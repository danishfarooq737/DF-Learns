import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '@/features/auth/auth-context';
import { AppLayout } from '@/layouts/AppLayout';
import { DashboardPage } from '@/pages/DashboardPage';
import type { HealthStatus } from '@/types/api';

vi.mock('@/services/health.service', () => ({
  fetchHealthStatus: vi.fn(async (): Promise<HealthStatus> => ({
    status: 'ok',
    service: 'df-learn-api',
    version: '0.1.0',
    environment: 'test',
    uptimeSeconds: 42,
    timestamp: '2026-11-23T11:00:00.000Z',
  })),
}));

// AuthProvider restores the session on mount via fetch; these layout tests
// run signed out, so fetch always answers 401 for the refresh attempt.
vi.stubGlobal(
  'fetch',
  vi.fn(async () =>
    new Response(
      JSON.stringify({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Invalid or expired refresh token' },
      }),
      { status: 401, headers: { 'Content-Type': 'application/json' } },
    ),
  ),
);

function renderDashboard(): void {
  const testQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={testQueryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/']}>
          <AppLayout />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('AppLayout', () => {
  it('renders the brand and all primary navigation links', () => {
    renderDashboard();

    expect(screen.getByText('DF Learn')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses');
    expect(screen.getByRole('link', { name: 'My Learning' })).toHaveAttribute('href', '/my-learning');
    expect(screen.getByRole('link', { name: 'Quizzes' })).toHaveAttribute('href', '/quizzes');
    expect(screen.getByRole('link', { name: 'Certificates' })).toHaveAttribute(
      'href',
      '/certificates',
    );
  });

  it('renders the theme toggle button', () => {
    renderDashboard();

    expect(screen.getByRole('button', { name: /switch to (light|dark) mode/i })).toBeInTheDocument();
  });
});

describe('DashboardPage', () => {
  it('shows the live platform status returned by the mocked health service', async () => {
    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={testQueryClient}>
        <AuthProvider>
          <DashboardPage />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Live')).toBeInTheDocument();
    });
    expect(screen.getByText('test')).toBeInTheDocument();
    expect(screen.getByText('42s')).toBeInTheDocument();
  });

  it('shows honest empty states instead of fake data', () => {
    const testQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={testQueryClient}>
        <AuthProvider>
          <DashboardPage />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText('No courses yet')).toBeInTheDocument();
    expect(screen.getByText('Nothing in progress')).toBeInTheDocument();
    expect(screen.getByText('No quiz attempts yet')).toBeInTheDocument();
  });
});
