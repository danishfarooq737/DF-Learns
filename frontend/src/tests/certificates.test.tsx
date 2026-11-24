import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CertificatesPage } from '@/pages/CertificatesPage';
import { CertificateVerifyPage } from '@/pages/CertificateVerifyPage';
import * as certificateService from '@/services/certificate.service';
import {
  downloadCertificatePdf,
  listMyCertificates,
  verifyCertificate,
} from '@/services/certificate.service';
import type { AuthUser, Certificate, CertificateVerification } from '@/types/api';

/**
 * Frontend certificate tests: the service layer is verified against a
 * mocked api-client (URLs), and the certificates + verification pages
 * are verified as components with mocked services — no network is
 * involved.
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

/** Mocked session user for the page's role-aware empty state. The role is
 *  reset to student before every test and switched per test as needed. */
const mockAuthUser: AuthUser = {
  id: 'student-1',
  name: 'Danish Farooq',
  email: 'danish@dflearn.dev',
  role: 'student',
  emailVerified: true,
  status: 'active',
  createdAt: '2026-11-23T12:00:00.000Z',
  updatedAt: '2026-11-23T12:00:00.000Z',
};

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

/** Fresh mock call history for every test (the apiRequest mock is shared file-wide). */
beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  mockAuthUser.role = 'student';
});

const sampleCertificate: Certificate = {
  id: 'certificate-1',
  certificateId: 'DFL-7KQ2X9M4',
  student: { id: 'student-1', name: 'Danish Farooq' },
  course: { id: 'course-1', title: 'React for Beginners' },
  enrollmentId: 'enrollment-1',
  issuedAt: '2026-11-23T12:00:00.000Z',
  verificationUrl: 'http://localhost:5173/certificates/verify/DFL-7KQ2X9M4',
  createdAt: '2026-11-23T12:00:00.000Z',
  updatedAt: '2026-11-23T12:00:00.000Z',
};

const sampleVerification: CertificateVerification = {
  certificateId: 'DFL-7KQ2X9M4',
  valid: true,
  studentName: 'Danish Farooq',
  courseTitle: 'React for Beginners',
  issuedAt: '2026-11-23T12:00:00.000Z',
  verificationUrl: 'http://localhost:5173/certificates/verify/DFL-7KQ2X9M4',
};

describe('certificate.service', () => {
  it('lists my certificates and verifies a certificate by id', async () => {
    const { apiRequest } = await import('@/lib/api-client');
    const mockedRequest = vi.mocked(apiRequest);
    mockedRequest
      .mockResolvedValueOnce({ certificates: [sampleCertificate], pagination: {} })
      .mockResolvedValueOnce({ verification: sampleVerification });

    const listed = await listMyCertificates();
    expect(listed.certificates).toEqual([sampleCertificate]);
    expect(mockedRequest.mock.calls[0]).toEqual(['/certificates/my']);

    const verified = await verifyCertificate('DFL-7KQ2X9M4');
    expect(verified.verification).toEqual(sampleVerification);
    expect(mockedRequest.mock.calls[1]).toEqual(['/certificates/verify/DFL-7KQ2X9M4']);
  });

  it('downloads the PDF through the download endpoint', async () => {
    const { apiDownload } = await import('@/lib/api-client');
    const mockedDownload = vi.mocked(apiDownload);
    const blob = new Blob(['%PDF-'], { type: 'application/pdf' });
    mockedDownload.mockResolvedValueOnce(blob);

    const result = await downloadCertificatePdf('DFL-7KQ2X9M4');
    expect(result.blob).toBe(blob);
    expect(result.fileName).toBe('DFL-7KQ2X9M4.pdf');
    expect(mockedDownload).toHaveBeenCalledWith('/certificates/DFL-7KQ2X9M4/download');
  });
});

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

