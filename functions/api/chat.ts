import {
  KMTC_SYSTEM_RULES,
  PagesContext,
  callGeminiInteraction,
  formatMetadataContext,
  jsonResponse,
  readJsonBody,
  requireOwnerSession,
} from './_lib/core';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const auth = await requireOwnerSession(request, env);
  if (!auth.ok) return auth.response;

  const bodyRes = await readJsonBody<{
    messages?: Array<{ role?: string; content?: string }>;
    metadata?: Record<string, unknown>;
    documentSummary?: string;
  }>(request, 'POST /api/chat');
  if (!bodyRes.ok) return bodyRes.response;

  const { messages, metadata, documentSummary } = bodyRes.data;
  if (!Array.isArray(messages) || messages.length === 0) {
    return jsonResponse({ error: 'Messages array is required.' }, 400);
  }

  const recent = messages.slice(-14).map((m) => ({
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

  const result = await callGeminiInteraction(
    env,
    {
      model: 'gemini-helium',
      system_instruction: `${KMTC_SYSTEM_RULES}\n\nProvide concise, actionable guidance tailored strictly to the student's actual metadata and draft above.\n\n${contextBlock}`,
      input: inputTranscript,
      generation_config: { thinking_level: 'low' },
      store: false,
    },
    'POST /api/chat'
  );

  if (!result.ok) return result.response;
  return jsonResponse({ reply: result.text });
}
