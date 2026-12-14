'use client';

import { useState, useEffect, useRef } from 'react';
import { CheckCircle2, Printer, Copy, Check, X, Receipt } from 'lucide-react';

export interface LastSaleToastData {
  id: string;
  saleId?: string;
  total?: number;
}

interface LastSaleToastProps {
  sale: LastSaleToastData;
  lang: 'ar' | 'en';
  onClose: () => void;
  onViewInvoice?: (saleId: string) => void;
  durationMs?: number;
}

export function formatSaleNumberDisplay(rawId: string): string {
  if (!rawId) return '';
  if (rawId.startsWith('SAL-') && rawId.length > 20) {
    const parts = rawId.split('-');
    if (parts[1]) {
      return `SAL-${parts[1].toUpperCase()}`;
    }
  }
  return rawId;
}

export default function LastSaleToast({
  sale,
  lang,
  onClose,
  onViewInvoice,
  durationMs = 9000
}: LastSaleToastProps) {
  const ar = lang === 'ar';
  const [copied, setCopied] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(100);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (isPaused) return;
    const safeDuration = Math.max(1000, Number.isFinite(durationMs) ? durationMs : 9000);
    const intervalMs = 100;
    const step = (intervalMs / safeDuration) * 100;
    const interval = setInterval(() => {
      setProgress(prev => {
        if (prev <= step) {
          clearInterval(interval);
          return 0;
        }
        return prev - step;
      });
    }, intervalMs);
    return () => clearInterval(interval);
  }, [isPaused, durationMs]);

  useEffect(() => {
    if (progress <= 0) {
      onCloseRef.current();
    }
  }, [progress]);

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(sale.id);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Fallback
    }
  };

  const money = (val: number) =>
    Number(val).toLocaleString(ar ? 'ar-EG' : 'en-EG', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const displayId = formatSaleNumberDisplay(sale.id);

  return (
    <div
      className="last-sale-toast"
      role="status"
      aria-live="polite"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="last-sale-toast-head">
        <div className="last-sale-toast-title-box">
          <div className="last-sale-toast-icon">
            <CheckCircle2 size={19} />
          </div>
          <div className="last-sale-toast-headings">
            <b>{ar ? 'تم حفظ الفاتورة بنجاح' : 'Invoice Saved Successfully'}</b>
            <small>{ar ? 'العملية مكتملة ومسجلة في النظام' : 'Transaction completed and recorded'}</small>
          </div>
        </div>
        <button
          type="button"
          className="last-sale-toast-close"
          onClick={onClose}
          aria-label={ar ? 'إغلاق الإشعار' : 'Close notification'}
          title={ar ? 'إغلاق' : 'Close'}
        >
          <X size={15} />
        </button>
      </div>

      <div className="last-sale-toast-body">
        <div className="last-sale-toast-number">
          <Receipt size={14} />
          <span>{ar ? 'رقم الفاتورة:' : 'Invoice No:'}</span>
          <code className="last-sale-toast-badge" title={sale.id}>
            {displayId}
          </code>
        </div>
        {sale.total !== undefined && (
          <div className="last-sale-toast-amount">
            <span>{money(sale.total)}</span>
            <small>{ar ? 'ج.م' : 'EGP'}</small>
          </div>
        )}
      </div>

      <div className="last-sale-toast-actions">
        {onViewInvoice && (
          <button
            type="button"
            className="last-sale-toast-btn primary"
            onClick={() => onViewInvoice(sale.saleId || sale.id)}
          >
            <Printer size={14} />
            <span>{ar ? 'عرض وطباعة الفاتورة' : 'View / Print Receipt'}</span>
          </button>
        )}
        <button
          type="button"
          className="last-sale-toast-btn secondary"
          onClick={handleCopy}
          title={ar ? 'نسخ رقم الفاتورة الكامل' : 'Copy full invoice ID'}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span>{copied ? (ar ? 'تم النسخ!' : 'Copied!') : (ar ? 'نسخ الرقم' : 'Copy')}</span>
        </button>
      </div>

      <div className="last-sale-toast-progress-track">
        <div
          className="last-sale-toast-progress-bar"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
