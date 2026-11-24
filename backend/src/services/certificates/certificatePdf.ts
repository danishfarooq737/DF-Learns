import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

/**
 * Renders a real PDF certificate (A4 landscape) with pdfkit: the
 * student's name, the course title, the completion date, the
 * certificate id, and a QR code that encodes the public verification
 * URL. Nothing here is a placeholder — every value comes from the
 * issued certificate.
 */

export interface CertificatePdfInput {
  studentName: string;
  courseTitle: string;
  issuedAt: Date;
  certificateId: string;
  verificationUrl: string;
}

/** Decodes a `data:image/png;base64,...` URL into raw PNG bytes. */
function decodePngDataUrl(dataUrl: string): Buffer {
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1) {
    throw new Error('QR code image is not a valid data URL');
  }
  return Buffer.from(dataUrl.slice(commaIndex + 1), 'base64');
}

/** Formats a date as "23 November 2026" (no time — a certificate date). */
function formatCertificateDate(issuedAt: Date): string {
  return issuedAt.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Draws the certificate content into the document. */
function drawCertificate(document: PDFKit.PDFDocument, input: CertificatePdfInput): void {
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const margin = 36;

  document
    .rect(margin, margin, pageWidth - margin * 2, pageHeight - margin * 2)
    .lineWidth(2)
    .strokeColor('#1e1b4b')
    .stroke();
  document
    .rect(margin + 8, margin + 8, pageWidth - (margin + 8) * 2, pageHeight - (margin + 8) * 2)
    .lineWidth(0.75)
    .strokeColor('#4f46e5')
    .stroke();

  document
    .font('Helvetica-Bold')
    .fontSize(26)
    .fillColor('#1e1b4b')
    .text('DF LEARN', 0, 78, { align: 'center' });
  document
    .font('Helvetica')
    .fontSize(11)
    .fillColor('#6b7280')
    .text('AI-POWERED LEARNING MANAGEMENT SYSTEM', 0, 112, { align: 'center' });

  document
    .font('Helvetica-Bold')
    .fontSize(30)
    .fillColor('#4f46e5')
    .text('Certificate of Completion', 0, 168, { align: 'center' });

  document
    .font('Helvetica')
    .fontSize(13)
    .fillColor('#374151')
    .text('This certifies that', 0, 224, { align: 'center' });

  document
    .font('Helvetica-Bold')
    .fontSize(28)
    .fillColor('#111827')
    .text(input.studentName, 0, 252, { align: 'center' });

  document
    .font('Helvetica')
    .fontSize(13)
    .fillColor('#374151')
    .text('has successfully completed the course', 0, 298, { align: 'center' });

  document
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor('#111827')
    .text(input.courseTitle, 0, 326, { align: 'center' });

  document
    .font('Helvetica')
    .fontSize(12)
    .fillColor('#374151')
    .text(`Completed on ${formatCertificateDate(input.issuedAt)}`, 0, 372, {
      align: 'center',
    });

  document
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#6b7280')
    .text(`Certificate ID: ${input.certificateId}`, 0, 420, { align: 'center' });
  document
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#6b7280')
    .text(`Verify at: ${input.verificationUrl}`, 0, 438, { align: 'center' });
}

/** Generates the certificate PDF and returns its bytes. */
export async function generateCertificatePdf(
  input: CertificatePdfInput,
): Promise<Buffer> {
  const qrDataUrl = await QRCode.toDataURL(input.verificationUrl, {
    width: 160,
    margin: 1,
  });
  const qrPng = decodePngDataUrl(qrDataUrl);

  const document = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    document.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    document.on('error', (error: Error) => {
      reject(error);
    });
  });

  drawCertificate(document, input);

  // The QR code sits bottom-right inside the border, beside the id lines.
  // It is drawn before end() — nothing may be added after the document ends.
  document.image(qrPng, 841.89 - 36 - 110, 595.28 - 36 - 118, { width: 100 });

  document.end();
  return finished;
}
