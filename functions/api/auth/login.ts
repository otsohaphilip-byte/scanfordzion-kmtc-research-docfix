import {
  ALLOWED_EMAILS,
  MAX_LAPTOPS,
  MAX_PHONES,
  MAX_TOTAL_DEVICES,
  OWNER_NAME,
  PagesContext,
  checkLockout,
  clearFailures,
  createSignedSession,
  getClientKey,
  getDeviceLimitsSummary,
  getPinVersion,
  isPinConfigured,
  isValidDeviceId,
  isValidDeviceKind,
  isValidPinFormat,
  jsonResponse,
  loadAuthStore,
  normalizeEmail,
  readJsonBody,
  recordFailure,
  sanitizeLabel,
  saveAuthStore,
  verifyOwnerPin,
} from '../_lib/core';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const clientKey = getClientKey(request);
  const waitIp = await checkLockout(env, clientKey);
  const waitGlobal = await checkLockout(env, '__global__');
  if (waitIp > 0 || waitGlobal > 0) {
    return jsonResponse(
      {
        error: `Too many incorrect PIN attempts. Please wait ${Math.max(waitIp, waitGlobal)} seconds and try again.`,
      },
      429
    );
  }

  const store = await loadAuthStore(env);
  if (!isPinConfigured(env, store)) {
    return jsonResponse(
      {
        code: 'PIN_SETUP_REQUIRED',
        error: env.DOCFIX_AUTH_KV
          ? 'First-time setup required. Create your 4-digit owner PIN to lock KMTC DocFix.'
          : 'Set OWNER_PIN (4 digits) or bind DOCFIX_AUTH_KV in Cloudflare Pages Settings → Variables and Secrets to finish setup.',
      },
      409
    );
  }

  const bodyRes = await readJsonBody<Record<string, unknown>>(request, 'POST /api/auth/login');
  if (!bodyRes.ok) return bodyRes.response;
  const body = bodyRes.data;

  const email = normalizeEmail(body.email);
  if (!ALLOWED_EMAILS.has(email)) {
    return jsonResponse(
      {
        code: 'UNAUTHORIZED_EMAIL',
        error: 'Unauthorized email address. Access to KMTC DocFix is strictly restricted to Philip Otsoha’s approved owner emails.',
      },
      403
    );
  }

  const pin = String(body.pin ?? '').trim();
  if (!isValidPinFormat(pin)) {
    return jsonResponse({ error: 'Enter your 4-digit numeric PIN.' }, 400);
  }

  const ok = await verifyOwnerPin(pin, env, store);
  if (!ok) {
    const lockIp = await recordFailure(env, clientKey);
    const lockGlobal = await recordFailure(env, '__global__');
    if (lockIp > 0 || lockGlobal > 0) {
      return jsonResponse(
        {
          error: `Incorrect PIN. Access locked for ${Math.max(lockIp, lockGlobal)} seconds to protect your account.`,
        },
        429
      );
    }
    return jsonResponse({ error: 'Incorrect 4-digit PIN. Please try again.' }, 401);
  }

  await clearFailures(env, clientKey);
  await clearFailures(env, '__global__');

  const deviceId = isValidDeviceId(body.deviceId) ? body.deviceId : `dev_${crypto.randomUUID()}`;
  const kind = isValidDeviceKind(body.deviceKind) ? body.deviceKind : 'laptop';
  const label = sanitizeLabel(body.deviceLabel, kind);
  const nowIso = new Date().toISOString();
  const pinVer = getPinVersion(env, store);

  if (env.DOCFIX_AUTH_KV) {
    const existingIdx = store.devices.findIndex((d) => d.deviceId === deviceId);
    if (existingIdx >= 0) {
      store.devices[existingIdx] = {
        ...store.devices[existingIdx],
        label: body.deviceLabel ? label : store.devices[existingIdx].label,
        email,
        lastSeenAt: nowIso,
      };
      await saveAuthStore(env, store);
    } else {
      const limits = getDeviceLimitsSummary(store.devices);
      const totalFull = limits.total >= MAX_TOTAL_DEVICES;
      const phoneFull = kind === 'phone' && limits.phones >= MAX_PHONES;
      const laptopFull = kind === 'laptop' && limits.laptops >= MAX_LAPTOPS;

      if (totalFull || phoneFull || laptopFull) {
        const manageToken = await createSignedSession(env, email, deviceId, 'device-manage', pinVer);
        const reason = laptopFull
          ? 'Laptop slot full (max 1 laptop allowed). Remove the existing laptop before signing in on this one.'
          : phoneFull
          ? 'Phone slots full (max 2 phones allowed). Remove an existing phone slot before adding this phone.'
          : 'Maximum of 3 registered devices reached (up to 2 phones and 1 laptop). Revoke an existing device slot to continue.';
        return jsonResponse(
          {
            code: 'DEVICE_LIMIT_REACHED',
            error: reason,
            manageToken,
            devices: store.devices,
            limits,
            attemptedDevice: { deviceId, kind, label },
          },
          409
        );
      }

      store.devices.push({ deviceId, kind, label, email, createdAt: nowIso, lastSeenAt: nowIso });
      await saveAuthStore(env, store);
    }
  }

  const token = await createSignedSession(env, email, deviceId, 'full', pinVer);
  if (!token) {
    return jsonResponse({ error: 'Unable to sign session token on Cloudflare.' }, 500);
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
