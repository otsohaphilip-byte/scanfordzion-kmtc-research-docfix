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
5. Structure & Tense rules:
   - Proposal (<=15 pages, <=4,500 words excl. refs): Cover, Declaration (with supervisors & copyright), TOC, Abbreviations (A-Z), Definition of Terms (A-Z), Abstract (<=350 words, single-spaced unparagraphed block, 3-8 keywords, future tense), Chapters I-III (future tense), References, Appendices. NO Dedication page in Proposal.
   - Dissertation (<=30 pages, <=9,000 words excl. refs): Cover, Declaration, Dedication (<=25 words), Acknowledgement (<=200 words), TOC, List of Tables, List of Figures, Abbreviations, Definition of Terms, Abstract (past tense with findings/conclusions/recommendations), Chapters I-III (past tense), Chapter IV (Results), Chapter V (Discussion, Conclusions & Recommendations), References, Appendices.
   - Case Study (<=30 pages, <=9,000 words excl. refs): Same prelims as Dissertation; Chapters I-II (past tense), Chapter III (Case Report), Chapter IV (Discussion), Chapter V (Conclusions & Recommendations), References, Appendices.
6. Every numbered subsection MUST contain real, continuous prose (no empty stacked headings). Keep sentences concise (target ~15 words where natural). Never fabricate citations or maps.
7. Clean references strictly: strip any placeholder tags, UI text, frequency counts, or junk lines.`;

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
    ['objectiveCount', metadata.objectiveCount],
  ];
  return fields
    .map(([k, v]) => `${k}: ${v && String(v).trim() ? String(v).trim() : `[VERIFY: ${k}]`}`)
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
      system_instruction: `${KMTC_SYSTEM_RULES}\n\nProvide concise, actionable guidance tailored strictly to the student's actual metadata and draft above. If the student asks you to draft text, provide clean KMTC-compliant prose with exact tense and zero fabricated course defaults.\n\n${contextBlock}`,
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
- Copy the student's actual text, course, department, facility, and respondent numbers EXACTLY as they appear in the document.
- If a field is NOT present in the document, return an empty string "" — DO NOT guess, assume, or fill in defaults like "Nursing" or "Clinical Medicine".
- Return ONLY clean references stripped of UI tags or placeholder lines.
- Separate prose cleanly by section key where recognized.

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
    const tense =
      metadata?.studyType === 'Proposal'
        ? 'FUTURE tense (e.g., "will assess", "will be used", "will collect")'
        : 'PAST tense (e.g., "assessed", "was used", "collected", "found")';

    let prompt = '';
    if (task === 'title-helper') {
      prompt = `Evaluate and improve the following research title according to KMTC/QP-04/PRD/GUD (May 2024).
Current title/topic: "${String(extraInput || metadata?.exactTitle || '').slice(0, 600)}"
Locked metadata:\n${metaText}

Return a JSON object with:
- critique: brief honest evaluation (word count, clarity, variables, study site, population)
- wordCount: integer word count of current title
- suggestions: array of 4 strong, focused, researchable titles strictly between 15 and 20 words each, naming variables/topic, target group, and study site (use [VERIFY: studySite] if missing — NEVER guess a facility or course!).`;
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: prompt,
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

    if (task === 'questionnaire') {
      prompt = `Create a structured KMTC research questionnaire based strictly on this metadata and objectives.
Locked metadata:\n${metaText}
Objectives / context:\n${String(context ?? '').slice(0, 8000)}
Extra instructions:\n${String(extraInput ?? '').slice(0, 2000)}

Include Section A (Socio-demographic characteristics) and sections aligned with each objective. Use clear response options (single-choice, Likert scale, or short open-ended). Output JSON.`;
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              instructions: { type: 'string' },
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
      prompt = `Clean, deduplicate, format in strict APA 7th edition style, and sort alphabetically A-Z the following references.
Strip ALL UI text, app messages, "[insert ...]" placeholders, bullet markers, numbering, and raw frequency/table lines. Keep ONLY genuine academic citations.

RAW REFERENCES:
${String(extraInput || context || '').slice(0, 30000)}`;
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: prompt,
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
      prompt = `Draft KMTC/QP-04/PRD/GUD (May 2024)-compliant academic prose for: ${chapterInfo}.
Use ${tense}.
Use British English. Continuous prose (avoid bullet lists except where listing numbered SMART objectives/research questions). Every subsection MUST have substantial, clear prose (no empty headings). Do NOT fabricate citations — cite cautiously with [VERIFY: citation] when exact study details are needed.

LOCKED METADATA:
${metaText}

EXISTING CONTEXT / NOTES:
${String(context ?? '').slice(0, 20000)}

Return JSON with sections (id, chapter, heading, content) and optional abbreviations, definitions, and specificObjectives.`;
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: prompt,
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
      prompt = `Generate Chapter Five (Discussion, Conclusions and Recommendations) following KMTC May 2024 guidelines in PAST tense and British English.
Base every point strictly on the provided metadata, objectives, and Chapter 4 findings. Do NOT invent statistical figures not supplied.

LOCKED METADATA:
${metaText}

OBJECTIVES & CHAPTER 4 FINDINGS:
${String(context ?? '').slice(0, 20000)}

EXTRA INSTRUCTIONS:
${String(extraInput ?? '').slice(0, 2000)}`;
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: KMTC_SYSTEM_RULES,
        input: prompt,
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

    // Generic prose helper (abstract, dedication, acknowledgement, chapter4 narrative, polish)
    prompt = `Task: ${task}
Required tense: ${tense}
Locked metadata:\n${metaText}
Context:\n${String(context ?? '').slice(0, 18000)}
Specific request:\n${String(extraInput ?? '').slice(0, 4000)}

Follow KMTC May 2024 limits strictly:
- If abstract: <=350 words, single-spaced, ONE single unparagraphed block of prose, British English.
- If dedication: <=25 words.
- If acknowledgement: <=200 words.
- If chapter4-narrative: describe the exact numbers/percentages provided without altering them.
Return clean plain text only (no markdown fences or extra commentary).`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: KMTC_SYSTEM_RULES,
      input: prompt,
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      return res.status(502).json({ error: 'No text generated.' });
    }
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
1. Tense consistency (${metadata?.studyType === 'Proposal' ? 'Future tense required' : 'Past tense required'})
2. British English spelling errors
3. Heading order & duplicate/nested chapter errors
4. Empty or very thin subsections
5. Abstract word count (<=350 words, single block)
6. Missing metadata placeholders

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
