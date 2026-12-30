// Shared Cloudflare Pages Functions helper for KMTC DocFix.
// Uses pure Web Crypto API + Cloudflare KV (optional DOCFIX_AUTH_KV binding) + fetch.
// ZERO Node-only dependencies so it runs cleanly on Cloudflare Pages & Workers edge runtime.

export interface KVNamespaceLike {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface CfEnv {
  DOCFIX_AUTH_KV?: KVNamespaceLike;
  GEMINI_API_KEY?: string;
  GOOGLE_MAPS_API_KEY?: string;
  OWNER_PIN?: string;
  SESSION_SECRET?: string;
}

export interface PagesContext {
  request: Request;
  env: CfEnv;
}

export const OWNER_NAME = 'Philip Otsoha';
export const ALLOWED_EMAILS = new Set([
  'otsohaphilip@gmail.com',
  'scanfordzion@gmail.com',
]);
export const MAX_TOTAL_DEVICES = 3;
export const MAX_PHONES = 2;
export const MAX_LAPTOPS = 1;
export const SESSION_TTL_SEC = 24 * 60 * 60; // 24 hours
export const MANAGE_TOKEN_TTL_SEC = 5 * 60; // 5 minutes
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_SEC = 60;
const AUTH_KV_KEY = 'kmtc_owner_auth_v1';
const LOCK_KV_PREFIX = 'kmtc_lock_v1:';
const SECRET_KV_KEY = 'kmtc_session_secret_v1';

export type DeviceKind = 'phone' | 'laptop';

export interface RegisteredDevice {
  deviceId: string;
  kind: DeviceKind;
  label: string;
  email: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface StoredPinHash {
  salt: string;
  hash: string;
  updatedAt: string;
  algo: 'pbkdf2-sha256';
  iterations: number;
}

export interface AuthStore {
  pin: StoredPinHash | null;
  devices: RegisteredDevice[];
}

export interface SessionPayload {
  email: string;
  deviceId: string;
  scope: 'full' | 'device-manage';
  exp: number; // epoch seconds
  pinVer: string;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function base64UrlEncode(input: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < input.length; i++) bin += String.fromCharCode(input[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Uint8Array {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function redactPreview(raw: string, maxLen = 400): string {
  const redacted = raw.replace(
    /("(?:salt|hash|token|manageToken|pin|confirmPin|currentPin|newPin)"\s*:\s*")([^"]*)(")/gi,
    '$1[REDACTED]$3'
  );
  return redacted.length <= maxLen ? redacted : `${redacted.slice(0, maxLen)}…`;
}

export async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
  source: string
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let raw = '';
  try {
    raw = await request.text();
  } catch (err) {
    return {
      ok: false,
      response: jsonResponse(
        { error: `Failed to read request body in ${source}: ${err instanceof Error ? err.message : String(err)}` },
        400
      ),
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, data: {} as T };
  }
  try {
    return { ok: true, data: JSON.parse(trimmed) as T };
  } catch (err) {
    console.error('[KMTC CF JSON] Body parse failed', {
      source,
      error: err instanceof Error ? err.message : String(err),
      rawPreview: redactPreview(trimmed),
    });
    return {
      ok: false,
      response: jsonResponse(
        { error: `Invalid JSON sent to ${source}: ${err instanceof Error ? err.message : String(err)}` },
        400
      ),
    };
  }
}

export function safeParseModelJson<T>(raw: string | undefined, fallback: T, source: string): T {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    console.warn('[KMTC CF Model JSON] Empty output', { source });
    return fallback;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch (err) {
    const firstErr = err instanceof Error ? err.message : String(err);
    const stripped = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    try {
      return JSON.parse(stripped) as T;
    } catch (err2) {
      console.error('[KMTC CF Model JSON] Parse failed', {
        source,
        firstErr,
        secondErr: err2 instanceof Error ? err2.message : String(err2),
        rawPreview: redactPreview(trimmed),
      });
      return fallback;
    }
  }
}

export function normalizeEmail(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export function isValidDeviceKind(raw: unknown): raw is DeviceKind {
  return raw === 'phone' || raw === 'laptop';
}

export function isValidDeviceId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(raw);
}

export function sanitizeLabel(raw: unknown, kind: DeviceKind): string {
  const cleaned = String(raw ?? '')
    .replace(/[<>&"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return cleaned || (kind === 'phone' ? 'Owner Phone' : 'Owner Laptop');
}

export function getEnvOwnerPin(env: CfEnv): string | null {
  const raw = String(env.OWNER_PIN ?? '').trim();
  return isValidPinFormat(raw) ? raw : null;
}

export async function hashPin(pin: string): Promise<StoredPinHash> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 100000;
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    key,
    256
  );
  return {
    salt: bytesToHex(saltBytes),
    hash: bytesToHex(new Uint8Array(bits)),
    updatedAt: new Date().toISOString(),
    algo: 'pbkdf2-sha256',
    iterations,
  };
}

export async function verifyStoredPin(pin: string, stored: StoredPinHash): Promise<boolean> {
  try {
    const saltBytes = hexToBytes(stored.salt);
    const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes, iterations: stored.iterations || 100000, hash: 'SHA-256' },
      key,
      256
    );
    return timingSafeEqualStr(bytesToHex(new Uint8Array(bits)), stored.hash);
  } catch {
    return false;
  }
}

export async function verifyOwnerPin(pin: string, env: CfEnv, store: AuthStore): Promise<boolean> {
  const envPin = getEnvOwnerPin(env);
  if (envPin) {
    return timingSafeEqualStr(pin, envPin);
  }
  if (!store.pin) return false;
  return verifyStoredPin(pin, store.pin);
}

export function isPinConfigured(env: CfEnv, store: AuthStore): boolean {
  return Boolean(getEnvOwnerPin(env) || store.pin);
}

export function getPinVersion(env: CfEnv, store: AuthStore): string {
  const envPin = getEnvOwnerPin(env);
  if (envPin) return 'env';
  return store.pin?.updatedAt || 'none';
}

export async function loadAuthStore(env: CfEnv): Promise<AuthStore> {
  if (!env.DOCFIX_AUTH_KV) {
    return { pin: null, devices: [] };
  }
  try {
    const raw = (await env.DOCFIX_AUTH_KV.get(AUTH_KV_KEY, 'text')) as string | null;
    if (!raw || !raw.trim()) return { pin: null, devices: [] };
    const parsed = JSON.parse(raw) as Partial<AuthStore>;
    const devices = Array.isArray(parsed.devices)
      ? parsed.devices.filter(
          (d): d is RegisteredDevice =>
            Boolean(d) &&
            typeof d.deviceId === 'string' &&
            (d.kind === 'phone' || d.kind === 'laptop') &&
            typeof d.label === 'string'
        )
      : [];
    const pin =
      parsed.pin && typeof parsed.pin.salt === 'string' && typeof parsed.pin.hash === 'string'
        ? parsed.pin
        : null;
    return { pin, devices };
  } catch (err) {
    console.error('[KMTC CF KV] loadAuthStore failed', err instanceof Error ? err.message : String(err));
    return { pin: null, devices: [] };
  }
}

export async function saveAuthStore(env: CfEnv, store: AuthStore): Promise<boolean> {
  if (!env.DOCFIX_AUTH_KV) return false;
  await env.DOCFIX_AUTH_KV.put(AUTH_KV_KEY, JSON.stringify(store));
  return true;
}

export function getDeviceLimitsSummary(devices: RegisteredDevice[]) {
  const phones = devices.filter((d) => d.kind === 'phone').length;
  const laptops = devices.filter((d) => d.kind === 'laptop').length;
  return {
    total: devices.length,
    maxTotal: MAX_TOTAL_DEVICES,
    phones,
    maxPhones: MAX_PHONES,
    laptops,
    maxLaptops: MAX_LAPTOPS,
  };
}

async function getSigningSecret(env: CfEnv): Promise<string | null> {
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim().length >= 16) {
    return env.SESSION_SECRET.trim();
  }
  const envPin = getEnvOwnerPin(env);
  if (env.DOCFIX_AUTH_KV) {
    const existing = (await env.DOCFIX_AUTH_KV.get(SECRET_KV_KEY, 'text')) as string | null;
    if (existing && existing.length >= 32) return existing;
    const generated = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
    await env.DOCFIX_AUTH_KV.put(SECRET_KV_KEY, generated);
    return generated;
  }
  if (envPin) {
    // Derive deterministic HMAC key from OWNER_PIN + constant salt when KV is not bound yet
    const bits = await crypto.subtle.digest('SHA-256', enc.encode(`kmtc-docfix-cf-session:${envPin}`));
    return bytesToHex(new Uint8Array(bits));
  }
  return null;
}

async function hmacSign(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return base64UrlEncode(new Uint8Array(sig));
}

export async function createSignedSession(
  env: CfEnv,
  email: string,
  deviceId: string,
  scope: 'full' | 'device-manage',
  pinVer: string
): Promise<string | null> {
  const secret = await getSigningSecret(env);
  if (!secret) return null;
  const ttl = scope === 'full' ? SESSION_TTL_SEC : MANAGE_TOKEN_TTL_SEC;
  const payload: SessionPayload = {
    email,
    deviceId,
    scope,
    exp: Math.floor(Date.now() / 1000) + ttl,
    pinVer,
  };
  const body = base64UrlEncode(enc.encode(JSON.stringify(payload)));
  const sig = await hmacSign(body, secret);
  return `v1.${body}.${sig}`;
}

export function extractBearer(request: Request): string | null {
  const header = request.headers.get('Authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function verifySessionFromRequest(
  request: Request,
  env: CfEnv,
  allowManageScope = false
): Promise<SessionPayload | null> {
  const token = extractBearer(request);
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const secret = await getSigningSecret(env);
  if (!secret) return null;
  const expectedSig = await hmacSign(parts[1], secret);
  if (!timingSafeEqualStr(parts[2], expectedSig)) return null;

  let payload: SessionPayload;
  try {
    payload = JSON.parse(dec.decode(base64UrlDecode(parts[1]))) as SessionPayload;
  } catch {
    return null;
  }
  if (!payload || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  if (!ALLOWED_EMAILS.has(normalizeEmail(payload.email))) return null;
  if (!allowManageScope && payload.scope !== 'full') return null;

  // Verify PIN version & device slot against KV when KV is bound
  if (env.DOCFIX_AUTH_KV) {
    const store = await loadAuthStore(env);
    if (payload.pinVer !== getPinVersion(env, store)) return null;
    if (payload.scope === 'full' && !store.devices.some((d) => d.deviceId === payload.deviceId)) {
      return null;
    }
  }
  return payload;
}

export async function requireOwnerSession(
  request: Request,
  env: CfEnv
): Promise<{ ok: true; session: SessionPayload } | { ok: false; response: Response }> {
  const sess = await verifySessionFromRequest(request, env, false);
  if (!sess) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'Owner sign-in required. Please sign in with an authorized email and your 4-digit PIN.' },
        401
      ),
    };
  }
  return { ok: true, session: sess };
}

