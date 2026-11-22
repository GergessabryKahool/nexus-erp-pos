'use client';
import { MIN_PASSWORD_LENGTH } from '@/lib/security/password-policy';

import { useState, type FormEvent } from 'react';
import { serverApi } from '@/lib/client-api';

type Props = {
  userId: string;
  username: string;
  displayName: string;
  isSelf: boolean;
  lang: 'ar' | 'en';
  onClose: () => void;
  onSaved: () => void;
  onBusyChange: (busy: boolean) => void;
};

export default function UserPasswordForm({ userId, username, displayName, isSelf, lang, onClose, onSaved, onBusyChange }: Props) {
  const ar = lang === 'ar';
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!password.trim() || password.length < MIN_PASSWORD_LENGTH || password.length > 256) {
      setError(ar ? 'كلمة المرور يجب أن تكون من 8 إلى 256 حرفًا.' : 'Password must contain 8–256 characters.');
      return;
    }
    if (password !== confirmation) {
      setError(ar ? 'تأكيد كلمة المرور غير مطابق.' : 'The password confirmation does not match.');
      return;
    }
    setBusy(true); onBusyChange(true); setError('');
    try {
      await serverApi(`/api/users/${userId}`, { method: 'PATCH', body: JSON.stringify({ password }) });
      setPassword(''); setConfirmation('');
      if (isSelf) window.location.reload();
      else onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : (ar ? 'تعذر تغيير كلمة المرور.' : 'Could not change the password.'));
    } finally {
      setBusy(false); onBusyChange(false);
    }
  }

  return <form className="card server-record-form" onSubmit={save} aria-label={ar ? 'تغيير كلمة مرور المستخدم' : 'Change user password'}>
    <div className="user-edit-heading">
      <h2>{ar ? 'تغيير كلمة المرور' : 'Change password'}</h2>
      <p>{displayName} · <bdi>{username}</bdi></p>
      <p id="user-password-help">{isSelf
        ? (ar ? 'بعد الحفظ سيتم تسجيل خروجك. ادخل مرة أخرى بكلمة المرور الجديدة.' : 'Saving signs you out. Sign in again with your new password.')
        : (ar ? 'أدخل كلمة مرور جديدة من 8 إلى 256 حرفًا. سيحتاج المستخدم لتسجيل الدخول بها من جديد.' : 'Enter a new password of 8–256 characters. The user will need to sign in again.')}</p>
    </div>
    {error && <div role="alert" className="server-error">{error}</div>}
    <div className="form-grid">
      <label className="field"><span>{ar ? 'كلمة المرور الجديدة' : 'New password'}</span><input autoFocus required type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} maxLength={256} disabled={busy} value={password} onChange={event => setPassword(event.target.value)} aria-describedby="user-password-help" /></label>
      <label className="field"><span>{ar ? 'تأكيد كلمة المرور الجديدة' : 'Confirm new password'}</span><input required type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} maxLength={256} disabled={busy} value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
    </div>
    <div className="page-actions">
      <button className="primary" disabled={busy}>{busy ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'حفظ كلمة المرور' : 'Save password')}</button>
      <button type="button" disabled={busy} onClick={onClose}>{ar ? 'إلغاء' : 'Cancel'}</button>
    </div>
  </form>;
}
