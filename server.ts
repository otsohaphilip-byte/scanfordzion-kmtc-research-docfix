import express, { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '25mb' }));
app.use((err: Error & { status?: number; type?: string }, req: Request, res: Response, next: NextFunction) => {
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    console.error('[KMTC Server JSON] Request body parse failed', {
      method: req.method,
      url: req.originalUrl,
      error: err.message,
    });
    return res.status(400).json({
      error: `Invalid JSON request body sent to ${req.originalUrl}: ${err.message}`,
    });
  }
  return next(err);
});

// ============================================================
// OWNER-ONLY ACCESS CONTROL (Philip Otsoha)
// Exact email allowlist + 4-digit scrypt-hashed PIN + device cap
// Limits: max 3 registered devices total (<= 2 phones, <= 1 laptop)
// ============================================================
const OWNER_NAME = 'Philip Otsoha';
const ALLOWED_EMAILS = new Set([
  'otsohaphilip@gmail.com',
  'scanfordzion@gmail.com',
]);
const MAX_TOTAL_DEVICES = 3;
const MAX_PHONES = 2;
const MAX_LAPTOPS = 1;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MANAGE_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes for device revoke after 409
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000; // 60 seconds cooldown on brute force

type DeviceKind = 'phone' | 'laptop';

interface RegisteredDevice {
  deviceId: string;
  kind: DeviceKind;
  label: string;
  email: string;
  createdAt: string;
  lastSeenAt: string;
}

