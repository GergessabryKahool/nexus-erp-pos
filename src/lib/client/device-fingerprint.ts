'use client';

export type DeviceIdentity = {
  fingerprint: string;
  browser: string;
  os: string;
  deviceName: string;
};

function detectOS(ua: string): string {
  if (/windows/i.test(ua)) return 'Windows';
  if (/macintosh|mac os x/i.test(ua)) return 'macOS';
  if (/android/i.test(ua)) return 'Android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'iOS';
  if (/linux/i.test(ua)) return 'Linux';
  return 'Unknown OS';
}

function detectBrowser(ua: string): string {
  if (/edg\//i.test(ua)) return 'Microsoft Edge';
  if (/chrome|crios/i.test(ua) && !/opr|opera/i.test(ua)) return 'Google Chrome';
  if (/firefox|fxios/i.test(ua)) return 'Mozilla Firefox';
  if (/safari/i.test(ua) && !/chrome/i.test(ua)) return 'Apple Safari';
  if (/opr|opera/i.test(ua)) return 'Opera';
  return 'Web Browser';
}

function generateRandomHex(length: number): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  return Math.random().toString(16).slice(2, 2 + length * 2).toUpperCase();
}

export function getOrCreateDeviceFingerprint(): string {
  if (typeof window === 'undefined') return 'SERVER-DEVICE';

  const STORAGE_KEY = 'nexus_erp_pos_device_id';
  try {
    let stored = localStorage.getItem(STORAGE_KEY);
    if (stored && stored.startsWith('DEV-') && stored.length >= 16) {
      return stored;
    }

    // Generate new unique device fingerprint
    const part1 = generateRandomHex(2);
    const part2 = generateRandomHex(2);
    const part3 = generateRandomHex(2);
    const part4 = generateRandomHex(2);
    const newFingerprint = `DEV-${part1}-${part2}-${part3}-${part4}`;

    localStorage.setItem(STORAGE_KEY, newFingerprint);
    return newFingerprint;
  } catch {
    return 'DEV-' + generateRandomHex(6);
  }
}

export function getDeviceIdentity(): DeviceIdentity {
  const fingerprint = getOrCreateDeviceFingerprint();
  if (typeof window === 'undefined') {
    return {
      fingerprint,
      browser: 'Server',
      os: 'Server',
      deviceName: 'خادم',
    };
  }

  const ua = navigator.userAgent || '';
  const browser = detectBrowser(ua);
  const os = detectOS(ua);
  const deviceName = `${browser} (${os})`;

  return {
    fingerprint,
    browser,
    os,
    deviceName,
  };
}
