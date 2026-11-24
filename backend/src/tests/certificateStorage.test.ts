import { promises as fsPromises } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../config/env';
import {
  certificateS3Key,
  isS3StorageConfigured,
  readCertificatePdf,
  resolveCertificateStorageDir,
  saveCertificatePdf,
} from '../services/certificates/certificateStorage';

/**
 * Certificate storage provider tests. The AWS SDK client is mocked with
 * an in-memory object store, so no real S3 call is ever made; the
 * local-disk branch writes real files and deletes them afterwards.
 * Storage selection reads the env singleton, so each test sets the
 * STORAGE_* fields it needs and restores them afterwards.
 */

const s3Store = vi.hoisted(() => new Map<string, Buffer>());
const lastClientConfig = vi.hoisted(
  (): { config: Record<string, unknown> | null } => ({ config: null }),
);

vi.mock('@aws-sdk/client-s3', () => {
  class MockPutObjectCommand {
    public readonly input: Record<string, unknown>;

    constructor(input: Record<string, unknown>) {
      this.input = input;
    }
  }

  class MockGetObjectCommand {
    public readonly input: Record<string, unknown>;

    constructor(input: Record<string, unknown>) {
      this.input = input;
    }
  }

  class MockS3Client {
    constructor(config: Record<string, unknown>) {
      lastClientConfig.config = config;
    }

    async send(command: {
      input: Record<string, unknown>;
    }): Promise<Record<string, unknown>> {
      if (command instanceof MockPutObjectCommand) {
        const bucket = String(command.input.Bucket);
        const key = String(command.input.Key);
        const body = command.input.Body as Uint8Array;
        s3Store.set(`${bucket}/${key}`, Buffer.from(body));
        return {};
      }
      if (command instanceof MockGetObjectCommand) {
        const bucket = String(command.input.Bucket);
        const key = String(command.input.Key);
        const stored = s3Store.get(`${bucket}/${key}`);
        if (stored === undefined) {
          const missingError = new Error('NoSuchKey');
          missingError.name = 'NoSuchKey';
          throw missingError;
        }
        return {
          Body: {
            transformToByteArray: async () => stored,
          },
        };
      }
      throw new Error('Unexpected S3 command');
    }
  }

  return {
    S3Client: MockS3Client,
    PutObjectCommand: MockPutObjectCommand,
    GetObjectCommand: MockGetObjectCommand,
  };
});

const originalProvider = env.STORAGE_PROVIDER;
const originalBucket = env.STORAGE_BUCKET;
const originalAccessKey = env.STORAGE_ACCESS_KEY;
const originalSecretKey = env.STORAGE_SECRET_KEY;
const originalEndpoint = env.STORAGE_ENDPOINT;

const createdLocalFiles: string[] = [];

function restoreStorageEnv(): void {
  env.STORAGE_PROVIDER = originalProvider;
  env.STORAGE_BUCKET = originalBucket;
  env.STORAGE_ACCESS_KEY = originalAccessKey;
  env.STORAGE_SECRET_KEY = originalSecretKey;
  env.STORAGE_ENDPOINT = originalEndpoint;
}

function configureS3Storage(): void {
  env.STORAGE_PROVIDER = 's3';
  env.STORAGE_BUCKET = 'test-certificates';
  env.STORAGE_ACCESS_KEY = 'test-access-key';
  env.STORAGE_SECRET_KEY = 'test-secret-key';
  env.STORAGE_ENDPOINT = undefined;
}

beforeEach(() => {
  s3Store.clear();
  lastClientConfig.config = null;
});

afterEach(() => {
  restoreStorageEnv();
});

afterAll(async () => {
  const storageDir = resolveCertificateStorageDir();
  for (const fileName of createdLocalFiles) {
    await fsPromises.rm(join(storageDir, fileName), { force: true });
  }
});

describe('certificateS3Key', () => {
  it('builds the certificates/<id>.pdf object key', () => {
    expect(certificateS3Key('DFL-TEST1234')).toBe('certificates/DFL-TEST1234.pdf');
  });
});