interface LockState {
  count: number;
  lockedUntil: number;
}

export function getClientKey(request: Request): string {
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  return ip.slice(0, 64);
}

export async function checkLockout(env: CfEnv, key: string): Promise<number> {
  if (!env.DOCFIX_AUTH_KV) return 0;
  try {
    const raw = (await env.DOCFIX_AUTH_KV.get(`${LOCK_KV_PREFIX}${key}`, 'text')) as string | null;
    if (!raw) return 0;
    const state = JSON.parse(raw) as LockState;
    const now = Date.now();
    if (state.lockedUntil > now) return Math.ceil((state.lockedUntil - now) / 1000);
    return 0;
  } catch {
    return 0;
  }
}

export async function recordFailure(env: CfEnv, key: string): Promise<number> {
  if (!env.DOCFIX_AUTH_KV) return 0;
  try {
    const raw = (await env.DOCFIX_AUTH_KV.get(`${LOCK_KV_PREFIX}${key}`, 'text')) as string | null;
    let state: LockState = raw ? (JSON.parse(raw) as LockState) : { count: 0, lockedUntil: 0 };
    if (state.lockedUntil && state.lockedUntil < Date.now()) {
      state = { count: 0, lockedUntil: 0 };
    }
    state.count += 1;
    let waitSec = 0;
    if (state.count >= MAX_FAILED_ATTEMPTS) {
      state.lockedUntil = Date.now() + LOCKOUT_SEC * 1000;
      state.count = 0;
      waitSec = LOCKOUT_SEC;
    }
    await env.DOCFIX_AUTH_KV.put(`${LOCK_KV_PREFIX}${key}`, JSON.stringify(state), {
      expirationTtl: 180,
    });
    return waitSec;
  } catch {
    return 0;
  }
}

