import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { promises as fsPromises } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { env } from '../../config/env';

/**
 * Certificate storage abstraction (brief §7): local disk by default, or
 * S3-compatible object storage when STORAGE_PROVIDER=s3 and the bucket
 * plus credentials are all set. PDFs live under
 * CERTIFICATE_STORAGE_PATH when set, otherwise under the backend's
 * `data/certificates` directory. The storage functions are the only
 * place that touches the filesystem or S3, so swapping the provider
 * later means changing this file, not the certificate service.
 */

/** S3 object-key prefix for certificate PDFs. */
const CERTIFICATE_S3_PREFIX = 'certificates';

/** S3 credentials and bucket read from the environment, when complete. */
interface S3StorageConfig {
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
}

/** A configured S3 client together with its bucket. */
interface S3Storage {
  client: S3Client;
  bucket: string;
}

/**
 * Reads the S3 configuration from the environment. Returns null unless
 * STORAGE_PROVIDER is 's3' and the bucket plus both credentials are
 * set — a partial S3 configuration never half-enables the provider.
 */
function readS3Config(): S3StorageConfig | null {
  const bucket = env.STORAGE_BUCKET;
  const accessKeyId = env.STORAGE_ACCESS_KEY;
  const secretAccessKey = env.STORAGE_SECRET_KEY;
  if (
    env.STORAGE_PROVIDER !== 's3' ||
    bucket === undefined ||
    bucket === '' ||
    accessKeyId === undefined ||
    accessKeyId === '' ||
    secretAccessKey === undefined ||
    secretAccessKey === ''
  ) {
    return null;
  }
  const storageEndpoint = env.STORAGE_ENDPOINT;
  if (storageEndpoint !== undefined && storageEndpoint !== '') {
    return { bucket, accessKeyId, secretAccessKey, endpoint: storageEndpoint };
  }
  return { bucket, accessKeyId, secretAccessKey };
}

/** True when S3 storage is fully configured and will be used. */
export function isS3StorageConfigured(): boolean {
  return readS3Config() !== null;
}

/**
 * Builds an S3 client from the validated config. A custom endpoint
 * (e.g. Cloudflare R2 or MinIO) uses path-style addressing with the
 * endpoint's own region handling; plain AWS S3 uses us-east-1.
 */
function buildS3Client(config: S3StorageConfig): S3Client {
  const credentials = {
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
  };
  if (config.endpoint !== undefined) {
    return new S3Client({
      region: 'auto',
      endpoint: config.endpoint,
      forcePathStyle: true,
      credentials,
    });
  }
  return new S3Client({ region: 'us-east-1', credentials });
}

/**
 * Resolves the active S3 storage, or null to use local disk. An
 * explicit storage-path override always forces local disk, so tests
 * and one-off tooling can pin a directory regardless of S3 config.
 */
function resolveS3Storage(storagePathOverride?: string): S3Storage | null {
  if (storagePathOverride !== undefined && storagePathOverride !== '') {
    return null;
  }
  const config = readS3Config();
  if (config === null) {
    return null;
  }
  return { client: buildS3Client(config), bucket: config.bucket };
}

/** Resolves the storage directory, honoring the env override. */
export function resolveCertificateStorageDir(
  storagePathOverride?: string,
): string {
  if (storagePathOverride !== undefined && storagePathOverride !== '') {
    return storagePathOverride;
  }
  if (env.CERTIFICATE_STORAGE_PATH !== undefined && env.CERTIFICATE_STORAGE_PATH !== '') {
    return env.CERTIFICATE_STORAGE_PATH;
  }
  return join(__dirname, '..', '..', '..', 'data', 'certificates');
}

/** The file name of one certificate's PDF inside the storage directory. */
export function certificatePdfFileName(certificateId: string): string {
  return `${certificateId}.pdf`;
}

/** The S3 object key for one certificate's PDF, e.g. certificates/DFL-XXXX.pdf. */
export function certificateS3Key(certificateId: string): string {
  return `${CERTIFICATE_S3_PREFIX}/${certificatePdfFileName(certificateId)}`;
}

/**
 * The S3 object key for a stored pdfPath. Paths saved by the S3 branch
 * already carry the prefix; legacy local file names get it added.
 */
function resolveS3ObjectKey(pdfPath: string): string {
  if (pdfPath.startsWith(`${CERTIFICATE_S3_PREFIX}/`)) {
    return pdfPath;
  }
  return `${CERTIFICATE_S3_PREFIX}/${pdfPath}`;
}

/** Reads a GetObject response body into a Buffer. Throws when empty. */
async function readS3ObjectBody(body: unknown): Promise<Buffer> {
  if (body === undefined || body === null) {
    throw new Error('Certificate PDF is missing from storage');
  }
  const candidate = body as {
    transformToByteArray?: () => Promise<Uint8Array>;
  };
  if (typeof candidate.transformToByteArray !== 'function') {
    throw new Error('Certificate PDF could not be read from storage');
  }
  const bytes = await candidate.transformToByteArray();
  return Buffer.from(bytes);
}

/**
 * Writes a generated PDF into storage and returns its storage key: the
 * S3 object key when S3 is configured, otherwise the relative file name.
 */
export async function saveCertificatePdf(
  certificateId: string,
  pdfBuffer: Buffer,
  storagePathOverride?: string,
): Promise<string> {
  const s3Storage = resolveS3Storage(storagePathOverride);
  if (s3Storage !== null) {
    const objectKey = certificateS3Key(certificateId);
    await s3Storage.client.send(
      new PutObjectCommand({
        Bucket: s3Storage.bucket,
        Key: objectKey,
        Body: pdfBuffer,
        ContentType: 'application/pdf',
      }),
    );
    return objectKey;
  }
  const storageDir = resolveCertificateStorageDir(storagePathOverride);
  await fsPromises.mkdir(storageDir, { recursive: true });
  const fileName = certificatePdfFileName(certificateId);
  await fsPromises.writeFile(join(storageDir, fileName), pdfBuffer);
  return fileName;
}

/**
 * Reads a stored PDF back as bytes. Throws when the file (or object)
 * is missing. The local branch never reads outside the storage
 * directory (see the escape check below).
 */
export async function readCertificatePdf(
  pdfPath: string,
  storagePathOverride?: string,
): Promise<Buffer> {
  const s3Storage = resolveS3Storage(storagePathOverride);
  if (s3Storage !== null) {
    const response = await s3Storage.client.send(
      new GetObjectCommand({
        Bucket: s3Storage.bucket,
        Key: resolveS3ObjectKey(pdfPath),
      }),
    );
    return readS3ObjectBody(response.Body);
  }
  const storageDir = resolveCertificateStorageDir(storagePathOverride);
  const resolvedStorageDir = resolve(storageDir);
  const resolvedFilePath = resolve(storageDir, pdfPath);
  // Defense in depth: the stored path must stay inside the storage
  // directory. A path that escapes it (e.g. a tampered record) is never
  // read, even if the route-level id validation was bypassed.
  if (
    resolvedFilePath !== resolvedStorageDir &&
    !resolvedFilePath.startsWith(`${resolvedStorageDir}${sep}`)
  ) {
    throw new Error('Certificate path escapes the storage directory');
  }
  return fsPromises.readFile(resolvedFilePath);
}
