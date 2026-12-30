import { PagesContext, jsonResponse } from './_lib/core';

export async function onRequest(context: PagesContext): Promise<Response> {
  const url = new URL(context.request.url);
  return jsonResponse({ error: `API endpoint not found: ${url.pathname}` }, 404);
}