export async function clearFailures(env: CfEnv, key: string): Promise<void> {
  if (!env.DOCFIX_AUTH_KV) return;
  try {
    await env.DOCFIX_AUTH_KV.delete(`${LOCK_KV_PREFIX}${key}`);
  } catch {
    // ignore
  }
}

// ============================================================
// GEMINI INTERACTIONS API (Pure fetch for Cloudflare Workers)
// ============================================================
export const ALLOWED_MEDIA_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export const KMTC_SYSTEM_RULES = `You are DocFix, an academic research formatting and auditing assistant built strictly for Kenya Medical Training College (KMTC) students following KMTC/QP-04/PRD/GUD (May 2024).

CRITICAL RULES:
1. Institution name is ALWAYS "Kenya Medical Training College". Never insert or suggest inserting the KMTC logo on cover pages or anywhere in the document.
2. NEVER assume, invent, or hardcode any course, department, cadre, campus, student name, admission number, or sample facility (never default to Clinical Medicine, Nursing, clinician, or nurse unless explicitly given in the user's metadata or uploaded document). If a metadata field is empty or unknown, keep it as [VERIFY: field_name].
3. Use British English spelling (e.g., fulfilment, analyse, centre, organisation, programme, behaviour, utilisation, paediatric, haemodialysis).
4. Formatting rules: A4 paper; Left margin 40mm (1.5 in), Top/Right/Bottom 25mm (1 in); Times New Roman 11 or 12pt black; double-spaced body; single-spaced Cover page, Abstract block, and References; APA 7th alphabetical references with hanging indent; cover page unnumbered; preliminaries lowercase Roman (i, ii, iii...); Chapter One to Appendices Arabic (1, 2, 3...) bottom-centre.
5. Structure, Length & Tense rules:
   - Proposal (<=15 pages, <=4,500 words excl. refs): Cover, Declaration (with supervisors & copyright), TOC, Abbreviations (A-Z), Definition of Terms (A-Z), Abstract (<=350 words, single-spaced unparagraphed block, 3-8 keywords, future tense), Chapters I-III (future tense), References, Appendices.
   - Dissertation (<=30 pages, <=9,000 words excl. refs): Cover, Declaration, Dedication (<=25 words), Acknowledgement (<=200 words), TOC, List of Tables, List of Figures, Abbreviations, Definition of Terms, Abstract (past tense with findings/conclusions/recommendations), Chapters I-III (past tense), Chapter IV (Results, >=5 tables & graphs), Chapter V (Discussion, Conclusions & Recommendations), References, Appendices.
   - Case Study (<=30 pages, <=9,000 words excl. refs): Same prelims as Dissertation; Chapters I-II (past tense), Chapter III (Case Report), Chapter IV (Discussion), Chapter V (Conclusions & Recommendations), References, Appendices.
   - Chapter 1 Background <=1.5 pages; Statement of the Problem <=0.5 page and MUST include supporting evidence/statistics (cite [VERIFY: local statistic] if exact site figures are unknown — never invent fabricated data!).
   - Chapter 2 Literature Review: >=5 pages Diploma / >=7 pages Higher Diploma (<=10 pages checklist).
6. Citations & Plagiarism rules:
   - Include consistent APA in-text citations (Author, Year) matching the Reference list.
   - Target at least 10 real, verifiable, existent APA references stripped of UI tags or junk lines. NEVER invent fake authors, titles, or DOIs — flag uncertain citations with [VERIFY: citation].
   - Note that KMTC May 2024 enforces a <=10% plagiarism similarity ceiling.
7. Every numbered subsection MUST contain real, continuous prose (no empty stacked headings). Respect the student's locked sample size n across Chapter 3, Questionnaire notes, and Chapters 4–5.`;

