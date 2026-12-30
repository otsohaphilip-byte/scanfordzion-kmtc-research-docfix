import {
  PagesContext,
  getDeviceLimitsSummary,
  jsonResponse,
  loadAuthStore,
  verifySessionFromRequest,
} from '../_lib/core';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const sess = await verifySessionFromRequest(request, env, true);
  if (!sess) {
    return jsonResponse({ error: 'Authentication required to view registered devices.' }, 401);
  }
  const store = await loadAuthStore(env);
  return jsonResponse({
    devices: store.devices,
    currentDeviceId: sess.deviceId,
    limits: getDeviceLimitsSummary(store.devices),
  });
}
