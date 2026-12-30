import {
  ALLOWED_EMAILS,
  OWNER_NAME,
  PagesContext,
  createSignedSession,
  getDeviceLimitsSummary,
  getEnvOwnerPin,
  getPinVersion,
  hashPin,
  isValidDeviceId,
  isValidDeviceKind,
  isValidPinFormat,
  jsonResponse,
  loadAuthStore,
  normalizeEmail,
  readJsonBody,
  sanitizeLabel,
  saveAuthStore,
} from '../_lib/core';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  if (getEnvOwnerPin(env)) {
    return jsonResponse(
      { error: 'Owner PIN is managed by Cloudflare environment secret (OWNER_PIN). Please sign in directly.' },
      403
    );
  }
  if (!env.DOCFIX_AUTH_KV) {
    return jsonResponse(
      {
        error:
          'Cloudflare storage is not configured yet. Bind a KV namespace named DOCFIX_AUTH_KV or set OWNER_PIN in Cloudflare Pages Settings → Variables and Secrets.',
      },
      503
    );
  }

  const store = await loadAuthStore(env);
  if (store.pin) {
    return jsonResponse(
      { error: 'Owner PIN has already been set. Please sign in with your 4-digit PIN.' },
      409
    );
  }

  const bodyRes = await readJsonBody<Record<string, unknown>>(request, 'POST /api/auth/setup-pin');
  if (!bodyRes.ok) return bodyRes.response;
  const body = bodyRes.data;

  const email = normalizeEmail(body.email);
  if (!ALLOWED_EMAILS.has(email)) {
    return jsonResponse(
      { error: 'Unauthorized email address. Only Philip Otsoha’s authorized owner accounts may set up KMTC DocFix.' },
      403
    );
  }

  const pin = String(body.pin ?? '').trim();
  const confirmPin = String(body.confirmPin ?? '').trim();
  if (!isValidPinFormat(pin)) {
    return jsonResponse({ error: 'PIN must be exactly 4 numeric digits (0–9).' }, 400);
  }
  if (pin !== confirmPin) {
    return jsonResponse({ error: 'The two 4-digit PIN entries do not match.' }, 400);
  }

  const deviceId = isValidDeviceId(body.deviceId) ? body.deviceId : `dev_${crypto.randomUUID()}`;
  const kind = isValidDeviceKind(body.deviceKind) ? body.deviceKind : 'laptop';
  const label = sanitizeLabel(body.deviceLabel, kind);
  const nowIso = new Date().toISOString();

  store.pin = await hashPin(pin);
  store.devices = [{ deviceId, kind, label, email, createdAt: nowIso, lastSeenAt: nowIso }];
  await saveAuthStore(env, store);

  const token = await createSignedSession(env, email, deviceId, 'full', getPinVersion(env, store));
  if (!token) {
    return jsonResponse({ error: 'Could not create owner session token.' }, 500);
  }

  return jsonResponse({
    token,
    ownerName: OWNER_NAME,
    email,
    deviceId,
    devices: store.devices,
    limits: getDeviceLimitsSummary(store.devices),
  });
}
