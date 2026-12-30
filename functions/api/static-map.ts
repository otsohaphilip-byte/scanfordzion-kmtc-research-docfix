import {
  PagesContext,
  jsonResponse,
  readJsonBody,
  requireOwnerSession,
} from './_lib/core';

/**
 * Authenticated server-side proxy for Google Geocoding REST API + Maps Static API.
 * Keeps GOOGLE_MAPS_API_KEY strictly server-side and avoids browser CORS errors.
 */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

interface StaticMapRequestBody {
  query?: string;
  zoom?: number;
}

interface GeocodeResult {
  formatted_address?: string;
  geometry?: {
    location?: {
      lat?: number;
      lng?: number;
    };
  };
}

interface GeocodeResponse {
  status?: string;
  error_message?: string;
  results?: GeocodeResult[];
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  const auth = await requireOwnerSession(request, env);
  if (!auth.ok) return auth.response;

  const apiKey = (env.GOOGLE_MAPS_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse(
      {
        ok: false,
        reason: 'no_key',
        message:
          'No GOOGLE_MAPS_API_KEY is configured on Cloudflare Pages. Use manual map upload/crop below as fallback.',
      },
      200
    );
  }

  const parsed = await readJsonBody<StaticMapRequestBody>(
    request,
    'POST /api/static-map'
  );
  if (!parsed.ok) return parsed.response;

  const studySite = String(parsed.data.query || '').trim();
  if (!studySite) {
    return jsonResponse(
      {
        ok: false,
        reason: 'not_found',
        message: 'Enter a study site or facility name first.',
      },
      400
    );
  }

  const rawZoom = Number(parsed.data.zoom);
  const zoom = Number.isFinite(rawZoom)
    ? Math.max(8, Math.min(18, Math.round(rawZoom)))
    : 14;

  const geocodeQuery = /kenya/i.test(studySite) ? studySite : `${studySite}, Kenya`;

  try {
    const geoUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
      geocodeQuery
    )}&key=${encodeURIComponent(apiKey)}`;

    const geoRes = await fetch(geoUrl);
    if (!geoRes.ok) {
      return jsonResponse(
        {
          ok: false,
          reason: geoRes.status === 429 ? 'rate_limited' : 'network_error',
          message: `Geocoding request failed (HTTP ${geoRes.status}). Upload a map screenshot manually below.`,
        },
        200
      );
    }

    const geoText = await geoRes.text();
    let geoData: GeocodeResponse = {};
    try {
      geoData = geoText ? (JSON.parse(geoText) as GeocodeResponse) : {};
    } catch {
      return jsonResponse(
        {
          ok: false,
          reason: 'network_error',
          message: 'Geocoding service returned invalid JSON. Upload a map screenshot manually below.',
        },
        200
      );
    }

    if (geoData.status === 'OVER_QUERY_LIMIT' || geoData.status === 'RESOURCE_EXHAUSTED') {
      return jsonResponse(
        {
          ok: false,
          reason: 'rate_limited',
          message:
            geoData.error_message ||
            'Map lookup rate limit reached. Upload a screenshot of your study site manually below.',
        },
        200
      );
    }

    const first = geoData.results?.[0];
    const lat = first?.geometry?.location?.lat;
    const lng = first?.geometry?.location?.lng;
    if (geoData.status !== 'OK' || typeof lat !== 'number' || typeof lng !== 'number') {
      return jsonResponse(
        {
          ok: false,
          reason: 'not_found',
          message: `Could not geocode "${studySite}". Try adding the county/town name or upload a screenshot manually.`,
        },
        200
      );
    }

    const staticUrl = `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${zoom}&size=640x400&scale=2&maptype=roadmap&markers=color:red%7C${lat},${lng}&key=${encodeURIComponent(
      apiKey
    )}`;

    const imgRes = await fetch(staticUrl);
    if (!imgRes.ok) {
      return jsonResponse(
        {
          ok: false,
          reason: imgRes.status === 429 ? 'rate_limited' : 'static_map_error',
          message: `Static map snapshot failed (HTTP ${imgRes.status}). Upload a map screenshot manually below.`,
        },
        200
      );
    }

    const mimeType = imgRes.headers.get('content-type') || 'image/png';
    if (!mimeType.startsWith('image/')) {
      return jsonResponse(
        {
          ok: false,
          reason: 'static_map_error',
          message: 'Maps Static API did not return an image. Upload a map screenshot manually below.',
        },
        200
      );
    }

    const buffer = await imgRes.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    const safeSlug = studySite
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'study_area';

    return jsonResponse({
      ok: true,
      formattedAddress: first?.formatted_address || geocodeQuery,
      lat,
      lng,
      mimeType,
      dataUrl: `data:${mimeType};base64,${base64}`,
      fileName: `${safeSlug}_map.png`,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        reason: 'network_error',
        message:
          err instanceof Error
            ? `Could not reach map service: ${err.message}. Upload a map screenshot manually below.`
            : 'Could not reach map service. Upload a map screenshot manually below.',
      },
      200
    );
  }
}
