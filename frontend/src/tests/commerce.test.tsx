import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AdminBundlesPage } from '@/pages/AdminBundlesPage';
import { AdminCouponsPage } from '@/pages/AdminCouponsPage';
import { AdminReportsPage } from '@/pages/AdminReportsPage';
import { MyBundlesPage } from '@/pages/MyBundlesPage';
import * as bundleService from '@/services/bundle.service';
import * as couponService from '@/services/coupon.service';
import * as reportService from '@/services/report.service';
import {
  applyCoupon,
  createCoupon,
  validateCoupon,
} from '@/services/coupon.service';
import { createBundle, listAdminBundles, listMyBundles } from '@/services/bundle.service';
import type { Bundle, Coupon } from '@/types/api';

/**
 * Frontend commerce tests: bundle + coupon + report services are
 * verified against a mocked api-client (URLs), and the admin/student
 * pages are verified as components with mocked services — no network
 * is involved.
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

vi.mock('@/services/course.service', () => ({
  listAdminCourses: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const sampleBundle: Bundle = {
  id: 'bundle-1',
  name: 'Full-Stack Starter Pack',
  description: 'Two courses that take you from zero to a working app.',
  courses: [
    { id: 'course-1', title: 'React for Beginners', slug: 'react', price: 0, status: 'published' },
    { id: 'course-2', title: 'Node.js API Development', slug: 'node', price: 0, status: 'published' },
  ],
  price: 49,
  enrollmentCount: 2,
  createdAt: '2026-11-26T12:00:00.000Z',
  updatedAt: '2026-11-26T12:00:00.000Z',
};

const sampleCoupon: Coupon = {
  id: 'coupon-1',
  code: 'SAVE20',
  type: 'percentage',
  value: 20,
  expiresAt: '2026-12-26T00:00:00.000Z',
  usageLimit: 5,
  usedCount: 1,
  remainingUses: 4,
  active: true,
  createdAt: '2026-11-26T12:00:00.000Z',
  updatedAt: '2026-11-26T12:00:00.000Z',
};

const emptyPagination = {
  page: 1,
  limit: 12,
  totalItems: 0,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};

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

describe('bundle.service and coupon.service', () => {
  it('calls the right endpoints for bundles and coupons', async () => {
    const { apiRequest } = await import('@/lib/api-client');
    const mockedRequest = vi.mocked(apiRequest);
    mockedRequest
      .mockResolvedValueOnce({ bundles: [sampleBundle], pagination: emptyPagination })
      .mockResolvedValueOnce({ bundle: sampleBundle })
      .mockResolvedValueOnce({
        code: 'SAVE20',
        type: 'percentage',
        value: 20,
        originalPrice: 100,
        discountAmount: 20,
        discountedPrice: 80,
      })
      .mockResolvedValueOnce({
        code: 'SAVE20',
        type: 'percentage',
        value: 20,
        originalPrice: 100,
        discountAmount: 20,
        discountedPrice: 80,
      })
      .mockResolvedValueOnce({ coupon: sampleCoupon });

    const listed = await listAdminBundles();
    expect(listed.bundles).toEqual([sampleBundle]);
    expect(mockedRequest.mock.calls[0]).toEqual(['/admin/bundles']);

    const created = await createBundle({
      name: 'Full-Stack Starter Pack',
      description: 'Two courses that take you from zero to a working app.',
      courses: ['course-1', 'course-2'],
      price: 49,
    });
    expect(created.bundle).toEqual(sampleBundle);
    expect(mockedRequest.mock.calls[1]?.[0]).toBe('/admin/bundles');
    expect(mockedRequest.mock.calls[1]?.[1]).toMatchObject({ method: 'POST' });

    const validated = await validateCoupon('SAVE20', 100);
    expect(validated.discountedPrice).toBe(80);
    expect(mockedRequest.mock.calls[2]).toEqual([
      '/coupons/validate',
      { method: 'POST', body: JSON.stringify({ code: 'SAVE20', price: 100 }) },
    ]);

    const applied = await applyCoupon('SAVE20', 100);
    expect(applied.discountedPrice).toBe(80);
    expect(mockedRequest.mock.calls[3]?.[0]).toBe('/coupons/apply');

    const couponCreated = await createCoupon({
      code: 'SAVE20',
      type: 'percentage',
      value: 20,
      expiresAt: '2026-12-26T00:00:00.000Z',
      usageLimit: 5,
      active: true,
    });
    expect(couponCreated.coupon).toEqual(sampleCoupon);
    expect(mockedRequest.mock.calls[4]?.[0]).toBe('/admin/coupons');
  });

  it('lists my bundles for the student', async () => {
    const { apiRequest } = await import('@/lib/api-client');
    const mockedRequest = vi.mocked(apiRequest);
    mockedRequest.mockResolvedValueOnce({ bundles: [sampleBundle], pagination: emptyPagination });
    const listed = await listMyBundles();
    expect(listed.bundles).toEqual([sampleBundle]);
    expect(mockedRequest).toHaveBeenCalledWith('/bundles/my');
  });
});

describe('AdminBundlesPage', () => {
  it('lists bundles with their courses and enrollment counts', async () => {
    vi.spyOn(bundleService, 'listAdminBundles').mockResolvedValueOnce({
      bundles: [sampleBundle],
      pagination: { ...emptyPagination, totalItems: 1 },
    });
    const courseService = await import('@/services/course.service');
    vi.mocked(courseService.listAdminCourses).mockResolvedValueOnce({
      courses: [],
      pagination: emptyPagination,
    });
    renderWithProviders(<AdminBundlesPage />);

    expect(await screen.findByText('Full-Stack Starter Pack')).toBeInTheDocument();
    expect(screen.getByText(/React for Beginners · Node\.js API Development/)).toBeInTheDocument();
    expect(screen.getByText(/\$49 · 2 enrolled/)).toBeInTheDocument();
  });

  it('shows the empty state when no bundle exists yet', async () => {
    vi.spyOn(bundleService, 'listAdminBundles').mockResolvedValueOnce({
      bundles: [],
      pagination: emptyPagination,
    });
    const courseService = await import('@/services/course.service');
    vi.mocked(courseService.listAdminCourses).mockResolvedValueOnce({
      courses: [],
      pagination: emptyPagination,
    });
    renderWithProviders(<AdminBundlesPage />);

    expect(await screen.findByText('No bundles yet')).toBeInTheDocument();
  });
});

describe('AdminCouponsPage', () => {
  it('lists coupons with discount, expiry and usage', async () => {
    vi.spyOn(couponService, 'listAdminCoupons').mockResolvedValueOnce({
      coupons: [sampleCoupon],
      pagination: { ...emptyPagination, totalItems: 1 },
    });
    renderWithProviders(<AdminCouponsPage />);

    expect(await screen.findByText(/SAVE20/)).toBeInTheDocument();
    expect(screen.getByText(/20% off/)).toBeInTheDocument();
    expect(screen.getByText(/Used 1 of 5 uses/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Deactivate/ })).toBeInTheDocument();
  });

  it('shows the empty state when no coupon exists yet', async () => {
    vi.spyOn(couponService, 'listAdminCoupons').mockResolvedValueOnce({
      coupons: [],
      pagination: emptyPagination,
    });
    renderWithProviders(<AdminCouponsPage />);

    expect(await screen.findByText('No coupons yet')).toBeInTheDocument();
  });
});

describe('MyBundlesPage', () => {
  it('lists the student’s bundles with their courses', async () => {
    vi.spyOn(bundleService, 'listMyBundles').mockResolvedValueOnce({
      bundles: [sampleBundle],
      pagination: { ...emptyPagination, totalItems: 1 },
    });
    renderWithProviders(<MyBundlesPage />);

    expect(await screen.findByText('Full-Stack Starter Pack')).toBeInTheDocument();
    expect(screen.getByText('React for Beginners')).toBeInTheDocument();
    expect(screen.getByText('Node.js API Development')).toBeInTheDocument();
  });

  it('shows the empty state when the student has no bundles', async () => {
    vi.spyOn(bundleService, 'listMyBundles').mockResolvedValueOnce({
      bundles: [],
      pagination: emptyPagination,
    });
    renderWithProviders(<MyBundlesPage />);

    expect(await screen.findByText('No bundles yet')).toBeInTheDocument();
  });
});

describe('AdminReportsPage', () => {
  it('downloads the users CSV when its button is clicked', async () => {
    const blob = new Blob(['id,name\n1,Test'], { type: 'text/csv' });
    const downloadSpy = vi
      .spyOn(reportService, 'downloadReport')
      .mockResolvedValueOnce(blob);
    const triggerSpy = vi
      .spyOn(reportService, 'triggerCsvDownload')
      .mockImplementation(() => undefined);
    renderWithProviders(<AdminReportsPage />);

    const buttons = screen.getAllByRole('button', { name: /Download CSV/ });
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[0] as HTMLElement);
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith('users');
    });
    const today = new Date().toISOString().slice(0, 10);
    expect(triggerSpy).toHaveBeenCalledWith(blob, `df-learn-users-${today}.csv`);
  });

  it('names the dated file for the current day', () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(reportService.buildReportFileName('courses')).toBe(
      `df-learn-courses-${today}.csv`,
    );
  });
});
