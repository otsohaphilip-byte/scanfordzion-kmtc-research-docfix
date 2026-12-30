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
    task?: string;
    metadata?: Record<string, unknown>;
    context?: string;
    extraInput?: string;
  }>(request, 'POST /api/generate-section');
  if (!bodyRes.ok) return bodyRes.response;

  const { task, metadata, context: ctxText, extraInput } = bodyRes.data;
  if (!task || typeof task !== 'string') {
    return jsonResponse({ error: 'A generation task is required.' }, 400);
  }

  const metaText = formatMetadataContext(metadata);
  const studyType = String(metadata?.studyType || 'Proposal');
  const tense =
    studyType === 'Proposal'
      ? 'FUTURE tense (e.g., "will assess", "will be used", "will collect")'
      : 'PAST tense (e.g., "assessed", "was used", "collected", "found")';

  if (task === 'title-helper') {
    const res = await callGeminiInteraction(
      env,
      {
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Evaluate and improve the following research title according to KMTC/QP-04/PRD/GUD (May 2024).
Current title/topic: "${String(extraInput || metadata?.exactTitle || '').slice(0, 600)}"
Locked metadata:\n${metaText}

Return JSON with critique, wordCount, and 4 focused suggestions strictly 15–20 words each (use [VERIFY: studySite] if missing — never guess a course or facility).`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              critique: { type: 'string' },
              wordCount: { type: 'integer' },
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    wordCount: { type: 'integer' },
                    rationale: { type: 'string' },
                  },
                  required: ['title', 'wordCount', 'rationale'],
                },
              },
            },
            required: ['critique', 'wordCount', 'suggestions'],
          },
        },
      },
      'POST /api/generate-section:title-helper'
    );
    if (!res.ok) return res.response;
    return jsonResponse(
      safeParseModelJson(res.text, { critique: 'No analysis returned.', wordCount: 0, suggestions: [] }, 'title-helper')
    );
  }

  if (task === 'title-only-full-draft') {
    const title = String(extraInput || metadata?.exactTitle || '').trim().slice(0, 500);
    if (!title) return jsonResponse({ error: 'Enter a research title first.' }, 400);
    const chaptersList = studyType === 'Proposal' ? '1, 2, and 3' : '1, 2, 3, 4, and 5';
    const res = await callGeminiInteraction(
      env,
      {
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `TITLE-ONLY FULL DRAFT MODE: Generate a complete KMTC May 2024 draft structure and academic prose using ONLY the title below and any non-empty locked metadata fields. Keep empty personal details as [VERIFY: field_name].
Title: "${title}"
Study Type: ${studyType}
Required Tense: ${tense}
Chapters to draft: ${chaptersList}
Locked metadata:\n${metaText}

CRITICAL QUALITY RULES:
- Abstract: <=350 words, single unparagraphed block, 3–8 keywords.
- Dedication: <=25 words. Acknowledgement: <=200 words.
- Chapter 1.1 Background: <=1.5 pages (~320–400 words).
- Chapter 1.2 Statement of the Problem: <=0.5 page (~140–170 words) containing supporting evidence/statistics context (use [VERIFY: site statistic] when exact local facility data is unavailable — never fabricate!).
- Specific Objectives: ${metadata?.objectiveCount || 3} SMART objectives.
- Abbreviations: alphabetical. Definitions: alphabetical.
- Include consistent APA in-text citations (Author, Year) matched to AT LEAST 10 verifiable, well-known, real references sorted A–Z. Tag uncertain details [VERIFY].`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              abstract: { type: 'string' },
              keywords: { type: 'string' },
              dedication: { type: 'string' },
              acknowledgement: { type: 'string' },
              broadObjective: { type: 'string' },
              specificObjectives: { type: 'array', items: { type: 'string' } },
              abbreviations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { term: { type: 'string' }, meaning: { type: 'string' } },
                  required: ['term', 'meaning'],
                },
              },
              definitions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { term: { type: 'string' }, definition: { type: 'string' } },
                  required: ['term', 'definition'],
                },
              },
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    chapter: { type: 'integer' },
                    heading: { type: 'string' },
                    content: { type: 'string' },
                  },
                  required: ['id', 'chapter', 'heading', 'content'],
                },
              },
              references: { type: 'array', items: { type: 'string' } },
              summaryNote: { type: 'string' },
            },
            required: ['abstract', 'keywords', 'specificObjectives', 'sections', 'references', 'summaryNote'],
          },
        },
      },
      'POST /api/generate-section:title-only-full-draft'
    );
    if (!res.ok) return res.response;
    return jsonResponse(
      safeParseModelJson(res.text, { sections: [], references: [], summaryNote: 'No content returned.' }, 'title-only-full-draft')
    );
  }

  if (task === 'questionnaire') {
    const lockedNote = metadata?.calculatedSampleN
      ? `Target locked sample size: n = ${metadata.calculatedSampleN}${metadata.targetPopulationN ? ` (N = ${metadata.targetPopulationN})` : ''} via ${metadata.sampleSizeFormula}.`
      : '';
    const res = await callGeminiInteraction(
      env,
      {
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Create a structured KMTC research questionnaire based strictly on this metadata and objectives.
Locked metadata:\n${metaText}
${lockedNote}
Objectives / context:\n${String(ctxText ?? '').slice(0, 8000)}
Extra instructions:\n${String(extraInput ?? '').slice(0, 2000)}

Include Section A (Socio-demographic characteristics) and sections aligned with each objective. Output JSON.`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              instructions: { type: 'string' },
              lockedSampleNote: { type: 'string' },
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    code: { type: 'string' },
                    title: { type: 'string' },
                    questions: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'string' },
                          text: { type: 'string' },
                          type: { type: 'string' },
                          options: { type: 'array', items: { type: 'string' } },
                          required: { type: 'boolean' },
                        },
                        required: ['id', 'text', 'type', 'options', 'required'],
                      },
                    },
                  },
                  required: ['code', 'title', 'questions'],
                },
              },
            },
            required: ['title', 'instructions', 'sections'],
          },
        },
      },
      'POST /api/generate-section:questionnaire'
    );
    if (!res.ok) return res.response;
    return jsonResponse(
      safeParseModelJson(res.text, { title: 'Questionnaire', instructions: '', sections: [] }, 'questionnaire')
    );
  }

  if (task === 'clean-references') {
    const res = await callGeminiInteraction(
      env,
      {
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Clean, deduplicate, format in strict APA 7th edition style, and sort alphabetically A-Z the following references.
Strip ALL UI text, app messages, "[insert ...]" placeholders, bullet markers, numbering, and raw frequency/table lines. Keep ONLY genuine academic citations. Flag incomplete entries with [VERIFY]. Note if fewer than 10 verifiable references remain.

RAW REFERENCES:
${String(extraInput || ctxText || '').slice(0, 30000)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              cleaned: { type: 'array', items: { type: 'string' } },
              removedCount: { type: 'integer' },
              notes: { type: 'string' },
            },
            required: ['cleaned', 'removedCount', 'notes'],
          },
        },
      },
      'POST /api/generate-section:clean-references'
    );
    if (!res.ok) return res.response;
    return jsonResponse(safeParseModelJson(res.text, { cleaned: [], removedCount: 0, notes: '' }, 'clean-references'));
  }

  if (task === 'draft-chapter') {
    const chapterInfo = String(extraInput ?? 'Chapter One').slice(0, 4000);
    const res = await callGeminiInteraction(
      env,
      {
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Draft KMTC/QP-04/PRD/GUD (May 2024)-compliant academic prose for: ${chapterInfo}.
Use ${tense}. British English. Continuous prose. Every subsection MUST contain non-empty prose. Include APA in-text citations (Author, Year) and flag uncertain facts as [VERIFY].
- If Chapter 1: keep 1.1 Background <=1.5 pages, and 1.2 Problem Statement <=0.5 page with supporting evidence/statistics ([VERIFY: local stat] if unknown).
- If Chapter 2: objective-aligned review (target >=5 pages Diploma / >=7 pages Higher Diploma, <=10 pages).
- If Chapter 3: preserve locked sample size n = ${metadata?.calculatedSampleN || '[VERIFY: calculatedSampleN]'}.

LOCKED METADATA:\n${metaText}
EXISTING CONTEXT:\n${String(ctxText ?? '').slice(0, 20000)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              sections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    chapter: { type: 'integer' },
                    heading: { type: 'string' },
                    content: { type: 'string' },
                  },
                  required: ['id', 'chapter', 'heading', 'content'],
                },
              },
              summaryNote: { type: 'string' },
            },
            required: ['sections', 'summaryNote'],
          },
        },
      },
      'POST /api/generate-section:draft-chapter'
    );
    if (!res.ok) return res.response;
    return jsonResponse(safeParseModelJson(res.text, { sections: [], summaryNote: '' }, 'draft-chapter'));
  }

  if (task === 'chapter5') {
    const res = await callGeminiInteraction(
      env,
      {
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Generate Chapter Five (Discussion, Conclusions and Recommendations) following KMTC May 2024 guidelines in PAST tense and British English. Align explicitly with the Abstract, Objectives, and Chapter 4 findings (locked n = ${metadata?.calculatedSampleN || '[VERIFY: n]'}). Do NOT invent unprovided statistics.

LOCKED METADATA:\n${metaText}
OBJECTIVES & CHAPTER 4 FINDINGS:\n${String(ctxText ?? '').slice(0, 20000)}
EXTRA INSTRUCTIONS:\n${String(extraInput ?? '').slice(0, 2000)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              discussion: { type: 'string' },
              conclusion: { type: 'string' },
              recommendations: { type: 'string' },
              furtherResearch: { type: 'string' },
            },
            required: ['discussion', 'conclusion', 'recommendations', 'furtherResearch'],
          },
        },
      },
      'POST /api/generate-section:chapter5'
    );
    if (!res.ok) return res.response;
    return jsonResponse(
      safeParseModelJson(
        res.text,
        { discussion: '', conclusion: '', recommendations: '', furtherResearch: '' },
        'chapter5'
      )
    );
  }

  const res = await callGeminiInteraction(
    env,
    {
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: `Task: ${task}
Required tense: ${tense}
Locked metadata:\n${metaText}
Context:\n${String(ctxText ?? '').slice(0, 18000)}
Specific request:\n${String(extraInput ?? '').slice(0, 4000)}
Return clean plain text only.`,
      store: false,
    },
    `POST /api/generate-section:${task}`
  );

  if (!res.ok) return res.response;
  return jsonResponse({ text: res.text });
}
