import { describe, expect, it } from 'vitest';
import { parseEnv } from '../config/env';

const validEnv = {
  NODE_ENV: 'development',
  PORT: '5000',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/df-learn',
  FRONTEND_URL: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
} as NodeJS.ProcessEnv;

describe('parseEnv', () => {
  it('accepts a complete valid environment and applies defaults', () => {
    const parsed = parseEnv(validEnv);

    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.PORT).toBe(5000);
    expect(parsed.AI_PROVIDER).toBe('gemini');
    expect(parsed.STORAGE_PROVIDER).toBe('s3');
  });

  it('throws when MONGODB_URI is missing', () => {
    const { MONGODB_URI: _removed, ...withoutMongo } = validEnv;

    expect(() => parseEnv(withoutMongo as NodeJS.ProcessEnv)).toThrow('MONGODB_URI');
  });

  it('throws when a JWT secret is shorter than 32 characters', () => {
    const shortSecret = { ...validEnv, JWT_ACCESS_SECRET: 'too-short' };

    expect(() => parseEnv(shortSecret)).toThrow('JWT_ACCESS_SECRET');
  });

  it('throws when FRONTEND_URL is not a valid URL', () => {
    const badUrl = { ...validEnv, FRONTEND_URL: 'not-a-url' };

    expect(() => parseEnv(badUrl)).toThrow('FRONTEND_URL');
  });
});
