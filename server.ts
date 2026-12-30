import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '25mb' }));

const ALLOWED_MEDIA_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function handleGeminiError(err: unknown, res: Response) {
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  console.error('[KMTC DocFix API error]:', message);

  if (message === 'MISSING_API_KEY') {
    return res.status(503).json({
      error: 'API key is not configured. Please check your Settings > Secrets panel.',
    });
  }
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    return res.status(403).json({
      error: 'The API key was rejected. Please verify it in Settings > Secrets.',
    });
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return res.status(429).json({
      error: 'Rate limit reached. Please wait a moment and try again.',
    });
  }
  return res.status(500).json({
    error: 'Unable to complete the request right now. Please try again.',
  });
}

const KMTC_SYSTEM_RULES = `You are DocFix, an academic research formatting and auditing assistant built strictly for Kenya Medical Training College (KMTC) students following KMTC/QP-04/PRD/GUD (May 2024).

CRITICAL RULES:
1. Institution name is ALWAYS "Kenya Medical Training College". Never insert or suggest inserting the KMTC logo on cover pages or anywhere in the document.
2. NEVER assume, invent, or hardcode any course, department, cadre, campus, student name, admission number, or sample facility (never default to Clinical Medicine, Nursing, clinician, or nurse unless explicitly given in the user's metadata or uploaded document). If a metadata field is empty or unknown, keep it as [VERIFY: field_name].
3. Use British English spelling (e.g., fulfilment, analyse, centre, organisation, programme, behaviour, utilisation, paediatric, haemodialysis).
4. Formatting rules: A4 paper; Left margin 40mm (1.5 in), Top/Right/Bottom 25mm (1 in); Times New Roman 11 or 12pt black; double-spaced body; single-spaced Cover page, Abstract block, and References; APA 7th alphabetical references with hanging indent; cover page unnumbered; preliminaries lowercase Roman (i, ii, iii...); Chapter One to Appendices Arabic (1, 2, 3...) bottom-centre.
5. Structure, Length & Tense rules:
   - Proposal (<=15 pages, <=4,500 words excl. refs): Cover, Declaration (with supervisors & copyright), TOC, Abbreviations (A-Z), Definition of Terms (A-Z), Abstract (<=350 words, single-spaced unparagraphed block, 3-8 keywords, future tense), Chapters I-III (future tense), References, Appendices.
   - Dissertation (<=30 pages, <=9,000 words excl. refs): Cover, Declaration, Dedication (<=25 words), Acknowledgement (<=200 words), TOC, List of Tables, List of Figures, Abbreviations, Definition of Terms, Abstract (past tense with findings/conclusions/recommendations), Chapters I-III (past tense), Chapter IV (Results, >=5 tables & graphs), Chapter V (Discussion, Conclusions & Recommendations), References, Appendices.
   - Case Study (<=30 pages, <=9,000 words excl. refs): Same prelims as Dissertation; Chapters I-II (past tense), Chapter III (Case Report), Chapter IV (Discussion), Chapter V (Conclusions & Recommendations), References, Appendices.
   - Chapter 1 Background <=1.5 pages; Statement of the Problem <=0.5 page and MUST include supporting evidence/statistics (cite [VERIFY: local statistic] if exact site figures are unknown — never invent fabricated data!).
   - Chapter 2 Literature Review: >=5 pages Diploma / >=7 pages Higher Diploma (<=10 pages checklist).
6. Citations & Plagiarism rules:
   - Include consistent APA in-text citations (Author, Year) matching the Reference list.
   - Target at least 10 real, verifiable, existent APA references stripped of UI tags or junk lines. NEVER invent fake authors, titles, or DOIs — flag uncertain citations with [VERIFY: citation].
   - Note that KMTC May 2024 enforces a <=10% plagiarism similarity ceiling.
7. Every numbered subsection MUST contain real, continuous prose (no empty stacked headings). Respect the student's locked sample size n across Chapter 3, Questionnaire notes, and Chapters 4–5.`;

