import {
  PagesContext,
  getDeviceLimitsSummary,
  jsonResponse,
  loadAuthStore,
  readJsonBody,
  saveAuthStore,
  verifySessionFromRequest,
} from '../../_lib/core';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const sess = await verifySessionFromRequest(request, env, true);
  if (!sess) {
    return jsonResponse({ error: 'Authentication required to revoke a device.' }, 401);
  }
  if (!env.DOCFIX_AUTH_KV) {
    return jsonResponse(
      { error: 'Bind DOCFIX_AUTH_KV in Cloudflare Pages to manage persistent device slots.' },
      503
    );
  }

  const bodyRes = await readJsonBody<{ deviceId?: unknown }>(request, 'POST /api/auth/devices/revoke');
  if (!bodyRes.ok) return bodyRes.response;

  const targetId = String(bodyRes.data.deviceId ?? '').trim();
  if (!targetId) {
    return jsonResponse({ error: 'Device ID is required.' }, 400);
  }

  const store = await loadAuthStore(env);
  const nextDevices = store.devices.filter((d) => d.deviceId !== targetId);
  if (nextDevices.length === store.devices.length) {
    return jsonResponse({ error: 'Device slot was not found or already removed.' }, 404);
  }

  store.devices = nextDevices;
  await saveAuthStore(env, store);

  return jsonResponse({
    ok: true,
    revokedDeviceId: targetId,
    devices: store.devices,
    limits: getDeviceLimitsSummary(store.devices),
  });
}
