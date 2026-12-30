import {
  ALLOWED_MEDIA_MIME,
  KMTC_SYSTEM_RULES,
  PagesContext,
  callGeminiInteraction,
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
    text?: string;
    fileBase64?: string;
    mimeType?: string;
    fileName?: string;
  }>(request, 'POST /api/extract-document');
  if (!bodyRes.ok) return bodyRes.response;

  const { text, fileBase64, mimeType, fileName } = bodyRes.data;
  if (!text && !fileBase64) {
    return jsonResponse({ error: 'Provide extracted text or a supported PDF/image file.' }, 400);
  }

  const inputParts: Array<
    | { type: 'text'; text: string }
    | { type: 'document'; mime_type: string; data: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (fileBase64 && mimeType) {
    if (!ALLOWED_MEDIA_MIME.has(String(mimeType))) {
      return jsonResponse({ error: 'Unsupported file MIME type.' }, 400);
    }
    const cleaned = String(fileBase64).replace(/^data:[^;]+;base64,/, '');
    if (mimeType === 'application/pdf') {
      inputParts.push({ type: 'document', mime_type: 'application/pdf', data: cleaned });
    } else {
      inputParts.push({ type: 'image', mime_type: String(mimeType), data: cleaned });
    }
  }

  const instructionText = `Extract ALL exact metadata, objectives, research questions, sample size numbers, chapters/sections, references, abbreviations, definitions, and any checklist findings from this KMTC student document (${String(fileName ?? 'uploaded file').slice(0, 120)}).

STRICT PRESERVATION RULE:
- Copy the student's actual text, course, department, facility, and respondent numbers EXACTLY as they appear.
- If a field is NOT present in the document, return an empty string "" — DO NOT guess or default to Nursing or Clinical Medicine.
- Return ONLY clean references stripped of UI tags or placeholder lines.

${text ? `DOCUMENT TEXT:\n${String(text).slice(0, 65000)}` : 'Read the attached file carefully and extract all text and structure.'}`;

  inputParts.push({ type: 'text', text: instructionText });

  const result = await callGeminiInteraction(
    env,
    {
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: inputParts,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            metadata: {
              type: 'object',
              properties: {
                studentName: { type: 'string' },
                admissionNumber: { type: 'string' },
                campus: { type: 'string' },
                department: { type: 'string' },
                programmeFullName: { type: 'string' },
                awardLevel: { type: 'string' },
                cadreTerm: { type: 'string' },
                studyType: { type: 'string' },
                exactTitle: { type: 'string' },
                studySite: { type: 'string' },
                targetPopulationN: { type: 'string' },
                calculatedSampleN: { type: 'string' },
                submissionDate: { type: 'string' },
                supervisor1Name: { type: 'string' },
                supervisor1Dept: { type: 'string' },
                supervisor2Name: { type: 'string' },
                supervisor2Dept: { type: 'string' },
              },
              required: ['exactTitle', 'studentName', 'department', 'programmeFullName'],
            },
            abstract: { type: 'string' },
            keywords: { type: 'string' },
            dedication: { type: 'string' },
            acknowledgement: { type: 'string' },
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
                required: ['chapter', 'heading', 'content'],
              },
            },
            references: { type: 'array', items: { type: 'string' } },
            findingsSummary: { type: 'string' },
            detectedIssues: { type: 'array', items: { type: 'string' } },
          },
          required: ['metadata', 'specificObjectives', 'sections', 'references', 'detectedIssues'],
        },
      },
    },
    'POST /api/extract-document'
  );

  if (!result.ok) return result.response;
  const parsed = safeParseModelJson(result.text, null, 'POST /api/extract-document');
  if (!parsed) {
    return jsonResponse(
      { error: 'Structured extraction returned unreadable JSON. Local extracted text has been preserved.' },
      502
    );
  }
  return jsonResponse(parsed);
}
