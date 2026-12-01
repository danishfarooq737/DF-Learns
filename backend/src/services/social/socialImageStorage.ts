import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { randomBytes } from 'node:crypto';
import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';
import { env } from '../../config/env';

/**
 * Social-image storage. Reuses the same storage abstraction as
 * certificates (STORAGE_PROVIDER=s3 + bucket/credentials, otherwise
 * local disk under the backend's `data/social-images` directory) so
 * there is one storage story in the project, not two.
 *
 * Instagram needs a PUBLIC image URL, so a stored image only gets a
 * usable URL when one can be built: from the S3 endpoint/bucket, or
 * from SOCIAL_IMAGE_BASE_URL for locally stored files. When neither
 * is available the save still succeeds locally but no public URL is
 * returned — the caller must tell the admin to supply a public URL
 * instead (or configure storage). Nothing here pretends a private
 * local file is publicly reachable.
 */

const SOCIAL_IMAGE_S3_PREFIX = 'social-images';

export const SOCIAL_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type SocialImageMimeType = (typeof SOCIAL_IMAGE_MIME_TYPES)[number];

/** Decoded image bytes must fit inside the 1 MB JSON body limit. */
export const MAX_SOCIAL_IMAGE_BYTES = 700_000;

/** File extension for a supported image MIME type. */
function extensionForMimeType(mimeType: SocialImageMimeType): string {
  if (mimeType === 'image/png') {
    return 'png';
  }
  if (mimeType === 'image/webp') {
    return 'webp';
  }
  return 'jpg';
}

interface S3StorageConfig {
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
}

/** Reads the S3 configuration; null unless fully configured. */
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

/** Local directory for social images (S3 is used when configured). */
export function resolveSocialImageStorageDir(): string {
  return join(__dirname, '..', '..', '..', 'data', 'social-images');
}

/**
 * Builds the public URL for a stored image, or null when none can be built.
 *
 * SOCIAL_IMAGE_BASE_URL wins when set: some S3-compatible hosts (notably
 * Supabase) refuse anonymous reads on their S3 endpoint URL (403 XML),
 * so external fetchers such as TikTok reject the media, while the same
 * object serves fine from the host's public object URL. Point the base
 * URL at that public prefix, e.g.
 * https://<ref>.storage.supabase.co/storage/v1/object/public/<bucket>.
 */
export function buildPublicImageUrl(storageKey: string): string | null {
  const baseUrl = env.SOCIAL_IMAGE_BASE_URL;
  if (baseUrl !== undefined && baseUrl !== '') {
    return `${baseUrl.replace(/\/$/, '')}/${storageKey}`;
  }
  const config = readS3Config();
  if (config !== null) {
    if (config.endpoint !== undefined) {
      return `${config.endpoint.replace(/\/$/, '')}/${config.bucket}/${storageKey}`;
    }
    return `https://${config.bucket}.s3.amazonaws.com/${storageKey}`;
  }
  return null;
}

export interface StoredSocialImage {
  storageKey: string;
  /** Public URL, or null when no public URL can be built for this storage. */
  publicUrl: string | null;
}

/**
 * Stores uploaded image bytes and returns the storage key plus a public
 * URL when one can be built. The bucket must be publicly readable for
 * the S3 URL to work — that is a bucket-policy step, not code.
 */
export async function saveSocialImage(
  imageBytes: Buffer,
  mimeType: SocialImageMimeType,
): Promise<StoredSocialImage> {
  const fileName = `${randomBytes(12).toString('hex')}.${extensionForMimeType(mimeType)}`;
  const storageKey = `${SOCIAL_IMAGE_S3_PREFIX}/${fileName}`;
  const config = readS3Config();
  if (config !== null) {
    const client = buildS3Client(config);
    await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: storageKey,
        Body: imageBytes,
        ContentType: mimeType,
      }),
    );
    return { storageKey, publicUrl: buildPublicImageUrl(storageKey) };
  }
  const storageDir = resolveSocialImageStorageDir();
  await fsPromises.mkdir(storageDir, { recursive: true });
  await fsPromises.writeFile(join(storageDir, fileName), imageBytes);
  return { storageKey: fileName, publicUrl: buildPublicImageUrl(fileName) };
}
