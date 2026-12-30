// Safe JSON, storage, fetch, and in-memory owner session helpers.
// Prevents "Unexpected end of JSON input" across empty, truncated, HTML, or proxy responses.

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function clearAuthToken(): void {
  inMemoryAuthToken = null;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed === null || parsed === undefined ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

export function safeStorageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const val = window.localStorage.getItem(key);
    return typeof val === 'string' && val.length > 0 ? val : null;
  } catch {
    return null;
  }
}

export function safeStorageSet(key: string, value: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeStorageRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // ignore unavailable storage
  }
}

export interface SafeFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

function extractErrorMessage(parsed: unknown, rawText: string, status: number): string {
  if (parsed && typeof parsed === 'object') {
    const maybeErr = (parsed as { error?: unknown; message?: unknown }).error;
    if (typeof maybeErr === 'string' && maybeErr.trim()) return maybeErr.trim();
    const maybeMsg = (parsed as { message?: unknown }).message;
    if (typeof maybeMsg === 'string' && maybeMsg.trim()) return maybeMsg.trim();
  }
  const compact = rawText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!compact) {
    if (status === 401) return 'Session expired. Please sign in with your owner email and 4-digit PIN.';
    if (status === 403) return 'Access denied. Only the authorized owner account can use this action.';
    if (status === 404) return 'The requested service endpoint was not found.';
    if (status >= 500) return `Server returned an empty error (${status}). Please try again.`;
    return `Empty response received from server (HTTP ${status}).`;
  }
  if (/^\s*<!doctype|\s*<html/i.test(rawText)) {
    return 'The server returned an HTML page instead of JSON (the backend API may be unavailable in static hosting). Local features continue to work normally.';
  }
  return compact.slice(0, 220);
}

export async function safeFetchJson<T = Record<string, unknown>>(
  url: string,
  init: RequestInit = {}
): Promise<SafeFetchResult<T>> {
  const headers = new Headers(init.headers || {});
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'Unable to reach the server. Check your internet connection — local editing and export still work.',
    };
  }

  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    return {
      ok: false,
      status: response.status,
      data: null,
      error: 'Could not read the server response. Please try again.',
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: response.ok,
      status: response.status,
      data: response.ok ? ({} as T) : null,
      error: response.ok ? undefined : extractErrorMessage(null, '', response.status),
    };
  }

  const looksLikeHtml = /^\s*<!doctype|\s*<html/i.test(trimmed);
  let parsed: T | null = null;
  if (!looksLikeHtml) {
    try {
      parsed = JSON.parse(trimmed) as T;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      data: parsed,
      error: extractErrorMessage(parsed, trimmed, response.status),
    };
  }

  if (parsed === null) {
    return {
      ok: false,
      status: response.status,
      data: null,
      error: looksLikeHtml
        ? 'Server returned an HTML page instead of JSON. Local parsing and export remain available.'
        : 'Server returned an incomplete or unreadable response. Please retry.',
    };
  }

  return {
    ok: true,
    status: response.status,
    data: parsed,
  };
}

// Persistent non-secret device identifier used solely for the 3-device hardware cap.
const DEVICE_ID_KEY = 'kmtc_docfix_device_id_v1';

export type DeviceKind = 'phone' | 'laptop';

export function getOrCreateDeviceId(): string {
  const existing = safeStorageGet(DEVICE_ID_KEY);
  if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) return existing;
  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `dev_${crypto.randomUUID()}`
      : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  safeStorageSet(DEVICE_ID_KEY, generated);
  return generated;
}

export function detectDeviceKind(): DeviceKind {
  if (typeof navigator === 'undefined') return 'laptop';
  const ua = navigator.userAgent || '';
  const isMobileUa = /Android|iPhone|iPod|IEMobile|Opera Mini|Mobile|Redmi|Xiaomi|Samsung/i.test(ua);
  const isTabletUa = /iPad|Tablet/i.test(ua);
  if (isMobileUa && !isTabletUa) return 'phone';
  if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches && 'ontouchstart' in window) {
    return 'phone';
  }
  return 'laptop';
}

export function getDefaultDeviceLabel(kind: DeviceKind): string {
  if (typeof navigator === 'undefined') return kind === 'phone' ? 'Owner Phone' : 'Owner Laptop';
  const ua = navigator.userAgent || '';
  if (/Redmi|M2\d{3}|2\d{7}[A-Z]/i.test(ua)) return 'Redmi Phone';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/Android/i.test(ua)) return kind === 'phone' ? 'Android Phone' : 'Android Device';
  if (/Windows/i.test(ua)) return 'Windows Laptop';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac Laptop';
  if (/Linux/i.test(ua)) return 'Linux Laptop';
  return kind === 'phone' ? 'Owner Phone' : 'Owner Laptop';
}