function renderVerifyPage(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/certificates/verify/DFL-7KQ2X9M4']}>
        <Routes>
          <Route
            path="/certificates/verify/:certificateId"
            element={<CertificateVerifyPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CertificatesPage', () => {
  it('lists earned certificates with download and verification actions', async () => {
    vi.spyOn(certificateService, 'listMyCertificates').mockResolvedValueOnce({
      certificates: [sampleCertificate],
      pagination: {
        page: 1,
        limit: 12,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    renderWithProviders(<CertificatesPage />);

    expect(await screen.findByText('React for Beginners')).toBeInTheDocument();
    expect(screen.getByText(/DFL-7KQ2X9M4/)).toBeInTheDocument();
    expect(screen.getByText(/Danish Farooq/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download PDF/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy verification link/ })).toBeInTheDocument();
  });

  it('shows the empty state when no certificate is earned yet', async () => {
    vi.spyOn(certificateService, 'listMyCertificates').mockResolvedValueOnce({
      certificates: [],
      pagination: {
        page: 1,
        limit: 12,
        totalItems: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    renderWithProviders(<CertificatesPage />);

    expect(await screen.findByText('No certificates yet')).toBeInTheDocument();
    expect(
      screen.getByText(/Complete a course to earn your first certificate/),
    ).toBeInTheDocument();
  });

  it('points admins at course management instead of My Learning', async () => {
    mockAuthUser.role = 'admin';
    vi.spyOn(certificateService, 'listMyCertificates').mockResolvedValueOnce({
      certificates: [],
      pagination: {
        page: 1,
        limit: 12,
        totalItems: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    renderWithProviders(<CertificatesPage />);

    expect(await screen.findByText('No certificates yet')).toBeInTheDocument();
    expect(screen.getByText(/do not earn certificates/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Manage Courses/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Go to My Learning/ }),
    ).not.toBeInTheDocument();
  });

  it('points instructors at their own courses instead of My Learning', async () => {
    mockAuthUser.role = 'instructor';
    vi.spyOn(certificateService, 'listMyCertificates').mockResolvedValueOnce({
      certificates: [],
      pagination: {
        page: 1,
        limit: 12,
        totalItems: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    renderWithProviders(<CertificatesPage />);

    expect(await screen.findByText('No certificates yet')).toBeInTheDocument();
    expect(screen.getByText(/do not earn certificates/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Go to My Courses/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Go to My Learning/ }),
    ).not.toBeInTheDocument();
  });

  it('downloads the PDF when the download button is clicked', async () => {
    vi.spyOn(certificateService, 'listMyCertificates').mockResolvedValueOnce({
      certificates: [sampleCertificate],
      pagination: {
        page: 1,
        limit: 12,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    const blob = new Blob(['%PDF-'], { type: 'application/pdf' });
    const downloadSpy = vi
      .spyOn(certificateService, 'downloadCertificatePdf')
      .mockResolvedValueOnce({
        blob,
        fileName: 'DFL-7KQ2X9M4.pdf',
      });
    const createObjectUrl = vi.fn(() => 'blob:fake-url');
    const revokeObjectUrl = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrl,
      revokeObjectURL: revokeObjectUrl,
    });
    const clickSpy = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(clickSpy);
    renderWithProviders(<CertificatesPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Download PDF/ }));
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith('DFL-7KQ2X9M4');
    });
    expect(createObjectUrl).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalled();
  });
});

describe('CertificateVerifyPage', () => {
  it('renders the verified certificate for a real id', async () => {
    vi.spyOn(certificateService, 'verifyCertificate').mockResolvedValueOnce({
      verification: sampleVerification,
    });
    renderVerifyPage();

    expect(await screen.findByText('Certificate verified')).toBeInTheDocument();
    expect(screen.getByText('Danish Farooq')).toBeInTheDocument();
    expect(screen.getByText(/completed React for Beginners/)).toBeInTheDocument();
    expect(screen.getByText(/Certificate ID: DFL-7KQ2X9M4/)).toBeInTheDocument();
  });

  it('renders the invalid state for an unknown id', async () => {
    const { ApiError } = await import('@/lib/api-client');
    vi.spyOn(certificateService, 'verifyCertificate').mockRejectedValueOnce(
      new ApiError(404, 'NOT_FOUND', 'Certificate was not found'),
    );
    renderVerifyPage();

    expect(
      await screen.findByText('Certificate could not be verified'),
    ).toBeInTheDocument();
    expect(screen.getByText(/No certificate exists with this id/)).toBeInTheDocument();
  });
});
