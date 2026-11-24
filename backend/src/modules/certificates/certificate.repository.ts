import mongoose from 'mongoose';
import {
  CertificateModel,
  type CertificateAttributes,
  type CertificateDocument,
} from './certificate.model';

export async function createCertificate(
  attributes: CertificateAttributes,
): Promise<CertificateDocument> {
  const certificate = new CertificateModel(attributes);
  await certificate.save();
  return certificate;
}

export async function findCertificateByCertificateId(
  certificateId: string,
): Promise<CertificateDocument | null> {
  return CertificateModel.findOne({ certificateId }).exec();
}

export async function findCertificateByEnrollment(
  enrollmentId: string,
): Promise<CertificateDocument | null> {
  return CertificateModel.findOne({
    enrollment: new mongoose.Types.ObjectId(enrollmentId),
  }).exec();
}

export async function findCertificateById(
  certificateRecordId: string,
): Promise<CertificateDocument | null> {
  return CertificateModel.findById(certificateRecordId).exec();
}

/** One student's certificates, newest first. */
export async function listCertificatesForStudent(
  studentId: string,
  skip: number,
  limit: number,
): Promise<CertificateDocument[]> {
  return CertificateModel.find({ student: new mongoose.Types.ObjectId(studentId) })
    .sort({ issuedAt: -1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countCertificatesForStudent(studentId: string): Promise<number> {
  return CertificateModel.countDocuments({
    student: new mongoose.Types.ObjectId(studentId),
  }).exec();
}