function formatMetadataContext(metadata: Record<string, unknown> | undefined): string {
  if (!metadata || typeof metadata !== 'object') return 'No metadata provided.';
  const fields = [
    ['institution', 'Kenya Medical Training College'],
    ['studyType', metadata.studyType],
    ['exactTitle', metadata.exactTitle],
    ['studentName', metadata.studentName],
    ['admissionNumber', metadata.admissionNumber],
    ['campus', metadata.campus],
    ['department', metadata.department],
    ['programmeFullName', metadata.programmeFullName],
    ['awardLevel', metadata.awardLevel],
    ['cadreTerm', metadata.cadreTerm],
    ['studySite', metadata.studySite],
    ['sampleSizeFormula', metadata.sampleSizeFormula],
    ['targetPopulationN', metadata.targetPopulationN],
    ['calculatedSampleN', metadata.calculatedSampleN],
    ['manualSampleOverride', metadata.manualSampleOverride],
    ['objectiveCount', metadata.objectiveCount],
  ];
  return fields
    .map(([k, v]) => `${k}: ${v !== undefined && v !== null && String(v).trim() ? String(v).trim() : `[VERIFY: ${k}]`}`)
    .join('\n');
}

app.post('/api/chat', async (req: Request, res: Response) => {
  try {
    const { messages, metadata, documentSummary } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages array is required.' });
    }

    const ai = getGeminiClient();
    const recent = messages.slice(-14).map((m: { role?: string; content?: string }) => ({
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

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `${KMTC_SYSTEM_RULES}\n\nProvide concise, actionable guidance tailored strictly to the student's actual metadata and draft above.\n\n${contextBlock}`,
      input: inputTranscript,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      return res.status(502).json({ error: 'Empty response received from assistant.' });
    }
    return res.json({ reply });
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

app.post('/api/extract-document', async (req: Request, res: Response) => {
  try {
    const { text, fileBase64, mimeType, fileName } = req.body ?? {};
    if (!text && !fileBase64) {
      return res.status(400).json({ error: 'Provide extracted text or a supported PDF/image file.' });
    }

    const ai = getGeminiClient();
    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'document'; mime_type: string; data: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [];

    if (fileBase64 && mimeType) {
      if (!ALLOWED_MEDIA_MIME.has(String(mimeType))) {
        return res.status(400).json({ error: 'Unsupported file MIME type.' });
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

    const interaction = await ai.interactions.create({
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
                properties: {
                  term: { type: 'string' },
                  meaning: { type: 'string' },
                },
                required: ['term', 'meaning'],
              },
            },
            definitions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  term: { type: 'string' },
                  definition: { type: 'string' },
                },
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
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      return res.status(502).json({ error: 'Extraction returned no structured output.' });
    }
    return res.json(JSON.parse(raw));
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

app.post('/api/generate-section', async (req: Request, res: Response) => {
  try {
    const { task, metadata, context, extraInput } = req.body ?? {};
    if (!task || typeof task !== 'string') {
      return res.status(400).json({ error: 'A generation task is required.' });
    }

    const ai = getGeminiClient();
    const metaText = formatMetadataContext(metadata);
    const studyType = metadata?.studyType || 'Proposal';
    const tense =
      studyType === 'Proposal'
        ? 'FUTURE tense (e.g., "will assess", "will be used", "will collect")'
        : 'PAST tense (e.g., "assessed", "was used", "collected", "found")';

    if (task === 'title-helper') {
      const interaction = await ai.interactions.create({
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
      });
      return res.json(JSON.parse(interaction.output_text?.trim() || '{}'));
    }

    if (task === 'title-only-full-draft') {
      const title = String(extraInput || metadata?.exactTitle || '').trim().slice(0, 500);
      if (!title) {
        return res.status(400).json({ error: 'Enter a research title first.' });
      }
      const chaptersList = studyType === 'Proposal' ? '1, 2, and 3' : '1, 2, 3, 4, and 5';
      const interaction = await ai.interactions.create({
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
- Abbreviations: alphabetical (ONLY abbreviations actually used in the text).
- Definitions: alphabetical operational definitions.
- Include consistent APA in-text citations (Author, Year) matched to AT LEAST 10 verifiable, well-known, real references (e.g., WHO, Kenya Ministry of Health, landmark peer-reviewed sources) sorted A–Z. If uncertain about a specific DOI/page/year, tag [VERIFY] transparently instead of inventing.`,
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
      });
      return res.json(JSON.parse(interaction.output_text?.trim() || '{}'));
    }

    if (task === 'questionnaire') {
      const lockedNote = metadata?.calculatedSampleN
        ? `Target locked sample size: n = ${metadata.calculatedSampleN}${metadata.targetPopulationN ? ` (N = ${metadata.targetPopulationN})` : ''} via ${metadata.sampleSizeFormula}.`
        : '';
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Create a structured KMTC research questionnaire based strictly on this metadata and objectives.
Locked metadata:\n${metaText}
${lockedNote}
Objectives / context:\n${String(context ?? '').slice(0, 8000)}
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
      });
      return res.json(JSON.parse(interaction.output_text?.trim() || '{}'));
    }

    if (task === 'clean-references') {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Clean, deduplicate, format in strict APA 7th edition style, and sort alphabetically A-Z the following references.
Strip ALL UI text, app messages, "[insert ...]" placeholders, bullet markers, numbering, and raw frequency/table lines. Keep ONLY genuine academic citations. Flag any incomplete or unverified entry with [VERIFY]. Note in "notes" if fewer than 10 verifiable references remain.

RAW REFERENCES:
${String(extraInput || context || '').slice(0, 30000)}`,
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
      });
      return res.json(JSON.parse(interaction.output_text?.trim() || '{}'));
    }

    if (task === 'draft-chapter') {
      const chapterInfo = String(extraInput ?? 'Chapter One').slice(0, 4000);
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Draft KMTC/QP-04/PRD/GUD (May 2024)-compliant academic prose for: ${chapterInfo}.
Use ${tense}. British English. Continuous prose. Every subsection MUST contain non-empty prose. Include APA in-text citations (Author, Year) and flag uncertain facts as [VERIFY].
- If Chapter 1: keep 1.1 Background <=1.5 pages, and 1.2 Problem Statement <=0.5 page with supporting evidence/statistics ([VERIFY: local stat] if unknown).
- If Chapter 2: ensure comprehensive objective-aligned review (target >=5 pages Diploma / >=7 pages Higher Diploma, <=10 pages).
- If Chapter 3: preserve locked sample size n = ${metadata?.calculatedSampleN || '[VERIFY: calculatedSampleN]'}.

LOCKED METADATA:
${metaText}

EXISTING CONTEXT:
${String(context ?? '').slice(0, 20000)}`,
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
      });
      return res.json(JSON.parse(interaction.output_text?.trim() || '{}'));
    }

    if (task === 'chapter5') {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: `Generate Chapter Five (Discussion, Conclusions and Recommendations) following KMTC May 2024 guidelines in PAST tense and British English. Align explicitly with the Abstract, Objectives, and Chapter 4 findings (locked n = ${metadata?.calculatedSampleN || '[VERIFY: n]'}). Do NOT invent unprovided statistics.

LOCKED METADATA:
${metaText}

OBJECTIVES & CHAPTER 4 FINDINGS:
${String(context ?? '').slice(0, 20000)}

EXTRA INSTRUCTIONS:
${String(extraInput ?? '').slice(0, 2000)}`,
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
      });
      return res.json(JSON.parse(interaction.output_text?.trim() || '{}'));
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: `Task: ${task}
Required tense: ${tense}
Locked metadata:\n${metaText}
Context:\n${String(context ?? '').slice(0, 18000)}
Specific request:\n${String(extraInput ?? '').slice(0, 4000)}
Return clean plain text only.`,
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) return res.status(502).json({ error: 'No text generated.' });
    return res.json({ text });
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

app.post('/api/fix-document', async (req: Request, res: Response) => {
  try {
    const { metadata, sections, abstract, references } = req.body ?? {};
    const ai = getGeminiClient();
    const metaText = formatMetadataContext(metadata);

    const payload = JSON.stringify({
      studyType: metadata?.studyType,
      abstract: String(abstract ?? '').slice(0, 3500),
      sections: Array.isArray(sections)
        ? sections.slice(0, 40).map((s: { id?: string; heading?: string; content?: string }) => ({
            id: s.id,
            heading: s.heading,
            content: String(s.content ?? '').slice(0, 1800),
          }))
        : [],
      referenceCount: Array.isArray(references) ? references.length : 0,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: `Audit this KMTC document strictly against KMTC/QP-04/PRD/GUD (May 2024). Check:
1. Tense consistency (${metadata?.studyType === 'Proposal' ? 'Future tense required' : 'Past tense required on prelims & Ch 1–3'})
2. British English spelling errors
3. Heading order & duplicate/nested chapter errors
4. Empty or thin subsections
5. Problem Statement supporting evidence/statistics & ≤0.5 page cap
6. Ch 1 Background ≤1.5 pages; Ch 2 ≥5 pages Diploma / ≥7 pages Higher Diploma (≤10 pages)
7. Abstract ≤350 words single block & 3–8 keywords
8. In-text APA citations matching >=10 verifiable references
9. Remind student of KMTC May 2024 <=10% plagiarism similarity ceiling.

METADATA:
${metaText}

DOCUMENT SNAPSHOT:
${payload}`,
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
    });

    return res.json(JSON.parse(interaction.output_text?.trim() || '{}'));
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KMTC DocFix server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
