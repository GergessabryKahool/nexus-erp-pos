'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import styles from './reservation-confirmation.module.css';

export function ReservationConfirmation({ token }: { token: string }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const [origin, setOrigin] = useState('');
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const path = `/reservation/${encodeURIComponent(token)}`;
  const trackingUrl = `${origin}${path}`;

  useEffect(() => {
    setOrigin(window.location.origin);
    heading.current?.focus();
  }, []);

  async function copyLink() {
    if (!origin || copyState === 'copying') return;
    setCopyState('copying');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(trackingUrl);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
      linkInput.current?.focus();
      linkInput.current?.select();
    }
  }

  return (
    <section className={`card ${styles.confirmation}`} aria-labelledby={`${id}-heading`}>
      <h2 ref={heading} id={`${id}-heading`} tabIndex={-1}>وصلنا طلبك</h2>
      <p>الحجز بانتظار تأكيد الموظف. احتفظ برابط المتابعة لمعرفة حالة طلبك.</p>
      <label className={styles.linkField} htmlFor={`${id}-link`}>
        <span>رابط متابعة الحجز</span>
        <input
          ref={linkInput}
          id={`${id}-link`}
          type="text"
          dir="ltr"
          readOnly
          spellCheck={false}
          autoComplete="off"
          value={trackingUrl}
          aria-describedby={`${id}-help ${id}-notice`}
          onFocus={event => event.currentTarget.select()}
          onClick={event => event.currentTarget.select()}
        />
      </label>
      <p className={styles.help} id={`${id}-help`}>يمكنك أيضًا تحديد الرابط ونسخه يدويًا من الحقل.</p>
      <div className={styles.actions}>
        <button type="button" className="primary" disabled={!origin || copyState === 'copying'} onClick={() => void copyLink()}>
          {copyState === 'copied' ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
          {copyState === 'copying' ? 'جارٍ نسخ الرابط…' : copyState === 'copied' ? 'تم نسخ الرابط' : 'نسخ رابط المتابعة'}
        </button>
        <a href={path}><ExternalLink size={18} aria-hidden="true" />متابعة الحجز</a>
      </div>
      <p className={styles.notice} id={`${id}-notice`} role="status" aria-live="polite" aria-atomic="true">
        {copyState === 'copied' && 'تم نسخ رابط متابعة الحجز. يمكنك لصقه والاحتفاظ به.'}
        {copyState === 'failed' && 'تعذر النسخ التلقائي. الرابط محدد في الحقل؛ اختر «نسخ» من قائمة جهازك، أو أعد المحاولة.'}
      </p>
    </section>
  );
}