interface StoredPinHash {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface AuthStore {
  pin: StoredPinHash | null;
  devices: RegisteredDevice[];
}

interface ActiveSession {
  tokenHash: string;
  email: string;
  deviceId: string;
  scope: 'full' | 'device-manage';
  expiresAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.resolve(DATA_DIR, 'owner-auth.json');

// Verify resolved path stays strictly inside DATA_DIR
function ensureAuthFilePath(): string {
  if (!AUTH_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid auth storage path.');
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  return AUTH_FILE;
}

function redactServerPreview(raw: string, maxLen = 600): string {
  const redacted = raw.replace(
    /("(?:salt|hash|token|manageToken|pin)"\s*:\s*")([^"]*)(")/gi,
    '$1[REDACTED]$3'
  );
  if (redacted.length <= maxLen) return redacted;
  return `${redacted.slice(0, maxLen)}… [truncated, ${raw.length} chars total]`;
}

function safeParseServerJson<T>(raw: string, fallback: T, source: string): T {
  const trimmed = raw.trim();
  if (!trimmed) {
    console.warn('[KMTC Server JSON] Empty input before parse', { source, length: raw.length });
    return fallback;
  }
  console.info('[KMTC Server JSON] Before parse', {
    source,
    length: trimmed.length,
    rawPreview: redactServerPreview(trimmed),
  });
  try {
    return JSON.parse(trimmed) as T;
  } catch (err) {
    console.error('[KMTC Server JSON] Parse failed', {
      source,
      error: err instanceof Error ? err.message : String(err),
      rawPreview: redactServerPreview(trimmed),
    });
    return fallback;
  }
}

function loadAuthStore(): AuthStore {
  try {
    const filePath = ensureAuthFilePath();
    if (!fs.existsSync(filePath)) {
      return { pin: null, devices: [] };
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (!raw.trim()) {
      console.warn('[KMTC Server JSON] Empty auth file', { source: 'loadAuthStore(data/owner-auth.json)' });
      return { pin: null, devices: [] };
    }
    const parsed = safeParseServerJson<Partial<AuthStore>>(
      raw,
      {},
      'loadAuthStore(data/owner-auth.json)'
    );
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
      parsed.pin &&
      typeof parsed.pin.salt === 'string' &&
      typeof parsed.pin.hash === 'string'
        ? parsed.pin
        : null;
    return { pin, devices };
  } catch (err) {
    console.error('[KMTC Server JSON] loadAuthStore failed', {
      source: 'loadAuthStore(data/owner-auth.json)',
      error: err instanceof Error ? err.message : String(err),
    });
    return { pin: null, devices: [] };
  }
}

function saveAuthStore(store: AuthStore): void {
  const filePath = ensureAuthFilePath();
  const tmpPath = path.resolve(DATA_DIR, `owner-auth.${crypto.randomBytes(6).toString('hex')}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp path.');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function normalizeEmail(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase();
}

function isValidPinFormat(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}$/.test(raw);
}

function isValidDeviceId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(raw);
}

function isValidDeviceKind(raw: unknown): raw is DeviceKind {
  return raw === 'phone' || raw === 'laptop';
}

function sanitizeLabel(raw: unknown, kind: DeviceKind): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t<>]/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || (kind === 'phone' ? 'Owner Phone' : 'Owner Laptop');
}

function hashPin(pin: string): StoredPinHash {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return { salt, hash: derived, updatedAt: new Date().toISOString() };
}

function verifyPinHash(pin: string, stored: StoredPinHash): boolean {
  try {
    const derived = crypto.scryptSync(pin, stored.salt, 64);
    const expected = Buffer.from(stored.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getEnvOwnerPin(): string | null {
  const val = process.env.OWNER_PIN?.trim() ?? '';
  return isValidPinFormat(val) ? val : null;
}

function isPinConfigured(store: AuthStore): boolean {
  return Boolean(getEnvOwnerPin() || store.pin);
}

function verifyOwnerPin(pin: string, store: AuthStore): boolean {
  const envPin = getEnvOwnerPin();
  if (envPin) {
    // Compare in constant time using sha256 digests so buffer lengths always match
    const a = crypto.createHash('sha256').update(pin).digest();
    const b = crypto.createHash('sha256').update(envPin).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (!store.pin) return false;
  return verifyPinHash(pin, store.pin);
}

// In-memory session map keyed by SHA-256 hash of bearer token
const sessions = new Map<string, ActiveSession>();

// Brute-force attempt tracker (per IP + global guard for 4-digit PIN)
const failedAttempts = new Map<string, { count: number; lockedUntil: number }>();

function getClientKey(req: Request): string {
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || 'local';
  return ip.slice(0, 64);
}

function checkLockout(key: string): number {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry) return 0;
  if (entry.lockedUntil > now) return Math.ceil((entry.lockedUntil - now) / 1000);
  if (entry.lockedUntil && entry.lockedUntil <= now) {
    failedAttempts.delete(key);
  }
  return 0;
}

function recordFailure(key: string): number {
  const now = Date.now();
  const prev = failedAttempts.get(key) || { count: 0, lockedUntil: 0 };
  const count = prev.count + 1;
  if (count >= MAX_FAILED_ATTEMPTS) {
    failedAttempts.set(key, { count: 0, lockedUntil: now + LOCKOUT_MS });
    return Math.ceil(LOCKOUT_MS / 1000);
  }
  failedAttempts.set(key, { count, lockedUntil: 0 });
  return 0;
}

function clearFailures(key: string): void {
  failedAttempts.delete(key);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createSession(email: string, deviceId: string, scope: 'full' | 'device-manage'): string {
  const now = Date.now();
  // Prune expired sessions opportunistically
  for (const [k, s] of sessions.entries()) {
    if (s.expiresAt <= now) sessions.delete(k);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  sessions.set(tokenHash, {
    tokenHash,
    email,
    deviceId,
    scope,
    expiresAt: now + (scope === 'full' ? SESSION_TTL_MS : MANAGE_TOKEN_TTL_MS),
  });
  return token;
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const tok = header.slice(7).trim();
  return tok.length >= 16 ? tok : null;
}

function getSessionFromReq(req: Request, allowManageScope = false): ActiveSession | null {
  const token = extractBearer(req);
  if (!token) return null;
  const sess = sessions.get(hashToken(token));
  if (!sess) return null;
  if (sess.expiresAt <= Date.now()) {
    sessions.delete(sess.tokenHash);
    return null;
  }
  if (!allowManageScope && sess.scope !== 'full') return null;
  if (sess.scope === 'full') {
    const store = loadAuthStore();
    if (!store.devices.some((d) => d.deviceId === sess.deviceId)) {
      sessions.delete(sess.tokenHash);
      return null;
    }
  }
  return sess;
}

function invalidateDeviceSessions(deviceId: string): void {
  for (const [k, s] of sessions.entries()) {
    if (s.deviceId === deviceId) sessions.delete(k);
  }
}

function getDeviceLimitsSummary(devices: RegisteredDevice[]) {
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

function requireOwnerSession(req: Request, res: Response, next: NextFunction) {
  const sess = getSessionFromReq(req, false);
  if (!sess) {
    return res.status(401).json({
      error: 'Owner sign-in required. Please sign in with an authorized email and your 4-digit PIN.',
    });
  }
  (req as Request & { ownerSession?: ActiveSession }).ownerSession = sess;
  return next();
}

// ---------- AUTH ROUTES ----------
app.get('/api/auth/status', (req: Request, res: Response) => {
  const store = loadAuthStore();
  const sess = getSessionFromReq(req, false);
  const envOverride = Boolean(getEnvOwnerPin());
  return res.json({
    ownerName: OWNER_NAME,
    pinConfigured: isPinConfigured(store),
    envPinActive: envOverride,
    authenticated: Boolean(sess),
    email: sess?.email ?? null,
    deviceId: sess?.deviceId ?? null,
    limits: getDeviceLimitsSummary(store.devices),
  });
});

app.post('/api/auth/setup-pin', (req: Request, res: Response) => {
  const store = loadAuthStore();
  if (getEnvOwnerPin()) {
    return res.status(403).json({
      error: 'Owner PIN is managed by server configuration (OWNER_PIN). Please sign in directly.',
    });
  }
  if (store.pin) {
    return res.status(409).json({
      error: 'Owner PIN has already been set. Please sign in with your 4-digit PIN.',
    });
  }

  const email = normalizeEmail(req.body?.email);
  if (!ALLOWED_EMAILS.has(email)) {
    return res.status(403).json({
      error: 'Unauthorized email address. Only Philip Otsoha’s authorized owner accounts may set up KMTC DocFix.',
    });
  }

  const pin = String(req.body?.pin ?? '').trim();
  const confirmPin = String(req.body?.confirmPin ?? '').trim();
  if (!isValidPinFormat(pin)) {
    return res.status(400).json({ error: 'PIN must be exactly 4 numeric digits (0–9).' });
  }
  if (pin !== confirmPin) {
    return res.status(400).json({ error: 'The two 4-digit PIN entries do not match.' });
  }

  const deviceId = isValidDeviceId(req.body?.deviceId)
    ? req.body.deviceId
    : `dev_${crypto.randomUUID()}`;
  const kind: DeviceKind = isValidDeviceKind(req.body?.deviceKind) ? req.body.deviceKind : 'laptop';
  const label = sanitizeLabel(req.body?.deviceLabel, kind);

  const nowIso = new Date().toISOString();
  store.pin = hashPin(pin);
  store.devices = [
    {
      deviceId,
      kind,
      label,
      email,
      createdAt: nowIso,
      lastSeenAt: nowIso,
    },
  ];
  saveAuthStore(store);

  const token = createSession(email, deviceId, 'full');
  return res.json({
    token,
    ownerName: OWNER_NAME,
    email,
    deviceId,
    devices: store.devices,
    limits: getDeviceLimitsSummary(store.devices),
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  const waitSec = checkLockout(clientKey);
  const globalWaitSec = checkLockout('__global__');
  if (waitSec > 0 || globalWaitSec > 0) {
    return res.status(429).json({
      error: `Too many incorrect PIN attempts. Please wait ${Math.max(waitSec, globalWaitSec)} seconds and try again.`,
    });
  }

  const store = loadAuthStore();
  if (!isPinConfigured(store)) {
    return res.status(409).json({
      code: 'PIN_SETUP_REQUIRED',
      error: 'First-time setup required. Create your 4-digit owner PIN to lock KMTC DocFix.',
    });
  }

  const email = normalizeEmail(req.body?.email);
  if (!ALLOWED_EMAILS.has(email)) {
    return res.status(403).json({
      code: 'UNAUTHORIZED_EMAIL',
      error: 'Unauthorized email address. Access to KMTC DocFix is strictly restricted to Philip Otsoha’s approved owner emails.',
    });
  }

  const pin = String(req.body?.pin ?? '').trim();
  if (!isValidPinFormat(pin)) {
    return res.status(400).json({ error: 'Enter your 4-digit numeric PIN.' });
  }

  if (!verifyOwnerPin(pin, store)) {
    const lockIp = recordFailure(clientKey);
    const lockGlobal = recordFailure('__global__');
    if (lockIp > 0 || lockGlobal > 0) {
      return res.status(429).json({
        error: `Incorrect PIN. Access locked for ${Math.max(lockIp, lockGlobal)} seconds to protect your account.`,
      });
    }
    return res.status(401).json({
      error: 'Incorrect 4-digit PIN. Please try again.',
    });
  }

  clearFailures(clientKey);
  clearFailures('__global__');

  const deviceId = isValidDeviceId(req.body?.deviceId)
    ? req.body.deviceId
    : `dev_${crypto.randomUUID()}`;
  const kind: DeviceKind = isValidDeviceKind(req.body?.deviceKind) ? req.body.deviceKind : 'laptop';
  const label = sanitizeLabel(req.body?.deviceLabel, kind);
  const nowIso = new Date().toISOString();

  const existingIdx = store.devices.findIndex((d) => d.deviceId === deviceId);
  if (existingIdx >= 0) {
    // Allow reusing this registered device slot
    store.devices[existingIdx] = {
      ...store.devices[existingIdx],
      label: req.body?.deviceLabel ? label : store.devices[existingIdx].label,
      email,
      lastSeenAt: nowIso,
    };
    saveAuthStore(store);
    const token = createSession(email, deviceId, 'full');
    return res.json({
      token,
      ownerName: OWNER_NAME,
      email,
      deviceId,
      devices: store.devices,
      limits: getDeviceLimitsSummary(store.devices),
    });
  }

  // Enforce strict device cap: max 3 total, max 2 phones, max 1 laptop
  const limits = getDeviceLimitsSummary(store.devices);
  const totalFull = limits.total >= MAX_TOTAL_DEVICES;
  const phoneFull = kind === 'phone' && limits.phones >= MAX_PHONES;
  const laptopFull = kind === 'laptop' && limits.laptops >= MAX_LAPTOPS;

  if (totalFull || phoneFull || laptopFull) {
    const manageToken = createSession(email, deviceId, 'device-manage');
    const reason = laptopFull
      ? 'Laptop slot full (max 1 laptop allowed). Remove the existing laptop before signing in on this one.'
      : phoneFull
      ? 'Phone slots full (max 2 phones allowed). Remove an existing phone slot before adding this phone.'
      : 'Maximum of 3 registered devices reached (up to 2 phones and 1 laptop). Revoke an existing device slot to continue.';
    return res.status(409).json({
      code: 'DEVICE_LIMIT_REACHED',
      error: reason,
      manageToken,
      devices: store.devices,
      limits,
      attemptedDevice: { deviceId, kind, label },
    });
  }

  store.devices.push({
    deviceId,
    kind,
    label,
    email,
    createdAt: nowIso,
    lastSeenAt: nowIso,
  });
  saveAuthStore(store);

  const token = createSession(email, deviceId, 'full');
  return res.json({
    token,
    ownerName: OWNER_NAME,
    email,
    deviceId,
    devices: store.devices,
    limits: getDeviceLimitsSummary(store.devices),
  });
});

app.get('/api/auth/devices', (req: Request, res: Response) => {
  const sess = getSessionFromReq(req, true);
  if (!sess) {
    return res.status(401).json({ error: 'Authentication required to view registered devices.' });
  }
  const store = loadAuthStore();
  return res.json({
    devices: store.devices,
    currentDeviceId: sess.deviceId,
    limits: getDeviceLimitsSummary(store.devices),
  });
});

app.post('/api/auth/devices/revoke', (req: Request, res: Response) => {
  const sess = getSessionFromReq(req, true);
  if (!sess) {
    return res.status(401).json({ error: 'Authentication required to revoke a device.' });
  }
  const targetId = String(req.body?.deviceId ?? '').trim();
  if (!targetId) {
    return res.status(400).json({ error: 'Device ID is required.' });
  }

  const store = loadAuthStore();
  const nextDevices = store.devices.filter((d) => d.deviceId !== targetId);
  if (nextDevices.length === store.devices.length) {
    return res.status(404).json({ error: 'Device slot was not found or already removed.' });
  }

  store.devices = nextDevices;
  saveAuthStore(store);
  invalidateDeviceSessions(targetId);

  return res.json({
    revoked: targetId,
    devices: store.devices,
    limits: getDeviceLimitsSummary(store.devices),
  });
});

app.post('/api/auth/change-pin', requireOwnerSession, (req: Request, res: Response) => {
  if (getEnvOwnerPin()) {
    return res.status(403).json({
      error: 'OWNER_PIN is set in server environment variables. Update it in Settings > Secrets.',
    });
  }
  const store = loadAuthStore();
  const currentPin = String(req.body?.currentPin ?? '').trim();
  const newPin = String(req.body?.newPin ?? '').trim();
  const confirmPin = String(req.body?.confirmPin ?? '').trim();

  if (!isValidPinFormat(currentPin) || !verifyOwnerPin(currentPin, store)) {
    return res.status(401).json({ error: 'Current 4-digit PIN is incorrect.' });
  }
  if (!isValidPinFormat(newPin)) {
    return res.status(400).json({ error: 'New PIN must be exactly 4 numeric digits.' });
  }
  if (newPin !== confirmPin) {
    return res.status(400).json({ error: 'New PIN entries do not match.' });
  }

  store.pin = hashPin(newPin);
  saveAuthStore(store);
  return res.json({ ok: true, message: 'Owner 4-digit PIN updated securely.' });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = extractBearer(req);
  if (token) {
    sessions.delete(hashToken(token));
  }
  return res.json({ ok: true });
});

// ============================================================
// GEMINI AI ROUTES (Protected by owner session)
// ============================================================
const ALLOWED_MEDIA_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

function safeParseModelJson<T = Record<string, unknown>>(
  raw: string | undefined,
  fallback: T,
  source = 'safeParseModelJson'
): T {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    console.warn('[KMTC Server Model JSON] Empty model output before parse', { source });
    return fallback;
  }
  console.info('[KMTC Server Model JSON] Before parse', {
    source,
    length: trimmed.length,
    rawPreview: redactServerPreview(trimmed),
  });
  try {
    return JSON.parse(trimmed) as T;
  } catch (err) {
    const firstErr = err instanceof Error ? err.message : String(err);
    // Strip markdown code fences if present
    const stripped = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    try {
      return JSON.parse(stripped) as T;
    } catch (err2) {
      console.error('[KMTC Server Model JSON] Parse failed', {
        source,
        firstError: firstErr,
        strippedError: err2 instanceof Error ? err2.message : String(err2),
        rawPreview: redactServerPreview(trimmed),
      });
      return fallback;
    }
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function handleGeminiError(err: unknown, res: Response) {
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  console.error('[KMTC DocFix API error]:', message);

  if (message === 'MISSING_API_KEY') {
    return res.status(503).json({
      error: 'API key is not configured. Local parsing, editing, and Word export remain available.',
    });
  }
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    return res.status(403).json({
      error: 'The API key was rejected. Please verify it in Settings > Secrets.',
    });
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return res.status(429).json({
      error: 'Rate limit reached. Please wait a moment and try again.',
    });
  }
  return res.status(500).json({
    error: 'Unable to complete the request right now. Please try again.',
  });
}

const KMTC_SYSTEM_RULES = `You are DocFix, an academic research formatting and auditing assistant built strictly for Kenya Medical Training College (KMTC) students following KMTC/QP-04/PRD/GUD (May 2024).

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

function formatMetadataContext(metadata: Record<string, unknown> | undefined): string {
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

app.post('/api/chat', requireOwnerSession, async (req: Request, res: Response) => {
  try {
    const { messages, metadata, documentSummary } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages array is required.' });
    }

    const ai = getGeminiClient();
    const recent = messages.slice(-14).map((m: { role?: string; content?: string }) => ({
      role: m?.role === 'assistant' ? 'assistant' : 'user',
      content: String(m?.content ?? '').slice(0, 8000),
    }));

    const contextBlock = [
      'LOCKED METADATA:',
      formatMetadataContext(metadata),
      '',
      'CURRENT DOCUMENT SUMMARY:',
      String(documentSummary ?? 'Empty draft').slice(0, 8000),
    ].join('\n');

    const inputTranscript = recent
      .map((m) => `${m.role === 'assistant' ? 'DocFix' : 'Student'}: ${m.content}`)
      .join('\n\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `${KMTC_SYSTEM_RULES}\n\nProvide concise, actionable guidance tailored strictly to the student's actual metadata and draft above.\n\n${contextBlock}`,
      input: inputTranscript,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      return res.status(502).json({ error: 'Empty response received from assistant.' });
    }
    return res.json({ reply });
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

app.post('/api/extract-document', requireOwnerSession, async (req: Request, res: Response) => {
  try {
    const { text, fileBase64, mimeType, fileName } = req.body ?? {};
    if (!text && !fileBase64) {
      return res.status(400).json({ error: 'Provide extracted text or a supported PDF/image file.' });
    }

    const ai = getGeminiClient();
    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'document'; mime_type: string; data: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [];

    if (fileBase64 && mimeType) {
      if (!ALLOWED_MEDIA_MIME.has(String(mimeType))) {
        return res.status(400).json({ error: 'Unsupported file MIME type.' });
      }
      const cleaned = String(fileBase64).replace(/^data:[^;]+;base64,/, '');
      if (mimeType === 'application/pdf') {
        inputParts.push({ type: 'document', mime_type: 'application/pdf', data: cleaned });
      } else {
        inputParts.push({ type: 'image', mime_type: String(mimeType), data: cleaned });
      }
    }

    const instructionText = `Extract ALL exact metadata, objectives, research questions, sample size numbers, chapters/sections, references, abbreviations, definitions, and any checklist findings from this KMTC student document (${String(fileName ?? 'uploaded file').slice(0, 120)}).

STRICT PRESERVATION RULE:
- Copy the student's actual text, course, department, facility, and respondent numbers EXACTLY as they appear.
- If a field is NOT present in the document, return an empty string "" — DO NOT guess or default to Nursing or Clinical Medicine.
- Return ONLY clean references stripped of UI tags or placeholder lines.

${text ? `DOCUMENT TEXT:\n${String(text).slice(0, 65000)}` : 'Read the attached file carefully and extract all text and structure.'}`;

    inputParts.push({ type: 'text', text: instructionText });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: inputParts,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            metadata: {
              type: 'object',
              properties: {
                studentName: { type: 'string' },
                admissionNumber: { type: 'string' },
                campus: { type: 'string' },
                department: { type: 'string' },
                programmeFullName: { type: 'string' },
                awardLevel: { type: 'string' },
                cadreTerm: { type: 'string' },
                studyType: { type: 'string' },
                exactTitle: { type: 'string' },
                studySite: { type: 'string' },
                targetPopulationN: { type: 'string' },
                calculatedSampleN: { type: 'string' },
                submissionDate: { type: 'string' },
                supervisor1Name: { type: 'string' },
                supervisor1Dept: { type: 'string' },
                supervisor2Name: { type: 'string' },
                supervisor2Dept: { type: 'string' },
              },
              required: ['exactTitle', 'studentName', 'department', 'programmeFullName'],
            },
            abstract: { type: 'string' },
            keywords: { type: 'string' },
            dedication: { type: 'string' },
            acknowledgement: { type: 'string' },
            specificObjectives: { type: 'array', items: { type: 'string' } },
            abbreviations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  term: { type: 'string' },
                  meaning: { type: 'string' },
                },
                required: ['term', 'meaning'],
              },
            },
            definitions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  term: { type: 'string' },
                  definition: { type: 'string' },
                },
                required: ['term', 'definition'],
              },
            },
            sections: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  chapter: { type: 'integer' },
                  heading: { type: 'string' },
                  content: { type: 'string' },
                },
                required: ['chapter', 'heading', 'content'],
              },
            },
            references: { type: 'array', items: { type: 'string' } },
            findingsSummary: { type: 'string' },
            detectedIssues: { type: 'array', items: { type: 'string' } },
          },
          required: ['metadata', 'specificObjectives', 'sections', 'references', 'detectedIssues'],
        },
      },
    });

    const parsed = safeParseModelJson(interaction.output_text, null, 'POST /api/extract-document');
    if (!parsed) {
      return res.status(502).json({
        error: 'Structured extraction returned unreadable JSON (see server log for raw model output). Local extracted text has been preserved.',
      });
    }
    return res.json(parsed);
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

app.post('/api/generate-section', requireOwnerSession, async (req: Request, res: Response) => {
  try {
    const { task, metadata, context, extraInput } = req.body ?? {};
    if (!task || typeof task !== 'string') {
      return res.status(400).json({ error: 'A generation task is required.' });
    }

    const ai = getGeminiClient();
    const metaText = formatMetadataContext(metadata);
    const studyType = metadata?.studyType || 'Proposal';
    const tense =
      studyType === 'Proposal'
        ? 'FUTURE tense (e.g., "will assess", "will be used", "will collect")'
        : 'PAST tense (e.g., "assessed", "was used", "collected", "found")';

    if (task === 'title-helper') {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Evaluate and improve the following research title according to KMTC/QP-04/PRD/GUD (May 2024).
Current title/topic: "${String(extraInput || metadata?.exactTitle || '').slice(0, 600)}"
Locked metadata:\n${metaText}

Return JSON with critique, wordCount, and 4 focused suggestions strictly 15–20 words each (use [VERIFY: studySite] if missing — never guess a course or facility).`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              critique: { type: 'string' },
              wordCount: { type: 'integer' },
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    wordCount: { type: 'integer' },
                    rationale: { type: 'string' },
                  },
                  required: ['title', 'wordCount', 'rationale'],
                },
              },
            },
            required: ['critique', 'wordCount', 'suggestions'],
          },
        },
      });
      return res.json(safeParseModelJson(interaction.output_text, { critique: 'No analysis returned.', wordCount: 0, suggestions: [] }, 'POST /api/generate-section:title-helper'));
    }

