import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * A certificate is issued automatically when an enrollment becomes
 * completed (every lesson done) — never for a merely enrolled student.
 * One certificate per enrollment, enforced by the unique index: a
 * re-issue attempt returns the existing certificate. Once issued, a
 * certificate is never revoked by un-completing a lesson (the completion
 * itself was real); revocation is a later-sprint concern.
 */
export interface CertificateAttributes {
  /** Human-readable public id, e.g. DFL-7KQ2X9M4. Unguessable by design. */
  certificateId: string;
  /** Random verification code, checked by the public verify endpoint. */
  verificationCode: string;
  student: mongoose.Types.ObjectId;
  course: mongoose.Types.ObjectId;
  enrollment: mongoose.Types.ObjectId;
  issuedAt: Date;
  /** Path of the generated PDF inside the certificate storage directory. */
  pdfPath: string;
}

export interface CertificateDocument extends CertificateAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type CertificateModel = mongoose.Model<CertificateDocument>;

/** The public shape of a certificate, with the student + course names. */
export interface CertificateView {
  id: string;
  certificateId: string;
  student: { id: string; name: string };
  course: { id: string; title: string };
  enrollmentId: string;
  issuedAt: string;
  /** Public URL a holder can share to prove the certificate is real. */
  verificationUrl: string;
  createdAt: string;
  updatedAt: string;
}

/** What the public verification endpoint returns (no private data). */
export interface CertificateVerificationView {
  certificateId: string;
  valid: true;
  studentName: string;
  courseTitle: string;
  issuedAt: string;
  verificationUrl: string;
}

const certificateSchema = new Schema<CertificateDocument, CertificateModel>(
  {
    certificateId: { type: String, required: true, unique: true, trim: true },
    verificationCode: { type: String, required: true, trim: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    enrollment: { type: Schema.Types.ObjectId, ref: 'Enrollment', required: true },
    issuedAt: { type: Date, required: true, default: () => new Date() },
    pdfPath: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

/** One certificate per enrollment — the idempotency guard. */
certificateSchema.index({ enrollment: 1 }, { unique: true });
/** A student's own certificate list, newest first. */
certificateSchema.index({ student: 1, issuedAt: -1 });

export type CertificateHydratedDocument = HydratedDocument<CertificateDocument>;

export const CertificateModel: CertificateModel =
  (mongoose.models.Certificate as CertificateModel | undefined) ??
  mongoose.model<CertificateDocument, CertificateModel>('Certificate', certificateSchema);

/** Converts a certificate document into its public shape. */
export function toCertificateView(
  certificate: CertificateDocument,
  studentName: string,
  courseTitle: string,
  verificationUrl: string,
): CertificateView {
  return {
    id: certificate.id as string,
    certificateId: certificate.certificateId,
    student: { id: certificate.student.toString(), name: studentName },
    course: { id: certificate.course.toString(), title: courseTitle },
    enrollmentId: certificate.enrollment.toString(),
    issuedAt: certificate.issuedAt.toISOString(),
    verificationUrl,
    createdAt: certificate.createdAt.toISOString(),
    updatedAt: certificate.updatedAt.toISOString(),
  };
}

/** Converts a certificate into the public verification shape. */
export function toCertificateVerificationView(
  certificate: CertificateDocument,
  studentName: string,
  courseTitle: string,
  verificationUrl: string,
): CertificateVerificationView {
  return {
    certificateId: certificate.certificateId,
    valid: true,
    studentName,
    courseTitle,
    issuedAt: certificate.issuedAt.toISOString(),
    verificationUrl,
  };
}
