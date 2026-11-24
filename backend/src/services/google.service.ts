import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env';
import {
  AppError,
  serviceUnavailableError,
  unauthorizedError,
} from '../utils/appError';
import { logger } from '../utils/logger';

/**
 * Verified Google identity. `googleId` is the `sub` claim — the stable
 * Google user id. The email comes from Google, so it is already verified.
 */
export interface GoogleProfile {
  googleId: string;
  email: string;
  name: string;
  picture?: string | undefined;
}

/**
 * Verifies a Google ID token (issued by Google Identity Services on the
 * frontend) against Google's public keys and returns the verified profile.
 * Throws 503 when Google sign-in is not configured (no GOOGLE_CLIENT_ID)
 * and 401 when the token is invalid, expired, issued for another app, or
 * its email is not verified by Google. Verification failures fail closed:
 * no session is ever issued for an unverified token.
 */
export async function verifyGoogleIdToken(idToken: string): Promise<GoogleProfile> {
  const clientId = env.GOOGLE_CLIENT_ID;
  if (clientId === undefined || clientId === '') {
    throw serviceUnavailableError('Google sign-in is not configured on this server');
  }
  try {
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({ idToken, audience: clientId });
    const payload = ticket.getPayload();
    if (
      payload === undefined ||
      payload.sub === undefined ||
      payload.email === undefined ||
      payload.email_verified !== true
    ) {
      throw unauthorizedError('Google sign-in failed. Please try again.');
    }
    const email = payload.email.toLowerCase();
    return {
      googleId: payload.sub,
      email,
      name: payload.name ?? email.split('@')[0] ?? 'DF Learn student',
      picture: payload.picture,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    logger.warn({ err: error }, 'Google ID token verification failed');
    throw unauthorizedError('Google sign-in failed. Please try again.');
  }
}
