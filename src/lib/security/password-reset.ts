import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { signingSecret } from './signing-secret';

export function createPasswordResetToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashPasswordResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function fingerprintResetEmail(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

export function passwordResetLink(baseUrl: string, token: string): string {
  const url = new URL('/', baseUrl);
  url.hash = new URLSearchParams({ reset: token }).toString();
  return url.toString();
}

/**
 * Generates a cryptographically secure 6-digit numeric OTP code
 */
export function generateOtpCode(): string {
  return String(randomInt(100000, 1000000));
}

/**
 * A server-held pepper prevents offline enumeration of the six-digit space
 * from a database snapshot. Rotating the signing secret expires pending OTPs.
 */
export function hashOtpCode(code: string): string {
  return createHmac('sha256', signingSecret()).update(`password-reset-otp:v1:${code.trim()}`).digest('hex');
}

export function passwordResetEmailConfigured(): boolean {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.PASSWORD_RESET_FROM?.trim();
  return Boolean(key && !/replace|placeholder/iu.test(key) && from && !/[\r\n]/u.test(from));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/gu, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

/**
 * Sends a stylized password reset OTP verification code email using Resend
 */
export async function sendPasswordResetOtpEmail(
  email: string,
  username: string,
  code: string,
  systemName = 'نيكسوس'
): Promise<{ success: true }> {
  if (!passwordResetEmailConfigured()) throw new Error('Password reset email delivery is not configured.');
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.PASSWORD_RESET_FROM;
  if (!/^\d{6}$/u.test(code)) throw new Error('Invalid verification code.');
  const safeSystemName = escapeHtml(systemName.slice(0, 100));
  const safeUsername = escapeHtml(username.slice(0, 150));

  const htmlContent = `
    <!DOCTYPE html>
    <html dir="rtl" lang="ar">
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f7f9; margin: 0; padding: 20px; color: #173044; }
        .card { max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #d9e1e6; padding: 32px 28px; box-shadow: 0 8px 24px rgba(16,75,96,0.08); text-align: center; }
        .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: #eef5f7; color: #1f647a; font-size: 12px; font-weight: bold; margin-bottom: 16px; }
        h2 { color: #104b60; margin: 0 0 12px; font-size: 22px; }
        p { color: #5a6e7c; font-size: 14px; line-height: 1.6; margin: 8px 0; }
        .code-box { margin: 24px 0; padding: 18px; border-radius: 12px; background: #f0f7f9; border: 2px dashed #1f647a; }
        .code { font-size: 36px; font-weight: 800; letter-spacing: 10px; color: #104b60; font-family: monospace; display: block; }
        .footer { margin-top: 24px; font-size: 12px; color: #8c9ba5; border-top: 1px solid #eef2f4; padding-top: 16px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="badge">نظام ${safeSystemName} لإدارة نقاط البيع • أمان الحساب</div>
        <h2>استعادة كلمة المرور</h2>
        <p>مرحباً <strong>${safeUsername}</strong>، لقد تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك.</p>
        <p>استخدم كود التحقق التالي لتأكيد هويتك وتعيين كلمة مرور جديدة:</p>
        
        <div class="code-box">
          <span class="code">${code}</span>
        </div>

        <p style="font-size: 13px; color: #d9534f; font-weight: bold;">
          ⏳ هذا الكود صالح لمدة 15 دقيقة فقط.
        </p>
        <div class="footer">
          إذا لم تطلب إعادة تعيين كلمة المرور، يرجى تجاهل هذه الرسالة، فحسابك في أمان تام.
        </div>
      </div>
    </body>
    </html>
  `.trim();

  const textContent = `
استعادة كلمة المرور - نظام ${systemName}
اسم المستخدم: ${username}

كود التحقق الخاص بك هو: ${code}
(صالح لمدة 15 دقيقة فقط)

إذا لم تطلب هذا الإجراء، يرجى تجاهل هذه الرسالة.
  `.trim();

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: 'استعادة كلمة المرور - Nexus ERP POS',
      text: textContent,
      html: htmlContent,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
  });

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Password reset email delivery failed.');
  }

  await response.body?.cancel();
  return { success: true };
}
