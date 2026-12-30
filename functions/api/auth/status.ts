import {
  OWNER_NAME,
  PagesContext,
  getDeviceLimitsSummary,
  getEnvOwnerPin,
  isPinConfigured,
  jsonResponse,
  loadAuthStore,
  verifySessionFromRequest,
} from '../_lib/core';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const store = await loadAuthStore(env);
  const sess = await verifySessionFromRequest(request, env, false);
  const envPinActive = Boolean(getEnvOwnerPin(env));

  return jsonResponse({
    ownerName: OWNER_NAME,
    pinConfigured: isPinConfigured(env, store),
    envPinActive,
    authenticated: Boolean(sess),
    email: sess?.email ?? null,
    deviceId: sess?.deviceId ?? null,
    limits: getDeviceLimitsSummary(store.devices),
    kvBound: Boolean(env.DOCFIX_AUTH_KV),
  });
}
