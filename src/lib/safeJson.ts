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

function redactSensitivePreview(raw: string, maxLen = 600): string {
  const redacted = raw
    .replace(/("(?:token|manageToken|pin|confirmPin|currentPin|newPin)"\s*:\s*")([^"]*)(")/gi, '$1[REDACTED]$3')
    .replace(/("(?:pin|confirmPin|currentPin|newPin)"\s*:\s*)(\d+)/gi, '$1"[REDACTED]"');
  if (redacted.length <= maxLen) return redacted;
  return `${redacted.slice(0, maxLen)}… [truncated, ${raw.length} chars total]`;
}

export interface SafeJsonParseResult<T> {
  ok: boolean;
  data: T;
  error?: string;
  source: string;
}

export function safeJsonParseWithError<T>(
  raw: string | null | undefined,
  fallback: T,
  source = 'unknown'
): SafeJsonParseResult<T> {
  if (typeof raw !== 'string') {
    return { ok: true, data: fallback, source };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    console.warn(`[KMTC JSON Parse] Empty input before parse`, { source, length: raw.length });
    return {
      ok: false,
      data: fallback,
      error: `Empty JSON input in ${source} (received ${raw.length} whitespace/empty chars).`,
      source,
    };
  }
  console.info(`[KMTC JSON Parse] Before parse`, {
    source,
    length: trimmed.length,
    rawPreview: redactSensitivePreview(trimmed),
  });
  try {
    const parsed = JSON.parse(trimmed);
    return {
      ok: true,
      data: parsed === null || parsed === undefined ? fallback : (parsed as T),
      source,
    };
  } catch (err) {
    const realErr = err instanceof Error ? err.message : String(err);
    console.error(`[KMTC JSON Parse] Failed`, {
      source,
      error: realErr,
      rawPreview: redactSensitivePreview(trimmed),
    });
    return {
      ok: false,
      data: fallback,
      error: `JSON parse failed in ${source}: ${realErr}. Raw preview: ${redactSensitivePreview(trimmed, 160)}`,
      source,
    };
  }
}

export function safeJsonParse<T>(
  raw: string | null | undefined,
  fallback: T,
  source = 'unknown'
): T {
  return safeJsonParseWithError(raw, fallback, source).data;
}

export function safeStorageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const val = window.localStorage.getItem(key);
    return typeof val === 'string' && val.length > 0 ? val : null;
  } catch (err) {
    console.error(`[KMTC Storage] Read failed`, {
      key,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export function safeStorageSet(key: string, value: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.error(`[KMTC Storage] Write failed`, {
      key,
      length: value.length,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export function safeStorageRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch (err) {
    console.error(`[KMTC Storage] Remove failed`, {
      key,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export interface SafeFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
  rawPreview?: string;
}

function extractErrorMessage(
  parsed: unknown,
  rawText: string,
  status: number,
  url: string,
  caller: string,
  contentType: string,
  parseError?: string
): string {
  if (parsed && typeof parsed === 'object') {
    const maybeErr = (parsed as { error?: unknown; message?: unknown }).error;
    if (typeof maybeErr === 'string' && maybeErr.trim()) return maybeErr.trim();
    const maybeMsg = (parsed as { message?: unknown }).message;
    if (typeof maybeMsg === 'string' && maybeMsg.trim()) return maybeMsg.trim();
  }
  const compact = rawText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const ctx = `${caller} → ${url} (HTTP ${status}, content-type: ${contentType || 'none'})`;
  if (!compact) {
    if (status === 401) return `Session expired [${ctx}]. Please sign in with your owner email and 4-digit PIN.`;
    if (status === 403) return `Access denied [${ctx}]. Only the authorized owner account can use this action.`;
    if (status === 404) return `Endpoint not found [${ctx}].`;
    if (status >= 500) return `Server returned an empty body [${ctx}].`;
    return `Empty response body received [${ctx}].`;
  }
  if (/^\s*<!doctype|\s*<html/i.test(rawText)) {
    return `Expected JSON but received HTML [${ctx}]: "${compact.slice(0, 140)}". The backend API route may be unavailable or intercepted by cached HTML/static hosting.`;
  }
  if (parseError) {
    return `Invalid JSON [${ctx}]: ${parseError}. Raw: "${redactSensitivePreview(compact, 160)}"`;
  }
  return `[${ctx}] ${redactSensitivePreview(compact, 220)}`;
}

export async function safeFetchJson<T = Record<string, unknown>>(
  url: string,
  init: RequestInit = {},
  caller = 'safeFetchJson'
): Promise<SafeFetchResult<T>> {
  const method = (init.method || 'GET').toUpperCase();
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
  } catch (err) {
    const netErr = err instanceof Error ? err.message : String(err);
    console.error(`[KMTC Fetch Parse] Network failure`, { caller, method, url, error: netErr });
    return {
      ok: false,
      status: 0,
      data: null,
      error: `Network error in ${caller} → ${method} ${url}: ${netErr}`,
    };
  }

  const contentType = response.headers.get('content-type') || '';
  let rawText = '';
  try {
    rawText = await response.text();
  } catch (err) {
    const readErr = err instanceof Error ? err.message : String(err);
    console.error(`[KMTC Fetch Parse] Body read failure`, {
      caller,
      method,
      url,
      status: response.status,
      contentType,
      error: readErr,
    });
    return {
      ok: false,
      status: response.status,
      data: null,
      error: `Failed to read response body in ${caller} → ${url} (HTTP ${response.status}): ${readErr}`,
    };
  }

  const rawPreview = redactSensitivePreview(rawText);
  // Log exact caller, URL, status, content-type, and raw response text BEFORE parsing
  console.info(`[KMTC Fetch Parse] Before parse`, {
    caller,
    method,
    url,
    status: response.status,
    contentType,
    length: rawText.length,
    rawPreview,
  });

  const trimmed = rawText.trim();
  if (!trimmed) {
    const emptyErr = `Empty response body received [${caller} → ${url} (HTTP ${response.status}, content-type: ${contentType || 'none'})].`;
    console.error(`[KMTC Fetch Parse] Empty response`, { caller, method, url, status: response.status, contentType });
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data: null,
        error: extractErrorMessage(null, '', response.status, url, caller, contentType),
        rawPreview: '',
      };
    }
    return {
      ok: false,
      status: response.status,
      data: null,
      error: emptyErr,
      rawPreview: '',
    };
  }

  const looksLikeHtml = /^\s*<!doctype|\s*<html/i.test(trimmed);
  let parsed: T | null = null;
  let parseError: string | undefined;

  if (!looksLikeHtml) {
    try {
      parsed = JSON.parse(trimmed) as T;
    } catch (err) {
      parseError = err instanceof Error ? err.message : String(err);
      console.error(`[KMTC Fetch Parse] JSON.parse failed`, {
        caller,
        method,
        url,
        status: response.status,
        contentType,
        error: parseError,
        rawPreview,
      });
      parsed = null;
    }
  } else {
    parseError = 'Response is HTML instead of JSON';
    console.error(`[KMTC Fetch Parse] HTML received instead of JSON`, {
      caller,
      method,
      url,
      status: response.status,
      contentType,
      rawPreview,
    });
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      data: parsed,
      error: extractErrorMessage(parsed, trimmed, response.status, url, caller, contentType, parseError),
      rawPreview,
    };
  }

  if (parsed === null) {
    return {
      ok: false,
      status: response.status,
      data: null,
      error: extractErrorMessage(null, trimmed, response.status, url, caller, contentType, parseError),
      rawPreview,
    };
  }

  return {
    ok: true,
    status: response.status,
    data: parsed,
    rawPreview,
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
