import { randomBytes } from 'node:crypto';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';
import { notFoundError } from '../../utils/appError';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import { findCourseById } from '../courses/course.repository';
import { findUserById } from '../users/user.repository';
import type { EnrollmentDocument } from '../enrollments/enrollment.model';
import { generateCertificatePdf } from '../../services/certificates/certificatePdf';
import {
  readCertificatePdf,
  saveCertificatePdf,
} from '../../services/certificates/certificateStorage';
import {
  toCertificateVerificationView,
  toCertificateView,
  type CertificateVerificationView,
  type CertificateView,
} from './certificate.model';
import {
  countCertificatesForStudent,
  createCertificate as createCertificateRecord,
  findCertificateByCertificateId,
  findCertificateByEnrollment,
  listCertificatesForStudent,
} from './certificate.repository';
import type { CertificateListQuery } from './certificate.validators';

/** A viewer: the authenticated user, or undefined for anonymous requests. */
export type CertificateViewer = Pick<AuthenticatedUser, 'id' | 'role'> | undefined;

export interface CertificateListView {
  certificates: CertificateView[];
  pagination: PaginationMeta;
}

export interface CertificateDownload {
  buffer: Buffer;
  fileName: string;
  certificate: CertificateView;
}

/**
 * Certificate ids use an alphabet without lookalikes (no 0/O, no 1/I),
 * so a holder can read the id off the PDF and type it in by hand.
 */
const CERTIFICATE_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CERTIFICATE_ID_LENGTH = 8;

/** Builds one candidate public id, e.g. DFL-7KQ2X9M4. */
function generateCertificateId(): string {
  const randomValues = randomBytes(CERTIFICATE_ID_LENGTH);
  const characters: string[] = [];
  for (const randomValue of randomValues) {
    const alphabetIndex = randomValue % CERTIFICATE_ID_ALPHABET.length;
    const character = CERTIFICATE_ID_ALPHABET.charAt(alphabetIndex);
    characters.push(character);
  }
  return `DFL-${characters.join('')}`;
}

/** The public URL a holder shares to prove the certificate is real. */
export function buildVerificationUrl(certificateId: string): string {
  return `${env.FRONTEND_URL}/certificates/verify/${certificateId}`;
}

/** True when the error is a MongoDB duplicate-key violation (code 11000). */
function isDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as { code?: unknown };
  return candidate.code === 11000;
}

/** Loads the student + course names a certificate view needs. */
async function loadCertificateNames(
  studentId: string,
  courseId: string,
): Promise<{ studentName: string; courseTitle: string } | null> {
  const [student, course] = await Promise.all([
    findUserById(studentId),
    findCourseById(courseId),
  ]);
  if (student === null || course === null) {
    return null;
  }
  return { studentName: student.name, courseTitle: course.title };
}

async function buildCertificateView(
  certificateId: string,
): Promise<CertificateView | null> {
  const certificate = await findCertificateByCertificateId(certificateId);
  if (certificate === null) {
    return null;
  }
  const names = await loadCertificateNames(
    certificate.student.toString(),
    certificate.course.toString(),
  );
  if (names === null) {
    return null;
  }
  return toCertificateView(
    certificate,
    names.studentName,
    names.courseTitle,
    buildVerificationUrl(certificate.certificateId),
  );
}

/**
 * Issues the certificate for a completed enrollment. Idempotent: an
 * enrollment that already has one gets the existing certificate back.
 * Returns null when the student or course no longer exists (nothing is
 * stored then). PDF generation happens before the record is created,
 * so a stored certificate always has its PDF on disk.
 */
export async function issueCertificateForEnrollment(
  enrollment: EnrollmentDocument,
  storagePathOverride?: string,
): Promise<CertificateView | null> {
  const existing = await findCertificateByEnrollment(enrollment.id as string);
  if (existing !== null) {
    const existingView = await buildCertificateView(existing.certificateId);
    if (existingView !== null) {
      return existingView;
    }
    return null;
  }
  const names = await loadCertificateNames(
    enrollment.student.toString(),
    enrollment.course.toString(),
  );
  if (names === null) {
    logger.warn(
      { enrollmentId: enrollment.id },
      'Certificate not issued — the student or course no longer exists',
    );
    return null;
  }
  const issuedAt = new Date();
  const verificationCode = randomBytes(8).toString('hex');
  let certificateId = generateCertificateId();
  let pdfPath = '';
  const maxAttempts = 5;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const verificationUrl = buildVerificationUrl(certificateId);
      const pdfBuffer = await generateCertificatePdf({
        studentName: names.studentName,
        courseTitle: names.courseTitle,
        issuedAt,
        certificateId,
        verificationUrl,
      });
      pdfPath = await saveCertificatePdf(certificateId, pdfBuffer, storagePathOverride);
      await createCertificateRecord({
        certificateId,
        verificationCode,
        student: enrollment.student,
        course: enrollment.course,
        enrollment: enrollment._id,
        issuedAt,
        pdfPath,
      });
      const view = await buildCertificateView(certificateId);
      if (view === null) {
        throw new Error('Issued certificate could not be reloaded');
      }
      return view;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        // A race (or an id collision) — the other issuance won.
        const raced = await findCertificateByEnrollment(enrollment.id as string);
        if (raced !== null) {
          return buildCertificateView(raced.certificateId);
        }
        certificateId = generateCertificateId();
        continue;
      }
      throw error;
    }
  }
  logger.warn(
    { enrollmentId: enrollment.id },
    'Certificate not issued — could not generate a unique certificate id',
  );
  return null;
}

