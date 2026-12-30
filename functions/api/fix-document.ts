import {
  KMTC_SYSTEM_RULES,
  PagesContext,
  callGeminiInteraction,
  formatMetadataContext,
  jsonResponse,
  readJsonBody,
  requireOwnerSession,
  safeParseModelJson,
} from './_lib/core';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const auth = await requireOwnerSession(request, env);
  if (!auth.ok) return auth.response;

  const bodyRes = await readJsonBody<{
    metadata?: Record<string, unknown>;
    sections?: Array<{ id?: string; heading?: string; content?: string }>;
    abstract?: string;
    references?: string[];
  }>(request, 'POST /api/fix-document');
  if (!bodyRes.ok) return bodyRes.response;

  const { metadata, sections, abstract, references } = bodyRes.data;
  const metaText = formatMetadataContext(metadata);

  const payload = JSON.stringify({
    studyType: metadata?.studyType,
    abstract: String(abstract ?? '').slice(0, 3500),
    sections: Array.isArray(sections)
      ? sections.slice(0, 40).map((s) => ({
          id: s.id,
          heading: s.heading,
          content: String(s.content ?? '').slice(0, 1800),
        }))
      : [],
    referenceCount: Array.isArray(references) ? references.length : 0,
  });

  const res = await callGeminiInteraction(
    env,
    {
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: `Audit this KMTC document strictly against KMTC/QP-04/PRD/GUD (May 2024). Check:
1. Tense consistency (${metadata?.studyType === 'Proposal' ? 'Future tense required' : 'Past tense required on prelims & Ch 1–3'})
2. British English spelling errors
3. Heading order & duplicate/nested chapter errors
4. Empty or thin subsections
5. Problem Statement supporting evidence/statistics & <=0.5 page cap
6. Ch 1 Background <=1.5 pages; Ch 2 >=5 pages Diploma / >=7 pages Higher Diploma (<=10 pages)
7. Abstract <=350 words single block & 3–8 keywords
8. In-text APA citations matching >=10 verifiable references
9. Remind student of KMTC May 2024 <=10% plagiarism similarity ceiling.

METADATA:\n${metaText}
DOCUMENT SNAPSHOT:\n${payload}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            issues: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  severity: { type: 'string' },
                  category: { type: 'string' },
                  location: { type: 'string' },
                  description: { type: 'string' },
                  suggestion: { type: 'string' },
                },
                required: ['severity', 'category', 'location', 'description', 'suggestion'],
              },
            },
            fixedAbstract: { type: 'string' },
          },
          required: ['summary', 'issues', 'fixedAbstract'],
        },
      },
    },
    'POST /api/fix-document'
  );

  if (!res.ok) return res.response;
  return jsonResponse(
    safeParseModelJson(res.text, { summary: 'No audit summary returned.', issues: [], fixedAbstract: '' }, 'POST /api/fix-document')
  );
}
