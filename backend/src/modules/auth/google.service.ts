import { OAuth2Client } from 'google-auth-library';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';

export interface GoogleProfile {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string;
}

export interface GoogleVerifier {
  verify(idToken: string): Promise<GoogleProfile>;
}

/**
 * Verifies a Google ID token (from Google Identity Services on the frontend) server-side:
 * signature, audience (our client ID), issuer, expiry and verified email.
 */
class GoogleIdTokenVerifier implements GoogleVerifier {
  private client = new OAuth2Client();

  async verify(idToken: string): Promise<GoogleProfile> {
    if (!env.GOOGLE_CLIENT_ID) {
      throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'Google sign-in is not configured on this server');
    }
    let payload;
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
      payload = ticket.getPayload();
    } catch {
      throw AppError.unauthorized('Invalid Google credential');
    }
    if (!payload?.sub || !payload.email || !payload.email_verified) {
      throw AppError.unauthorized('Google account email is not verified');
    }
    return {
      googleId: payload.sub,
      email: payload.email.toLowerCase(),
      name: payload.name || payload.email.split('@')[0],
      avatarUrl: payload.picture,
    };
  }
}

let verifier: GoogleVerifier = new GoogleIdTokenVerifier();
export const getGoogleVerifier = () => verifier;
/** Test seam: lets tests supply a verifier without calling Google. */
export const setGoogleVerifier = (v: GoogleVerifier) => {
  verifier = v;
};
