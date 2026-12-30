import {
  PagesContext,
  getEnvOwnerPin,
  hashPin,
  isValidPinFormat,
  jsonResponse,
  loadAuthStore,
  readJsonBody,
  requireOwnerSession,
  saveAuthStore,
  verifyOwnerPin,
} from '../_lib/core';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const auth = await requireOwnerSession(request, env);
  if (!auth.ok) return auth.response;

  if (getEnvOwnerPin(env)) {
    return jsonResponse(
      { error: 'OWNER_PIN is set in Cloudflare Pages Secrets. Update it in Cloudflare Settings → Variables and Secrets.' },
      403
    );
  }
  if (!env.DOCFIX_AUTH_KV) {
    return jsonResponse({ error: 'DOCFIX_AUTH_KV binding is required to update the stored PIN.' }, 503);
  }

  const bodyRes = await readJsonBody<Record<string, unknown>>(request, 'POST /api/auth/change-pin');
  if (!bodyRes.ok) return bodyRes.response;

  const currentPin = String(bodyRes.data.currentPin ?? '').trim();
  const newPin = String(bodyRes.data.newPin ?? '').trim();
  const confirmPin = String(bodyRes.data.confirmPin ?? '').trim();

  const store = await loadAuthStore(env);
  if (!(await verifyOwnerPin(currentPin, env, store))) {
    return jsonResponse({ error: 'Current 4-digit PIN is incorrect.' }, 401);
  }
  if (!isValidPinFormat(newPin)) {
    return jsonResponse({ error: 'New PIN must be exactly 4 numeric digits.' }, 400);
  }
  if (newPin !== confirmPin) {
    return jsonResponse({ error: 'New PIN entries do not match.' }, 400);
  }

  store.pin = await hashPin(newPin);
  await saveAuthStore(env, store);
  return jsonResponse({ ok: true, message: 'Owner 4-digit PIN updated securely.' });
}