describe('isS3StorageConfigured', () => {
  it('is false when no S3 values are set', () => {
    env.STORAGE_PROVIDER = 's3';
    env.STORAGE_BUCKET = undefined;
    env.STORAGE_ACCESS_KEY = undefined;
    env.STORAGE_SECRET_KEY = undefined;

    expect(isS3StorageConfigured()).toBe(false);
  });

  it('is false when any single S3 value is missing', () => {
    configureS3Storage();
    env.STORAGE_SECRET_KEY = undefined;

    expect(isS3StorageConfigured()).toBe(false);
  });

  it('is false when the provider is not s3', () => {
    configureS3Storage();
    env.STORAGE_PROVIDER = 'local';

    expect(isS3StorageConfigured()).toBe(false);
  });

  it('is true when the provider, bucket and both credentials are set', () => {
    configureS3Storage();

    expect(isS3StorageConfigured()).toBe(true);
  });
});

describe('saveCertificatePdf / readCertificatePdf with S3', () => {
  it('stores and fetches a PDF in S3 and returns the object key', async () => {
    configureS3Storage();
    const pdfBytes = Buffer.from('%PDF-1.4 s3 test');

    const storedKey = await saveCertificatePdf('DFL-S3TEST01', pdfBytes);

    expect(storedKey).toBe('certificates/DFL-S3TEST01.pdf');
    expect(s3Store.get('test-certificates/certificates/DFL-S3TEST01.pdf')).toEqual(
      pdfBytes,
    );
    const fetched = await readCertificatePdf(storedKey);
    expect(fetched).toEqual(pdfBytes);
  });

  it('reads a legacy local file name from S3 by adding the prefix', async () => {
    configureS3Storage();
    await saveCertificatePdf('DFL-S3TEST02', Buffer.from('%PDF-1.4 legacy'));

    const fetched = await readCertificatePdf('DFL-S3TEST02.pdf');
    expect(fetched.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('throws when the S3 object does not exist', async () => {
    configureS3Storage();

    await expect(readCertificatePdf('certificates/DFL-NOSUCH99.pdf')).rejects.toThrow(
      'NoSuchKey',
    );
  });

  it('passes a custom endpoint to the S3 client for S3-compatible services', async () => {
    configureS3Storage();
    env.STORAGE_ENDPOINT = 'https://example.r2.cloudflarestorage.com';

    await saveCertificatePdf('DFL-S3TEST03', Buffer.from('%PDF-1.4 r2'));

    expect(lastClientConfig.config).toMatchObject({
      endpoint: 'https://example.r2.cloudflarestorage.com',
      forcePathStyle: true,
    });
  });

  it('falls back to local disk when any S3 value is missing', async () => {
    configureS3Storage();
    env.STORAGE_ACCESS_KEY = undefined;
    const pdfBytes = Buffer.from('%PDF-1.4 local fallback');

    const storedName = await saveCertificatePdf('DFL-S3TEST04', pdfBytes);
    createdLocalFiles.push(storedName);

    expect(storedName).toBe('DFL-S3TEST04.pdf');
    expect(s3Store.size).toBe(0);
    const fetched = await readCertificatePdf(storedName);
    expect(fetched).toEqual(pdfBytes);
  });

  it('forces local disk when a storage-path override is given, even with S3 set', async () => {
    configureS3Storage();
    const pdfBytes = Buffer.from('%PDF-1.4 override');
    const storageDir = resolveCertificateStorageDir();

    const storedName = await saveCertificatePdf(
      'DFL-S3TEST05',
      pdfBytes,
      storageDir,
    );
    createdLocalFiles.push(storedName);

    expect(storedName).toBe('DFL-S3TEST05.pdf');
    expect(s3Store.size).toBe(0);
    const fetched = await readCertificatePdf(storedName, storageDir);
    expect(fetched).toEqual(pdfBytes);
  });
});
