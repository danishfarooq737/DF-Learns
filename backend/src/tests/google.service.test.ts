import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockEnv = vi.hoisted(() => ({
  GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com' as string | undefined,
}));
vi.mock('../config/env', () => ({ env: mockEnv }));

const mockVerifyIdToken = vi.hoisted(() => vi.fn());
vi.mock('google-auth-library', () => ({
  OAuth2Client: vi.fn(() => ({ verifyIdToken: mockVerifyIdToken })),
}));

import { verifyGoogleIdToken } from '../services/google.service';

function fakeTicket(payload: Record<string, unknown>): { getPayload: () => Record<string, unknown> } {
  return { getPayload: () => payload };
}

const validPayload = {
  sub: 'google-user-123',
  email: 'Google-User@Example.com',
  email_verified: true,
  name: 'Google User',
  picture: 'https://example.com/photo.jpg',
  iss: 'https://accounts.google.com',
  aud: 'test-client-id.apps.googleusercontent.com',
};

beforeEach(() => {
  mockVerifyIdToken.mockReset();
  mockEnv.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
});

describe('verifyGoogleIdToken', () => {
  it('returns the verified profile for a valid token, with a lowercased email', async () => {
    mockVerifyIdToken.mockResolvedValue(fakeTicket(validPayload));

    const profile = await verifyGoogleIdToken('valid-id-token');

    expect(mockVerifyIdToken).toHaveBeenCalledWith({
      idToken: 'valid-id-token',
      audience: 'test-client-id.apps.googleusercontent.com',
    });
    expect(profile).toEqual({
      googleId: 'google-user-123',
      email: 'google-user@example.com',
      name: 'Google User',
      picture: 'https://example.com/photo.jpg',
    });
  });

  it('throws 401 when Google has not verified the email', async () => {
    mockVerifyIdToken.mockResolvedValue(
      fakeTicket({ ...validPayload, email_verified: false }),
    );

    await expect(verifyGoogleIdToken('unverified-email-token')).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('throws 401 when Google rejects the token', async () => {
    mockVerifyIdToken.mockRejectedValue(new Error('Invalid token'));

    await expect(verifyGoogleIdToken('bad-token')).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('throws 503 when Google sign-in is not configured', async () => {
    mockEnv.GOOGLE_CLIENT_ID = undefined;

    await expect(verifyGoogleIdToken('any-token')).rejects.toMatchObject({
      statusCode: 503,
    });
    expect(mockVerifyIdToken).not.toHaveBeenCalled();
  });
});
