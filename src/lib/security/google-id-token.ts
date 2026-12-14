import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { authEmail, authString } from './auth-input';

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), {
  timeoutDuration: 5000, cooldownDuration: 30_000, cacheMaxAge: 60 * 60_000,
});

export type VerifiedGoogleIdentity = { subject: string; email: string; name?: string; authoritativeEmail: boolean };
export class GoogleIdentityError extends Error {
  constructor() { super('Google identity could not be verified.'); }
}

/** Only claims covered by Google's RS256 signature leave this trust boundary. */
export async function verifyGoogleIdToken(
  credential: string, clientId: string, resolveKey: JWTVerifyGetKey = googleKeys,
): Promise<VerifiedGoogleIdentity> {
  try {
    if (!clientId || credential.length > 16_384) throw new GoogleIdentityError();
    const { payload } = await jwtVerify(credential, resolveKey, {
      algorithms: ['RS256'], audience: clientId,
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      requiredClaims: ['sub', 'exp', 'iat', 'email', 'email_verified'],
      maxTokenAge: '2h', clockTolerance: 5,
    });
    if (payload.email_verified !== true || (payload.azp !== undefined && payload.azp !== clientId)) throw new GoogleIdentityError();
    const email = authEmail(payload.email);
    const emailDomain = email.slice(email.lastIndexOf('@') + 1);
    const subject = authString(payload.sub, 'Google subject', 255);
    const name = payload.name === undefined ? undefined : authString(payload.name, 'Google name', 100);
    let hostedDomain: string | null = null;
    if (payload.hd !== undefined) {
      if (typeof payload.hd !== 'string') throw new GoogleIdentityError();
      hostedDomain = payload.hd.trim().toLowerCase();
      if (!hostedDomain || hostedDomain.length > 253) throw new GoogleIdentityError();
    }
    const isConsumerGmail = (emailDomain === 'gmail.com' || emailDomain === 'googlemail.com') && hostedDomain === null;
    const authoritativeEmail = isConsumerGmail || (hostedDomain !== null && hostedDomain === emailDomain);
    return { subject, email, name, authoritativeEmail };
  } catch { throw new GoogleIdentityError(); }
}