/** GET /api/v1/certificates/my — the caller's own certificates, newest first. */
export async function listMyCertificates(
  studentId: string,
  query: CertificateListQuery,
): Promise<CertificateListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [certificates, totalItems] = await Promise.all([
    listCertificatesForStudent(studentId, pagination.skip, pagination.limit),
    countCertificatesForStudent(studentId),
  ]);
  const views: CertificateView[] = [];
  for (const certificate of certificates) {
    const names = await loadCertificateNames(
      certificate.student.toString(),
      certificate.course.toString(),
    );
    if (names === null) {
      continue;
    }
    views.push(
      toCertificateView(
        certificate,
        names.studentName,
        names.courseTitle,
        buildVerificationUrl(certificate.certificateId),
      ),
    );
  }
  return {
    certificates: views,
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/** True when the viewer owns the certificate or is an admin. */
function isCertificateOwnerOrAdmin(
  studentId: string,
  viewer: CertificateViewer,
): boolean {
  if (viewer === undefined) {
    return false;
  }
  return viewer.role === 'admin' || viewer.id === studentId;
}

/** Loads a certificate by its public id, or 404s. */
async function loadCertificateOrThrow(certificateId: string) {
  const certificate = await findCertificateByCertificateId(certificateId);
  if (certificate === null) {
    throw notFoundError('Certificate');
  }
  return certificate;
}

/**
 * GET /api/v1/certificates/:certificateId — the owner's (or an admin's)
 * view. Anyone else gets a 404 so certificate ids cannot be probed.
 */
export async function getCertificate(
  certificateId: string,
  viewer: CertificateViewer,
): Promise<CertificateView> {
  const certificate = await loadCertificateOrThrow(certificateId);
  if (!isCertificateOwnerOrAdmin(certificate.student.toString(), viewer)) {
    throw notFoundError('Certificate');
  }
  const names = await loadCertificateNames(
    certificate.student.toString(),
    certificate.course.toString(),
  );
  if (names === null) {
    throw notFoundError('Certificate');
  }
  return toCertificateView(
    certificate,
    names.studentName,
    names.courseTitle,
    buildVerificationUrl(certificate.certificateId),
  );
}

/**
 * GET /api/v1/certificates/:certificateId/download — the PDF bytes for
 * the owner or an admin. Anyone else gets a 404.
 */
export async function downloadCertificate(
  certificateId: string,
  viewer: CertificateViewer,
  storagePathOverride?: string,
): Promise<CertificateDownload> {
  const certificate = await getCertificate(certificateId, viewer);
  const stored = await loadCertificateOrThrow(certificateId);
  const buffer = await readCertificatePdf(stored.pdfPath, storagePathOverride);
  return {
    buffer,
    fileName: `${certificateId}.pdf`,
    certificate,
  };
}

/**
 * GET /api/v1/certificates/verify/:certificateId — PUBLIC, no auth.
 * Returns the certificate's validity plus the holder's name, the course
 * title and the issue date — the same facts printed on the PDF itself,
 * nothing private. An unknown id is a 404.
 */
export async function verifyCertificate(
  certificateId: string,
): Promise<CertificateVerificationView> {
  const certificate = await findCertificateByCertificateId(certificateId);
  if (certificate === null) {
    throw notFoundError('Certificate');
  }
  const names = await loadCertificateNames(
    certificate.student.toString(),
    certificate.course.toString(),
  );
  if (names === null) {
    throw notFoundError('Certificate');
  }
  return toCertificateVerificationView(
    certificate,
    names.studentName,
    names.courseTitle,
    buildVerificationUrl(certificate.certificateId),
  );
}