    if (task === 'title-only-full-draft') {
      const title = String(extraInput || metadata?.exactTitle || '').trim().slice(0, 500);
      if (!title) {
        return res.status(400).json({ error: 'Enter a research title first.' });
      }
      const chaptersList = studyType === 'Proposal' ? '1, 2, and 3' : '1, 2, 3, 4, and 5';
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `TITLE-ONLY FULL DRAFT MODE: Generate a complete KMTC May 2024 draft structure and academic prose using ONLY the title below and any non-empty locked metadata fields. Keep empty personal details as [VERIFY: field_name].
Title: "${title}"
Study Type: ${studyType}
Required Tense: ${tense}
Chapters to draft: ${chaptersList}
Locked metadata:\n${metaText}

CRITICAL QUALITY RULES:
- Abstract: <=350 words, single unparagraphed block, 3–8 keywords.
- Dedication: <=25 words. Acknowledgement: <=200 words.
- Chapter 1.1 Background: <=1.5 pages (~320–400 words).
- Chapter 1.2 Statement of the Problem: <=0.5 page (~140–170 words) containing supporting evidence/statistics context (use [VERIFY: site statistic] when exact local facility data is unavailable — never fabricate!).
- Specific Objectives: ${metadata?.objectiveCount || 3} SMART objectives.
- Abbreviations: alphabetical (ONLY abbreviations actually used in the text).
- Definitions: alphabetical operational definitions.
- Include consistent APA in-text citations (Author, Year) matched to AT LEAST 10 verifiable, well-known, real references (e.g., WHO, Kenya Ministry of Health, landmark peer-reviewed sources) sorted A–Z. If uncertain about a specific DOI/page/year, tag [VERIFY] transparently instead of inventing.`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              abstract: { type: 'string' },
              keywords: { type: 'string' },
              dedication: { type: 'string' },
              acknowledgement: { type: 'string' },
              broadObjective: { type: 'string' },
              specificObjectives: { type: 'array', items: { type: 'string' } },
              abbreviations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { term: { type: 'string' }, meaning: { type: 'string' } },
                  required: ['term', 'meaning'],
                },
              },
              definitions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { term: { type: 'string' }, definition: { type: 'string' } },
                  required: ['term', 'definition'],
                },
              },
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    chapter: { type: 'integer' },
                    heading: { type: 'string' },
                    content: { type: 'string' },
                  },
                  required: ['id', 'chapter', 'heading', 'content'],
                },
              },
              references: { type: 'array', items: { type: 'string' } },
              summaryNote: { type: 'string' },
            },
            required: ['abstract', 'keywords', 'specificObjectives', 'sections', 'references', 'summaryNote'],
          },
        },
      });
      return res.json(safeParseModelJson(interaction.output_text, { sections: [], references: [], summaryNote: 'No content returned.' }, 'POST /api/generate-section:title-only-full-draft'));
    }

    if (task === 'questionnaire') {
      const lockedNote = metadata?.calculatedSampleN
        ? `Target locked sample size: n = ${metadata.calculatedSampleN}${metadata.targetPopulationN ? ` (N = ${metadata.targetPopulationN})` : ''} via ${metadata.sampleSizeFormula}.`
        : '';
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Create a structured KMTC research questionnaire based strictly on this metadata and objectives.
Locked metadata:\n${metaText}
${lockedNote}
Objectives / context:\n${String(context ?? '').slice(0, 8000)}
Extra instructions:\n${String(extraInput ?? '').slice(0, 2000)}

Include Section A (Socio-demographic characteristics) and sections aligned with each objective. Output JSON.`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              instructions: { type: 'string' },
              lockedSampleNote: { type: 'string' },
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    code: { type: 'string' },
                    title: { type: 'string' },
                    questions: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'string' },
                          text: { type: 'string' },
                          type: { type: 'string' },
                          options: { type: 'array', items: { type: 'string' } },
                          required: { type: 'boolean' },
                        },
                        required: ['id', 'text', 'type', 'options', 'required'],
                      },
                    },
                  },
                  required: ['code', 'title', 'questions'],
                },
              },
            },
            required: ['title', 'instructions', 'sections'],
          },
        },
      });
      return res.json(safeParseModelJson(interaction.output_text, { title: 'Questionnaire', instructions: '', sections: [] }, 'POST /api/generate-section:questionnaire'));
    }

    if (task === 'clean-references') {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Clean, deduplicate, format in strict APA 7th edition style, and sort alphabetically A-Z the following references.
Strip ALL UI text, app messages, "[insert ...]" placeholders, bullet markers, numbering, and raw frequency/table lines. Keep ONLY genuine academic citations. Flag any incomplete or unverified entry with [VERIFY]. Note in "notes" if fewer than 10 verifiable references remain.

RAW REFERENCES:
${String(extraInput || context || '').slice(0, 30000)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              cleaned: { type: 'array', items: { type: 'string' } },
              removedCount: { type: 'integer' },
              notes: { type: 'string' },
            },
            required: ['cleaned', 'removedCount', 'notes'],
          },
        },
      });
      return res.json(safeParseModelJson(interaction.output_text, { cleaned: [], removedCount: 0, notes: '' }, 'POST /api/generate-section:clean-references'));
    }

    if (task === 'draft-chapter') {
      const chapterInfo = String(extraInput ?? 'Chapter One').slice(0, 4000);
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Draft KMTC/QP-04/PRD/GUD (May 2024)-compliant academic prose for: ${chapterInfo}.
Use ${tense}. British English. Continuous prose. Every subsection MUST contain non-empty prose. Include APA in-text citations (Author, Year) and flag uncertain facts as [VERIFY].
- If Chapter 1: keep 1.1 Background <=1.5 pages, and 1.2 Problem Statement <=0.5 page with supporting evidence/statistics ([VERIFY: local stat] if unknown).
- If Chapter 2: ensure comprehensive objective-aligned review (target >=5 pages Diploma / >=7 pages Higher Diploma, <=10 pages).
- If Chapter 3: preserve locked sample size n = ${metadata?.calculatedSampleN || '[VERIFY: calculatedSampleN]'}.

LOCKED METADATA:
${metaText}

EXISTING CONTEXT:
${String(context ?? '').slice(0, 20000)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    chapter: { type: 'integer' },
                    heading: { type: 'string' },
                    content: { type: 'string' },
                  },
                  required: ['id', 'chapter', 'heading', 'content'],
                },
              },
              summaryNote: { type: 'string' },
            },
            required: ['sections', 'summaryNote'],
          },
        },
      });
      return res.json(safeParseModelJson(interaction.output_text, { sections: [], summaryNote: '' }, 'POST /api/generate-section:draft-chapter'));
    }

    if (task === 'chapter5') {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Generate Chapter Five (Discussion, Conclusions and Recommendations) following KMTC May 2024 guidelines in PAST tense and British English. Align explicitly with the Abstract, Objectives, and Chapter 4 findings (locked n = ${metadata?.calculatedSampleN || '[VERIFY: n]'}). Do NOT invent unprovided statistics.

LOCKED METADATA:
${metaText}

OBJECTIVES & CHAPTER 4 FINDINGS:
${String(context ?? '').slice(0, 20000)}

EXTRA INSTRUCTIONS:
${String(extraInput ?? '').slice(0, 2000)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              discussion: { type: 'string' },
              conclusion: { type: 'string' },
              recommendations: { type: 'string' },
              furtherResearch: { type: 'string' },
            },
            required: ['discussion', 'conclusion', 'recommendations', 'furtherResearch'],
          },
        },
      });
      return res.json(safeParseModelJson(interaction.output_text, { discussion: '', conclusion: '', recommendations: '', furtherResearch: '' }, 'POST /api/generate-section:chapter5'));
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: `Task: ${task}
Required tense: ${tense}
Locked metadata:\n${metaText}
Context:\n${String(context ?? '').slice(0, 18000)}
Specific request:\n${String(extraInput ?? '').slice(0, 4000)}
Return clean plain text only.`,
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) return res.status(502).json({ error: 'No text generated.' });
    return res.json({ text });
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

app.post('/api/fix-document', requireOwnerSession, async (req: Request, res: Response) => {
  try {
    const { metadata, sections, abstract, references } = req.body ?? {};
    const ai = getGeminiClient();
    const metaText = formatMetadataContext(metadata);

    const payload = JSON.stringify({
      studyType: metadata?.studyType,
      abstract: String(abstract ?? '').slice(0, 3500),
      sections: Array.isArray(sections)
        ? sections.slice(0, 40).map((s: { id?: string; heading?: string; content?: string }) => ({
            id: s.id,
            heading: s.heading,
            content: String(s.content ?? '').slice(0, 1800),
          }))
        : [],
      referenceCount: Array.isArray(references) ? references.length : 0,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: `Audit this KMTC document strictly against KMTC/QP-04/PRD/GUD (May 2024). Check:
1. Tense consistency (${metadata?.studyType === 'Proposal' ? 'Future tense required' : 'Past tense required on prelims & Ch 1–3'})
2. British English spelling errors
3. Heading order & duplicate/nested chapter errors
4. Empty or thin subsections
5. Problem Statement supporting evidence/statistics & ≤0.5 page cap
6. Ch 1 Background ≤1.5 pages; Ch 2 ≥5 pages Diploma / ≥7 pages Higher Diploma (≤10 pages)
7. Abstract ≤350 words single block & 3–8 keywords
8. In-text APA citations matching >=10 verifiable references
9. Remind student of KMTC May 2024 <=10% plagiarism similarity ceiling.

METADATA:
${metaText}

DOCUMENT SNAPSHOT:
${payload}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            issues: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  severity: { type: 'string' },
                  category: { type: 'string' },
                  location: { type: 'string' },
                  description: { type: 'string' },
                  suggestion: { type: 'string' },
                },
                required: ['severity', 'category', 'location', 'description', 'suggestion'],
              },
            },
            fixedAbstract: { type: 'string' },
          },
          required: ['summary', 'issues', 'fixedAbstract'],
        },
      },
    });

    return res.json(safeParseModelJson(interaction.output_text, { summary: 'No audit summary returned.', issues: [], fixedAbstract: '' }, 'POST /api/fix-document'));
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

// Return JSON 404 for unknown /api/* routes so clients never get HTML for API calls
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: `API endpoint not found: ${req.originalUrl}` });
      }
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KMTC DocFix server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