export function formatMetadataContext(metadata: Record<string, unknown> | undefined): string {
  if (!metadata || typeof metadata !== 'object') return 'No metadata provided.';
  const fields = [
    ['institution', 'Kenya Medical Training College'],
    ['studyType', metadata.studyType],
    ['exactTitle', metadata.exactTitle],
    ['studentName', metadata.studentName],
    ['admissionNumber', metadata.admissionNumber],
    ['campus', metadata.campus],
    ['department', metadata.department],
    ['programmeFullName', metadata.programmeFullName],
    ['awardLevel', metadata.awardLevel],
    ['cadreTerm', metadata.cadreTerm],
    ['studySite', metadata.studySite],
    ['sampleSizeFormula', metadata.sampleSizeFormula],
    ['targetPopulationN', metadata.targetPopulationN],
    ['calculatedSampleN', metadata.calculatedSampleN],
    ['manualSampleOverride', metadata.manualSampleOverride],
    ['objectiveCount', metadata.objectiveCount],
  ];
  return fields
    .map(([k, v]) => `${k}: ${v !== undefined && v !== null && String(v).trim() ? String(v).trim() : `[VERIFY: ${k}]`}`)
    .join('\n');
}

interface GeminiInteractionPayload {
  model: string;
  system_instruction: string;
  input: unknown;
  generation_config?: Record<string, unknown>;
  response_format?: Record<string, unknown>;
  store: false;
}

