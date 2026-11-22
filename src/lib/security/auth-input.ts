import { newPasswordValue, MAX_PASSWORD_LENGTH } from './password-policy';

export function assertAuthFields(body: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(body).some(key => !allowed.includes(key))) {
    throw new Error('VALIDATION:Unexpected authentication field.');
  }
}

export function authString(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new Error(`VALIDATION:${label} is invalid.`);
  }
  return value.trim();
}

export function authEmail(value: unknown): string {
  const email = authString(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) throw new Error('VALIDATION:Email is invalid.');
  return email;
}

export function deviceFingerprintValue(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const fingerprint = authString(value, 'Device fingerprint', 128);
  if (fingerprint.length < 6 || !/^[a-z0-9._:-]+$/iu.test(fingerprint)) {
    throw new Error('VALIDATION:Device fingerprint is invalid.');
  }
  return fingerprint;
}

export function loginPasswordValue(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_PASSWORD_LENGTH) {
    throw new Error('VALIDATION:Password is invalid.');
  }
  return value;
}

export type PasswordResetInput =
  | { method: 'otp'; email: string; code: string; password: string }
  | { method: 'master'; identifier: string; recoveryKey: string; password: string }
  | { method: 'token'; token: string; password: string };

export function passwordResetInput(body: Record<string, unknown>): PasswordResetInput {
  assertAuthFields(body, ['email', 'password', 'code', 'recoveryKey', 'token']);
  const password = newPasswordValue(body.password);
  const methods = ['code', 'recoveryKey', 'token'].filter(key => body[key] !== undefined);
  if (methods.length !== 1) throw new Error('VALIDATION:Choose exactly one recovery method.');
  if (methods[0] === 'code') {
    const code = authString(body.code, 'Verification code', 6);
    if (!/^\d{6}$/u.test(code)) throw new Error('VALIDATION:Verification code must contain six digits.');
    return { method: 'otp', email: authEmail(body.email), code, password };
  }
  if (methods[0] === 'recoveryKey') {
    return {
      method: 'master', identifier: authString(body.email, 'Account', 254).toLowerCase(),
      recoveryKey: authString(body.recoveryKey, 'Recovery key', 512), password,
    };
  }
  if (body.email !== undefined) throw new Error('VALIDATION:Unexpected email for token recovery.');
  const token = authString(body.token, 'Reset token', 128);
  if (!/^[a-z0-9_-]{32,128}$/iu.test(token)) throw new Error('VALIDATION:Invalid reset token.');
  return { method: 'token', token, password };
}
