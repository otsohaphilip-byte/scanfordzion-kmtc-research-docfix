import { PagesContext, jsonResponse } from '../_lib/core';

export async function onRequestPost(_context: PagesContext): Promise<Response> {
  // Client clears in-memory Bearer token immediately; KV device slot stays registered unless revoked.
  return jsonResponse({ ok: true });
}