function extractOutputTextFromInteraction(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as {
    output_text?: unknown;
    outputs?: Array<{ type?: string; text?: string; content?: Array<{ type?: string; text?: string }> }>;
  };
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  if (Array.isArray(obj.outputs)) {
    const parts: string[] = [];
    for (const out of obj.outputs) {
      if (typeof out?.text === 'string') parts.push(out.text);
      if (Array.isArray(out?.content)) {
        for (const c of out.content) {
          if (typeof c?.text === 'string') parts.push(c.text);
        }
      }
    }
    return parts.join('\n').trim();
  }
  return '';
}

export async function callGeminiInteraction(
  env: CfEnv,
  payload: GeminiInteractionPayload,
  source: string
): Promise<{ ok: true; text: string } | { ok: false; response: Response }> {
  const apiKey = String(env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'GEMINI_API_KEY is not configured in Cloudflare Pages environment variables. Local parsing, editing, and Word export remain available.' },
        503
      ),
    };
  }

  let res: Response;
  try {
    res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error('[KMTC CF Gemini] Network error', { source, error: err instanceof Error ? err.message : String(err) });
    return {
      ok: false,
      response: jsonResponse({ error: 'Unable to reach Gemini API from Cloudflare edge.' }, 502),
    };
  }

  const raw = await res.text();
  if (!res.ok) {
    console.error('[KMTC CF Gemini] API error', {
      source,
      status: res.status,
      rawPreview: redactPreview(raw),
    });
    if (res.status === 403 || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        response: jsonResponse({ error: 'The API key was rejected. Verify GEMINI_API_KEY in Cloudflare Pages Secrets.' }, 403),
      };
    }
    if (res.status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Rate limit reached. Please wait a moment and try again.' }, 429),
      };
    }
    return {
      ok: false,
      response: jsonResponse({ error: `Gemini API returned HTTP ${res.status} in ${source}.` }, 502),
    };
  }

  try {
    const parsed = JSON.parse(raw);
    const text = extractOutputTextFromInteraction(parsed);
    if (!text) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Empty response received from Gemini.' }, 502),
      };
    }
    return { ok: true, text };
  } catch (err) {
    console.error('[KMTC CF Gemini] JSON parse error', {
      source,
      error: err instanceof Error ? err.message : String(err),
      rawPreview: redactPreview(raw),
    });
    return {
      ok: false,
      response: jsonResponse({ error: `Unreadable JSON from Gemini in ${source}.` }, 502),
    };
  }
}
