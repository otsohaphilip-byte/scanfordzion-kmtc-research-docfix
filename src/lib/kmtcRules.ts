import {
  ChecklistItem,
  ComplianceCheckItem,
  DocStats,
  DocumentSection,
  DraftDocument,
  MetadataState,
  SampleFormula,
  StudyType,
} from '../types/kmtc';

export const KMTC_INSTITUTION = 'Kenya Medical Training College';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

/**
 * Strips any redundant leading "Department of" so we never render
 * "Department of Department of Clinical Medicine".
 */
export function stripDepartmentPrefix(dept: string | undefined | null): string {
  let clean = String(dept ?? '').replace(/\s+/g, ' ').trim();
  while (/^department\s+of\s+/i.test(clean)) {
    clean = clean.replace(/^department\s+of\s+/i, '').trim();
  }
  return clean;
}

/**
 * Returns a single, clean "Department of X" label with zero duplication.
 */
export function formatDepartmentLabel(dept: string | undefined | null, fallback = ''): string {
  const bare = stripDepartmentPrefix(dept);
  if (bare) return `Department of ${bare}`;
  return fallback;
}

/**
 * Normalizes an award level (e.g. "Diploma in ..." -> "Diploma") so we never
 * duplicate "Diploma in Diploma in ...".
 */
export function cleanAwardLevel(award: string | undefined | null): string {
  let clean = String(award ?? '').replace(/\s+/g, ' ').trim();
  clean = clean.replace(/\s+(?:in|of)\s+.*$/i, '').trim();
  return clean;
}

/**
 * Strips any redundant leading award prefix ("Diploma in ", "Higher Diploma in ",
 * "Certificate in ", "Bachelor of ") from programmeFullName so cover/declaration
 * statements never render "Diploma in Diploma in ...".
 */
export function stripProgrammePrefix(programme: string | undefined | null): string {
  let clean = String(programme ?? '').replace(/\s+/g, ' ').trim();
  let prev = '';
  while (clean !== prev) {
    prev = clean;
    clean = clean
      .replace(/^(?:higher\s+diploma|diploma|certificate|bachelor(?:'s)?(?:\s+of\s+science)?|degree)\s+(?:in|of)\s+/i, '')
      .trim();
  }
  return clean;
}

/**
 * Returns a single, non-duplicated award + programme string
 * (e.g., "Diploma in Kenya Registered Community Health Nursing").
 */
export function formatAwardProgrammeLabel(
  award: string | undefined | null,
  programme: string | undefined | null,
  fallback = 'the registered programme'
): string {
  const a = cleanAwardLevel(award);
  const p = stripProgrammePrefix(programme);
  if (a && p) return `${a} in ${p}`;
  if (p) return p;
  if (a) return a;
  return fallback;
}

/**
 * Strips raw internal parser/template artifacts (e.g., "ch1_intro", [VERIFY: ...],
 * leaked copyright notices, markdown fences) from prose and headings.
 */
export function stripRawArtifacts(text: string | undefined | null): string {
  if (!text) return '';
  return String(text)
    // Remove raw internal section keys like ch1_intro, ch2_lit_review, ch4_results
    .replace(/\bch[1-5]_[a-z0-9_]+\b/gi, '')
    // Remove ALL [VERIFY: ...] placeholder tags
    .replace(/\[VERIFY:[^\]]*\]/gi, '')
    // Remove stray copyright notices
    .replace(/(?:©|\(c\))\s*copyright[^\n]*/gi, '')
    .replace(/\ball\s+rights\s+reserved\.?/gi, '')
    // Remove raw markdown code fences if leaked from pasted output
    .replace(/```[a-z]*\s*/gi, '')
    .replace(/```/g, '')
    // Collapse stray double spaces left by removals
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Cleans a section heading: removes duplicate/mismatched numeric prefixes
 * (e.g. "1.5.1 1.5.1 Specific Objectives" -> "Specific Objectives",
 * "3.8.2 3.7.2 Data Analysis" -> "Data Analysis").
 */
export function cleanHeadingText(heading: string | undefined | null): string {
  let h = stripRawArtifacts(heading);
  // Repeatedly strip leading numeric markers like "1.", "1.5", "1.5.1", "5.1.1:"
  let prev = '';
  while (h !== prev) {
    prev = h;
    h = h
      .replace(/^\s*(?:chapter\s+(?:one|two|three|four|five|\d+)\s*[:\-–.]?\s*)/i, '')
      .replace(/^\s*\d+(?:\.\d+){0,3}\s*[:\-–.)]?\s*/, '')
      .replace(/^\s*\[VERIFY:[^\]]*\]\s*/i, '')
      .trim();
  }
  return h;
}

/**
 * Sanitizes an export base filename (e.g. "Mary_Wanjiru_KMTC_Proposal").
 */
export function sanitizeExportFileName(
  customName: string | undefined | null,
  fallbackTitle: string | undefined | null,
  studyType: string,
  ext: 'docx' | 'doc'
): string {
  const raw = (customName ?? '').trim() || (fallbackTitle ?? '').trim() || `KMTC_${studyType}`;
  // Remove any trailing .docx / .doc so user can type either with or without extension
  const withoutExt = raw.replace(/\.(docx|doc)$/i, '').trim();
  const safe = withoutExt
    .replace(/[^a-zA-Z0-9_\- ]+/g, '_')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return `${safe || 'KMTC_Document'}.${ext}`;
}

export function createEmptyMetadata(defaults?: Partial<MetadataState>): MetadataState {
  const currentYear = String(new Date().getFullYear());
  return {
    studentName: '',
    admissionNumber: '',
    campus: '',
    department: '',
    programmeFullName: '',
    awardLevel: '',
    cadreTerm: '',
    studyType: defaults?.studyType ?? 'Proposal',
    exactTitle: '',
    studySite: '',
    objectiveCount: 3,
    sampleSizeFormula: defaults?.sampleSizeFormula ?? 'Yamane',
    targetPopulationN: '',
    calculatedSampleN: '',
    manualSampleOverride: false,
    marginOfError: '0.05',
    proportionP: '0.5',
    zScore: '1.96',
    bodyAlignment: defaults?.bodyAlignment ?? 'justified',
    submissionDate: '',
    supervisor1Name: '',
    supervisor1Dept: '',
    supervisor2Name: '',
    supervisor2Dept: '',
    year: currentYear,
  };
}

export function getBlueprintSections(studyType: StudyType): DocumentSection[] {
  const baseCh1: DocumentSection[] = [
    { id: '1.1', chapter: 1, number: '1.1', heading: 'Background to the study', content: '' },
    { id: '1.2', chapter: 1, number: '1.2', heading: 'Statement of the research problem', content: '' },
    { id: '1.3', chapter: 1, number: '1.3', heading: 'Justification', content: '' },
    { id: '1.4', chapter: 1, number: '1.4', heading: 'Research questions', content: '' },
    { id: '1.5', chapter: 1, number: '1.5', heading: 'Objectives', content: '' },
    { id: '1.5.1', chapter: 1, number: '1.5.1', heading: 'Broad objective', content: '' },
    { id: '1.5.2', chapter: 1, number: '1.5.2', heading: 'Specific objectives', content: '' },
    { id: '1.6', chapter: 1, number: '1.6', heading: 'Scope and limitations', content: '' },
    { id: '1.7', chapter: 1, number: '1.7', heading: 'Theoretical and conceptual framework', content: '' },
  ];

  const baseCh2: DocumentSection[] = [
    { id: '2.1', chapter: 2, number: '2.1', heading: 'Overview of related literature', content: '' },
    { id: '2.2', chapter: 2, number: '2.2', heading: 'Review aligned to specific objectives', content: '' },
    { id: '2.3', chapter: 2, number: '2.3', heading: 'Empirical studies and research gaps', content: '' },
    { id: '2.4', chapter: 2, number: '2.4', heading: 'Summary of literature review', content: '' },
  ];

  if (studyType === 'Case Study') {
    return [
      ...baseCh1,
      ...baseCh2,
      { id: '3.1', chapter: 3, number: '3.1', heading: 'Chief complaints and history of presenting illness', content: '' },
      { id: '3.2', chapter: 3, number: '3.2', heading: 'Past medical and family socio-economic history', content: '' },
      { id: '3.3', chapter: 3, number: '3.3', heading: 'System inquiry and physical examination', content: '' },
      { id: '3.4', chapter: 3, number: '3.4', heading: 'Investigations and progress findings', content: '' },
      { id: '3.5', chapter: 3, number: '3.5', heading: 'Management and follow-up plan', content: '' },
      { id: '4.1', chapter: 4, number: '4.1', heading: 'Presentation of case findings', content: '' },
      { id: '5.1', chapter: 5, number: '5.1', heading: 'Introduction', content: '' },
      { id: '5.2', chapter: 5, number: '5.2', heading: 'Discussion', content: '' },
      { id: '5.3', chapter: 5, number: '5.3', heading: 'Conclusions', content: '' },
      { id: '5.4', chapter: 5, number: '5.4', heading: 'Recommendations', content: '' },
      { id: '5.5', chapter: 5, number: '5.5', heading: 'Summary', content: '' },
    ];
  }

  const baseCh3: DocumentSection[] = [
    { id: '3.1', chapter: 3, number: '3.1', heading: 'Study setting', content: '' },
    { id: '3.2', chapter: 3, number: '3.2', heading: 'Study design', content: '' },
    { id: '3.3', chapter: 3, number: '3.3', heading: 'Study population', content: '' },
    { id: '3.4', chapter: 3, number: '3.4', heading: 'Inclusion and exclusion criteria', content: '' },
    { id: '3.5', chapter: 3, number: '3.5', heading: 'Variables', content: '' },
    { id: '3.6', chapter: 3, number: '3.6', heading: 'Sampling techniques', content: '' },
    { id: '3.7', chapter: 3, number: '3.7', heading: 'Sample size determination', content: '' },
    { id: '3.8', chapter: 3, number: '3.8', heading: 'Development of data collection tool', content: '' },
    { id: '3.9', chapter: 3, number: '3.9', heading: 'Data collection process', content: '' },
    { id: '3.10', chapter: 3, number: '3.10', heading: 'Pre-testing, validity and reliability', content: '' },
    { id: '3.11', chapter: 3, number: '3.11', heading: 'Data analysis', content: '' },
    { id: '3.12', chapter: 3, number: '3.12', heading: 'Ethical considerations', content: '' },
  ];

  if (studyType === 'Proposal') {
    return [...baseCh1, ...baseCh2, ...baseCh3];
  }

  return [
    ...baseCh1,
    ...baseCh2,
    ...baseCh3,
    { id: '4.1', chapter: 4, number: '4.1', heading: 'Response rate', content: '' },
    { id: '4.2', chapter: 4, number: '4.2', heading: 'Socio-demographic characteristics of respondents', content: '' },
    { id: '4.3', chapter: 4, number: '4.3', heading: 'Findings aligned to specific objectives', content: '' },
    { id: '4.4', chapter: 4, number: '4.4', heading: 'Summary of key findings', content: '' },
    { id: '5.1', chapter: 5, number: '5.1', heading: 'Introduction', content: '' },
    { id: '5.2', chapter: 5, number: '5.2', heading: 'Discussion', content: '' },
    { id: '5.3', chapter: 5, number: '5.3', heading: 'Conclusions', content: '' },
    { id: '5.4', chapter: 5, number: '5.4', heading: 'Recommendations', content: '' },
    { id: '5.5', chapter: 5, number: '5.5', heading: 'Summary', content: '' },
  ];
}

// Preliminary/foreign headings strictly banned inside chapter bodies
const BANNED_IN_CHAPTER_HEADING =
  /^(?:table\s+of\s+contents?|list\s+of\s+tables?|list\s+of\s+figures?|abbreviations?\b|acronyms?\b|definition\s+of\s+terms?|abstract|declaration|dedication|acknowledgement|references?|bibliography|appendi(?:x|ces))\b/i;

function parseSectionTuple(num: string): number[] {
  return num
    .split('.')
    .map((p) => Number(p))
    .filter((n) => Number.isFinite(n));
}

function compareSectionNumbers(a: string, b: string): number {
  const pa = parseSectionTuple(a);
  const pb = parseSectionTuple(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? -1;
    const vb = pb[i] ?? -1;
    if (va !== vb) return va - vb;
  }
  return a.localeCompare(b);
}

/**
 * Removes preliminary/foreign headings from chapter prose (e.g. a stray
 * TABLE OF CONTENTS, LIST OF TABLES, or another CHAPTER heading pasted
 * inside Chapter 5).
 */
export function stripForeignHeadingsFromProse(content: string, chapter: number): string {
  if (!content) return '';
  const cleaned = stripRawArtifacts(content);
  const lines = cleaned.split('\n');
  const out: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    // Ban standalone preliminary page headers inside chapters
    if (
      /^(?:TABLE\s+OF\s+CONTENTS|LIST\s+OF\s+TABLES|LIST\s+OF\s+FIGURES|ABSTRACT|DECLARATION|DEDICATION|ACKNOWLEDGEMENT|ACKNOWLEDGEMENTS|ABBREVIATIONS,\s+ACRONYMS\s+AND\s+SYMBOLS|DEFINITION\s+OF\s+TERMS)\s*$/i.test(
        trimmed
      )
    ) {
      continue;
    }
    // Ban pasted dotted TOC / LOT / LOF leader lines inside chapter prose (especially 1.1)
    if (
      /\.{3,}\s*(?:[ivx]{1,4}|\d{1,3})\s*$/i.test(trimmed) ||
      /^(?:DECLARATION|DEDICATION|ACKNOWLEDGEMENT|TABLE\s+OF\s+CONTENTS|LIST\s+OF\s+TABLES|LIST\s+OF\s+FIGURES|ABSTRACT|CHAPTER\s+(?:ONE|TWO|THREE|FOUR|FIVE|\d+))\s+\.{2,}/i.test(
        trimmed
      )
    ) {
      continue;
    }
    // Ban pasted cover / declaration / signature / copyright lines bleeding into chapter prose
    if (
      /^(?:signature|sign|student\s+signature|supervisor\s+signature|admission\s+(?:no\.?|number)|registration\s+(?:no\.?|number))\s*[:\-_]/i.test(
        trimmed
      ) ||
      /^_{4,}$/.test(trimmed) ||
      /^(?:©|\(c\))\s*copyright\b/i.test(trimmed) ||
      /^all\s+rights\s+reserved\.?$/i.test(trimmed) ||
      /^a\s+research\s+(?:proposal|dissertation)\s+submitted\s+to\s+kenya\s+medical\s+training\s+college\b/i.test(
        trimmed
      )
    ) {
      continue;
    }
    // Ban standalone lowercase Roman page index markers pasted into prose
    if (/^[ivx]{1,4}$/.test(trimmed) && chapter === 1) {
      continue;
    }
    // Ban a different chapter's top-level heading appearing inside this chapter
    const foreignChMatch = trimmed.match(/^CHAPTER\s+(ONE|TWO|THREE|FOUR|FIVE|1|2|3|4|5)\b/i);
    if (foreignChMatch) {
      const chMap: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5 };
      const hit = chMap[foreignChMatch[1].toUpperCase()];
      if (hit && hit !== chapter) continue;
    }
    // Fix duplicated inline subheading numbers like "1.5.1 1.5.1 Title" -> "1.5.1 Title"
    const dedupLine = line.replace(
      /^(\s*)(\d+(?:\.\d+){1,3})\s+\2\b/,
      '$1$2'
    );
    out.push(dedupLine);
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Enforces strict KMTC chapter separation, zero section mixing, zero duplicate
 * headings, and sequential numbering (e.g., 1.1, 1.2, ..., 1.5.1, 1.5.2, ...
 * 5.1, 5.2, 5.2.1, 5.3, 5.4, 5.5).
 */
export function sanitizeAndOrderSections(
  rawSections: DocumentSection[],
  studyType: StudyType
): DocumentSection[] {
  const activeChapters = new Set(getActiveChapters(studyType));
  const blueprint = getBlueprintSections(studyType);
  const byKey = new Map<string, DocumentSection>();

  for (const s of rawSections) {
    const ch = Number(s.chapter);
    if (!Number.isFinite(ch) || ch < 1 || ch > 5) continue;
    // Allow keeping Ch 4–5 in state if Proposal has existing data only as non-rendered, or keep active
    if (!activeChapters.has(ch) && !s.content?.trim()) continue;

    const cleanHeading = cleanHeadingText(s.heading);
    // Hard ban: preliminary sections / foreign chapter headings inside chapters
    if (BANNED_IN_CHAPTER_HEADING.test(cleanHeading)) continue;

    // Normalize section number to always begin with its chapter number
    let rawNum = String(s.number || s.id || '').trim();
    // Collapse duplicate number token like "3.8.2 3.7.2"
    const numMatch = rawNum.match(/^(\d+(?:\.\d+){0,3})/);
    let num = numMatch ? numMatch[1] : `${ch}.1`;
    const parts = num.split('.');
    if (Number(parts[0]) !== ch) {
      // Force number under its owning chapter instead of allowing cross-chapter mixing (e.g. 5.1.1 under 5.2)
      parts[0] = String(ch);
      num = parts.join('.');
    }
    // Never allow a single-integer number like "5" as a subsection; bump to "5.1"
    if (parts.length === 1) num = `${ch}.1`;

    const cleanContent = stripForeignHeadingsFromProse(s.content || '', ch);
    const key = `${ch}:${num}`;
    const existing = byKey.get(key);
    if (existing) {
      // Merge non-duplicate prose instead of creating duplicate headings
      if (cleanContent && cleanContent !== existing.content) {
        if (!existing.content.trim()) {
          existing.content = cleanContent;
        } else if (!existing.content.includes(cleanContent)) {
          existing.content = `${existing.content}\n\n${cleanContent}`;
        }
      }
      if (!existing.heading.trim() && cleanHeading) {
        existing.heading = cleanHeading;
      }
    } else {
      byKey.set(key, {
        id: num,
        chapter: ch,
        number: num,
        heading: cleanHeading || `Section ${num}`,
        content: cleanContent,
      });
    }
  }

  // Ensure every blueprint section exists (without overwriting populated sections)
  for (const bp of blueprint) {
    const key = `${bp.chapter}:${bp.number}`;
    if (!byKey.has(key)) {
      byKey.set(key, { ...bp });
    }
  }

  // Sort strictly by chapter, then numerical tuple (1.1 < 1.2 < ... < 1.5 < 1.5.1 < 1.5.2 < 1.6)
  const ordered = Array.from(byKey.values()).sort((a, b) => {
    if (a.chapter !== b.chapter) return a.chapter - b.chapter;
    return compareSectionNumbers(a.number, b.number);
  });

  // Final pass: prevent impossible subsection placement (e.g., 5.2.1 before 5.2)
  // and ensure clean parent numbering
  const fixed: DocumentSection[] = [];
  const lastSeenHeadingByCh = new Map<number, Set<string>>();

  for (const sec of ordered) {
    const seenHeadings = lastSeenHeadingByCh.get(sec.chapter) ?? new Set<string>();
    const normH = sec.heading.toLowerCase().trim();
    // Skip empty duplicate heading stubs within the same chapter
    if (!sec.content.trim() && normH && seenHeadings.has(normH)) continue;
    if (normH) seenHeadings.add(normH);
    lastSeenHeadingByCh.set(sec.chapter, seenHeadings);
    fixed.push(sec);
  }

  return fixed;
}

/**
 * Normalizes a full DraftDocument (safe for migrating older localStorage drafts).
 */
export function normalizeDraft(draft: DraftDocument): DraftDocument {
  const studyType: StudyType =
    draft.metadata?.studyType === 'Dissertation' || draft.metadata?.studyType === 'Case Study'
      ? draft.metadata.studyType
      : 'Proposal';

  const cleanMeta: MetadataState = {
    ...createEmptyMetadata({ studyType }),
    ...(draft.metadata || {}),
    studyType,
    studentName: stripRawArtifacts(draft.metadata?.studentName),
    admissionNumber: stripRawArtifacts(draft.metadata?.admissionNumber),
    campus: stripRawArtifacts(draft.metadata?.campus),
    department: stripDepartmentPrefix(stripRawArtifacts(draft.metadata?.department)),
    awardLevel: cleanAwardLevel(stripRawArtifacts(draft.metadata?.awardLevel)),
    programmeFullName: stripProgrammePrefix(stripRawArtifacts(draft.metadata?.programmeFullName)),
    studySite: stripRawArtifacts(draft.metadata?.studySite),
    supervisor1Name: stripRawArtifacts(draft.metadata?.supervisor1Name),
    supervisor1Dept: stripDepartmentPrefix(stripRawArtifacts(draft.metadata?.supervisor1Dept)),
    supervisor2Name: stripRawArtifacts(draft.metadata?.supervisor2Name),
    supervisor2Dept: stripDepartmentPrefix(stripRawArtifacts(draft.metadata?.supervisor2Dept)),
    exactTitle: stripRawArtifacts(draft.metadata?.exactTitle),
  };

  // Deduplicate references A-Z cleanly
  const { cleaned: dedupRefs } = cleanReferencesList(Array.isArray(draft.references) ? draft.references : []);

  const rawAck = stripRawArtifacts(draft.acknowledgement)
    .replace(/_{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    ...draft,
    metadata: cleanMeta,
    abstract: stripRawArtifacts(draft.abstract).replace(/\s*\n+\s*/g, ' ').trim(),
    dedication: stripRawArtifacts(draft.dedication),
    acknowledgement: rawAck || getDefaultAcknowledgement(cleanMeta),
    sections: sanitizeAndOrderSections(Array.isArray(draft.sections) ? draft.sections : [], studyType),
    references: dedupRefs,
    appendices: {
      workPlanTitle: draft.appendices?.workPlanTitle || 'Appendix I: Work Plan / Gantt chart',
      workPlanColumns:
        Array.isArray(draft.appendices?.workPlanColumns) && draft.appendices.workPlanColumns.length > 0
          ? draft.appendices.workPlanColumns
          : ['Month 1', 'Month 2', 'Month 3', 'Month 4', 'Month 5', 'Month 6'],
      workPlanRows: Array.isArray(draft.appendices?.workPlanRows) ? draft.appendices.workPlanRows : [],
      workPlanNotes: stripRawArtifacts(draft.appendices?.workPlanNotes) || undefined,
      uploadedWorkPlanTable: draft.appendices?.uploadedWorkPlanTable,
      budgetTitle: draft.appendices?.budgetTitle || 'Appendix II: Estimated Budget',
      budgetRows: Array.isArray(draft.appendices?.budgetRows) ? draft.appendices.budgetRows : [],
      uploadedBudgetTable: draft.appendices?.uploadedBudgetTable,
      participantInfoSheet: stripRawArtifacts(draft.appendices?.participantInfoSheet || ''),
      consentForm: stripRawArtifacts(draft.appendices?.consentForm || ''),
      approvalLetters: Array.isArray(draft.appendices?.approvalLetters) ? draft.appendices.approvalLetters : [],
      studyAreaMaps: Array.isArray(draft.appendices?.studyAreaMaps) ? draft.appendices.studyAreaMaps : [],
    },
  };
}

export function createEmptyDraft(
  studyType: StudyType = 'Proposal',
  defaults?: Partial<MetadataState>
): DraftDocument {
  const now = new Date().toISOString();
  return {
    id: uid('draft'),
    fileName: 'Untitled_KMTC_Draft',
    pinned: false,
    createdAt: now,
    updatedAt: now,
    metadata: createEmptyMetadata({ ...defaults, studyType }),
    abstract: '',
    keywords: '',
    dedication: '',
    acknowledgement: '',
    broadObjective: '',
    specificObjectives: [],
    researchQuestions: [],
    abbreviations: [],
    definitions: [],
    sections: getBlueprintSections(studyType),
    chapter4Tables: [],
    isIllustrativeDataMode: false,
    references: [],
    questionnaire: null,
    appendices: {
      workPlanTitle: 'Appendix I: Work Plan / Gantt chart',
      workPlanColumns: ['Month 1', 'Month 2', 'Month 3', 'Month 4', 'Month 5', 'Month 6'],
      workPlanRows: [
        { id: uid('wp'), activity: 'Concept development & title approval', months: [true, false, false, false, false, false] },
        { id: uid('wp'), activity: 'Proposal writing & literature review', months: [true, true, false, false, false, false] },
        { id: uid('wp'), activity: 'Departmental defence & ethics approval', months: [false, true, true, false, false, false] },
        { id: uid('wp'), activity: 'Pre-testing & data collection', months: [false, false, true, true, false, false] },
        { id: uid('wp'), activity: 'Data analysis & report writing', months: [false, false, false, true, true, false] },
        { id: uid('wp'), activity: 'Submission & final defence', months: [false, false, false, false, true, true] },
      ],
      budgetTitle: 'Appendix II: Estimated Budget',
      budgetRows: [],
      participantInfoSheet: '',
      consentForm: '',
      approvalLetters: [],
      studyAreaMaps: [],
    },
    signatures: {
      studentSigned: false,
      supervisor1Signed: false,
      supervisor2Signed: false,
    },
    completedFixes: [],
  };
}

export function syncField(value: string | undefined | null, _fieldLabel?: string, fallback = ''): string {
  const cleaned = stripRawArtifacts(value ?? '').trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Default KMTC Acknowledgement: ONE short, simple paragraph thanking ONLY
 * the college/campus for academic support. ZERO supervisor mentions, ZERO
 * blank dashes (____), and ZERO fill-in names or extra places.
 */
export function getDefaultAcknowledgement(meta: MetadataState): string {
  const rawCampus = (meta.campus || '').trim().replace(/^KMTC\s+/i, '').replace(/\s*campus$/i, '').trim();
  const institution = rawCampus ? `${KMTC_INSTITUTION}, ${rawCampus} Campus` : KMTC_INSTITUTION;
  return `I acknowledge ${institution} for the academic support, learning resources, and guidance provided throughout the development of this study.`;
}

export function countWords(text: string | undefined | null): number {
  const cleaned = (text ?? '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function countInTextCitations(text: string): number {
  if (!text.trim()) return 0;
  const paren =
    text.match(
      /\([A-Z][A-Za-z&.\s'-]{1,50},\s*(?:19|20)\d{2}[a-z]?(?:;\s*[A-Z][A-Za-z&.\s'-]{1,50},\s*(?:19|20)\d{2}[a-z]?)*\)/g
    ) ?? [];
  const narrative = text.match(/\b[A-Z][A-Za-z'-]+(?:\s+et\s+al\.)?\s+\((?:19|20)\d{2}[a-z]?\)/g) ?? [];
  return paren.length + narrative.length;
}

export function isUnverifiedReference(ref: string): boolean {
  const lower = ref.toLowerCase();
  const hasYear = /\b(19|20)\d{2}[a-z]?\b/.test(ref);
  return (
    !hasYear ||
    lower.includes('[verify') ||
    lower.includes('unverified') ||
    lower.includes('doi pending') ||
    lower.includes('tbd') ||
    lower.includes('lorem') ||
    lower.includes('placeholder')
  );
}

export function getSubmissionStatement(meta: MetadataState): string {
  const awardProg = formatAwardProgrammeLabel(
    meta.awardLevel,
    meta.programmeFullName,
    'the registered programme'
  );
  if (meta.studyType === 'Dissertation') {
    return `A research dissertation submitted to ${KMTC_INSTITUTION} for the award of ${awardProg}.`;
  }
  if (meta.studyType === 'Case Study') {
    return `A case study submitted to ${KMTC_INSTITUTION} for the award of ${awardProg}.`;
  }
  return `A research proposal submitted to ${KMTC_INSTITUTION} in partial fulfilment of the requirements for the award of ${awardProg}.`;
}

export function getDeclarationStatement(meta: MetadataState): string {
  const awardClean = cleanAwardLevel(meta.awardLevel);
  const award = awardClean ? awardClean.toLowerCase() : 'diploma or certificate';
  const label =
    meta.studyType === 'Dissertation'
      ? 'dissertation'
      : meta.studyType === 'Case Study'
      ? 'case study'
      : 'proposal';
  return `This ${label} is my original work and has not been presented for a ${award} in any other institution.`;
}

export function getChapterHeading(chapter: number, studyType: StudyType): string {
  if (chapter === 1) return 'CHAPTER ONE: INTRODUCTION';
  if (chapter === 2) return 'CHAPTER TWO: LITERATURE REVIEW';
  if (chapter === 3) {
    return studyType === 'Case Study'
      ? 'CHAPTER THREE: CASE REPORT'
      : 'CHAPTER THREE: MATERIALS AND METHODS';
  }
  if (chapter === 4) {
    return studyType === 'Case Study'
      ? 'CHAPTER FOUR: DISCUSSION'
      : 'CHAPTER FOUR: RESULTS';
  }
  return 'CHAPTER FIVE: DISCUSSION, CONCLUSIONS AND RECOMMENDATIONS';
}

export function getActiveChapters(studyType: StudyType): number[] {
  return studyType === 'Proposal' ? [1, 2, 3] : [1, 2, 3, 4, 5];
}

export interface SampleSizeCalculationResult {
  formula: SampleFormula;
  N: number | null;
  e: number;
  p: number;
  z: number;
  nRaw: number;
  nFinal: number;
  usedFpc: boolean;
  stepsText: string;
  warning?: string;
}

export function calculateSampleSize(
  formula: SampleFormula,
  populationInput: string,
  marginInput = '0.05',
  proportionInput = '0.5',
  zInput = '1.96',
  manualSampleInput = ''
): SampleSizeCalculationResult {
  const Nparsed = Number(populationInput);
  const N = Number.isFinite(Nparsed) && Nparsed > 0 ? Math.round(Nparsed) : null;
  const e = Math.min(0.2, Math.max(0.01, Number(marginInput) || 0.05));
  const p = Math.min(0.99, Math.max(0.01, Number(proportionInput) || 0.5));
  const q = Number((1 - p).toFixed(4));
  const z = Number(zInput) || 1.96;

  // Hard ceiling: strictly n < 100 AND n <= N whenever N > 0
  const maxAllowed = N !== null && N > 0 ? Math.min(99, N) : 99;

  if (formula === 'Manual') {
    const rawManual = Math.max(0, Math.round(Number(manualSampleInput) || 0));
    const cappedForN = N !== null && N > 0 && rawManual > N;
    const cappedFor100 = rawManual >= 100;
    const capped = cappedForN || cappedFor100;
    const manualN = capped ? maxAllowed : rawManual;
    const capReason = cappedForN
      ? `cannot exceed target population N = ${N}`
      : `must stay strictly below 100 (n < 100)`;
    const stepsText =
      manualN > 0
        ? [
            `Manual sample size specification (supervisor-approved / purposive or census lock):`,
            N ? `Target population: N = ${N}.` : 'Target population: as documented in Chapter 3.3.',
            capped
              ? `Entered value ${rawManual} adjusted to n = ${manualN} because sample size ${capReason}.`
              : `Locked sample size: n = ${manualN} participants.`,
            `Justification: This sample size (n < 100${N ? `, n ≤ N = ${N}` : ''}) is locked and maintained consistently across the Abstract, Chapter 3, the 20-item questionnaire, Chapters 4–5, and Appendices.`,
          ].join('\n')
        : `Enter a manual sample size (strictly below 100${N ? ` and ≤ N = ${N}` : ''}) to lock it across Chapter 3, the 20-item Questionnaire, and Chapters 4–5.`;
    return {
      formula: 'Manual',
      N,
      e,
      p,
      z,
      nRaw: rawManual,
      nFinal: manualN,
      usedFpc: capped,
      stepsText,
      warning: capped
        ? `Manual sample adjusted to n = ${manualN} (${capReason}).`
        : manualN > 0 && manualN < 30
        ? 'Manual sample n < 30 locked. Confirm justification (e.g., census or focused study) with your supervisor.'
        : undefined,
    };
  }

  const enforceUnder100 = (rawCalculated: number): { nFinal: number; adjusted: boolean; note: string } => {
    const rounded = Math.ceil(rawCalculated);
    if (rounded <= maxAllowed) return { nFinal: rounded, adjusted: false, note: '' };
    const adjustedN = N !== null && N > 0 && N < 100 ? Math.max(1, N) : Math.min(96, maxAllowed);
    const reason =
      N !== null && N > 0 && rounded > N
        ? `exceeds target population N = ${N}`
        : `exceeds the n < 100 ceiling`;
    const note = `Practical adjustment (n < 100 & n ≤ N requirement): Initial calculated figure n = ${rounded} ${reason}; applying finite-study precision adjustment yields a feasible locked sample of n = ${adjustedN} participants synced across Chapter 3, the 20-item questionnaire, and Chapters 4–5.`;
    return { nFinal: adjustedN, adjusted: true, note };
  };

  if (formula === 'Yamane') {
    const safeN = N ?? 0;
    if (safeN <= 0) {
      return {
        formula,
        N: null,
        e,
        p,
        z,
        nRaw: 0,
        nFinal: 0,
        usedFpc: false,
        stepsText: 'Enter a valid target population (N > 0) to compute Yamane’s formula (adjusted strictly to n < 100).',
      };
    }
    const eSq = e * e;
    const denom = 1 + safeN * eSq;
    const nRaw = safeN / denom;
    const adj = enforceUnder100(nRaw);
    const stepsLines = [
      `Using Yamane’s formula (1967): n = N / (1 + N × e²)`,
      `Where: n = required sample size, N = target population (${safeN}), e = margin of error (${e}, so e² = ${eSq.toFixed(6)}).`,
      `Step 1: N × e² = ${safeN} × ${eSq.toFixed(6)} = ${(safeN * eSq).toFixed(4)}`,
      `Step 2: 1 + (N × e²) = 1 + ${(safeN * eSq).toFixed(4)} = ${denom.toFixed(4)}`,
      `Step 3: n = ${safeN} / ${denom.toFixed(4)} = ${nRaw.toFixed(2)}`,
      adj.adjusted ? adj.note : `Rounded up to the nearest whole participant: n = ${adj.nFinal} participants (< 100).`,
    ];
    return {
      formula,
      N: safeN,
      e,
      p,
      z,
      nRaw,
      nFinal: adj.nFinal,
      usedFpc: adj.adjusted,
      stepsText: stepsLines.join('\n'),
      warning: adj.adjusted
        ? `Adjusted from ${Math.ceil(nRaw)} to n = ${adj.nFinal} to keep sample strictly below 100.`
        : safeN < 30
        ? 'For very small populations (N < 30), a census of the entire target population is often considered.'
        : undefined,
    };
  }

  if (formula === 'Fisher') {
    const zSq = z * z;
    const n0 = (zSq * p * q) / (e * e);
    if (N !== null && N > 0 && N < 10000) {
      const denom = 1 + (n0 - 1) / N;
      const nAdj = n0 / denom;
      const adj = enforceUnder100(nAdj);
      const stepsLines = [
        `Using Fisher et al. (1998) formula for infinite populations: n₀ = (Z² × p × q) / d²`,
        `Where: Z = ${z} (confidence level), p = ${p}, q = 1 − p = ${q}, d = margin of error (${e}).`,
        `Step 1: n₀ = (${z}² × ${p} × ${q}) / ${e}² = ${(zSq * p * q).toFixed(4)} / ${(e * e).toFixed(6)} = ${n0.toFixed(2)}`,
        `Since the target population N = ${N} is less than 10,000, the finite-population correction (FPC) is applied:`,
        `nf = n₀ / (1 + (n₀ − 1) / N)`,
        `Step 2: nf = ${n0.toFixed(2)} / (1 + (${n0.toFixed(2)} − 1) / ${N}) = ${n0.toFixed(2)} / ${denom.toFixed(4)} = ${nAdj.toFixed(2)}`,
        adj.adjusted ? adj.note : `Rounded up to the nearest whole participant: n = ${adj.nFinal} participants (< 100).`,
      ];
      return {
        formula,
        N,
        e,
        p,
        z,
        nRaw: nAdj,
        nFinal: adj.nFinal,
        usedFpc: true,
        stepsText: stepsLines.join('\n'),
        warning: adj.adjusted
          ? `Adjusted from ${Math.ceil(nAdj)} to n = ${adj.nFinal} to keep sample strictly below 100.`
          : N < 100
          ? 'For N < 100, Yamane’s formula or Manual Override is also commonly used under KMTC supervision.'
          : undefined,
      };
    }
    const adj = enforceUnder100(n0);
    const stepsLines = [
      `Using Fisher et al. (1998) formula: n = (Z² × p × q) / d²`,
      `Where: Z = ${z}, p = ${p}, q = 1 − p = ${q}, d = ${e}.`,
      `Step 1: Z² × p × q = ${zSq.toFixed(4)} × ${p} × ${q} = ${(zSq * p * q).toFixed(4)}`,
      `Step 2: d² = ${(e * e).toFixed(6)}`,
      `Step 3: n = ${(zSq * p * q).toFixed(4)} / ${(e * e).toFixed(6)} = ${n0.toFixed(2)}`,
      adj.adjusted ? adj.note : `Rounded up to the nearest whole participant: n = ${adj.nFinal} participants (< 100).`,
    ];
    return {
      formula,
      N,
      e,
      p,
      z,
      nRaw: n0,
      nFinal: adj.nFinal,
      usedFpc: adj.adjusted,
      stepsText: stepsLines.join('\n'),
      warning: adj.adjusted ? `Adjusted from ${Math.ceil(n0)} to n = ${adj.nFinal} (n < 100).` : undefined,
    };
  }

  // Cochran
  const zSq = z * z;
  const n0 = (zSq * p * q) / (e * e);
  if (N !== null && N > 0) {
    const denom = 1 + (n0 - 1) / N;
    const nAdj = n0 / denom;
    const adj = enforceUnder100(nAdj);
    const stepsLines = [
      `Using Cochran’s formula (1977): n₀ = (Z² × p × q) / e²`,
      `Where: Z = ${z}, p = ${p}, q = 1 − p = ${q}, e = ${e}.`,
      `Step 1: n₀ = (${zSq.toFixed(4)} × ${p} × ${q}) / ${(e * e).toFixed(6)} = ${n0.toFixed(2)}`,
      `Applying Cochran’s finite population modification for N = ${N}:`,
      `n = n₀ / (1 + (n₀ − 1) / N) = ${n0.toFixed(2)} / ${denom.toFixed(4)} = ${nAdj.toFixed(2)}`,
      adj.adjusted ? adj.note : `Rounded up to the nearest whole participant: n = ${adj.nFinal} participants (< 100).`,
    ];
    return {
      formula,
      N,
      e,
      p,
      z,
      nRaw: nAdj,
      nFinal: adj.nFinal,
      usedFpc: true,
      stepsText: stepsLines.join('\n'),
      warning: adj.adjusted ? `Adjusted from ${Math.ceil(nAdj)} to n = ${adj.nFinal} (n < 100).` : undefined,
    };
  }
  const adj = enforceUnder100(n0);
  const stepsLines = [
    `Using Cochran’s formula (1977): n₀ = (Z² × p × q) / e²`,
    `Where: Z = ${z}, p = ${p}, q = 1 − p = ${q}, e = ${e}.`,
    `Step 1: n₀ = (${zSq.toFixed(4)} × ${p} × ${q}) / ${(e * e).toFixed(6)} = ${n0.toFixed(2)}`,
    adj.adjusted ? adj.note : `Rounded up to the nearest whole participant: n = ${adj.nFinal} participants (< 100).`,
  ];
  return {
    formula,
    N: null,
    e,
    p,
    z,
    nRaw: n0,
    nFinal: adj.nFinal,
    usedFpc: adj.adjusted,
    stepsText: stepsLines.join('\n'),
    warning: adj.adjusted ? `Adjusted from ${Math.ceil(n0)} to n = ${adj.nFinal} (n < 100).` : undefined,
  };
}

const JUNK_REF_PATTERNS = [
  /\[insert[^\]]*\]/i,
  /click here/i,
  /docfix/i,
  /download final word/i,
  /wps office/i,
  /generated by/i,
  /table\s+\d+\.\d+/i,
  /figure\s+\d+\.\d+/i,
  /frequency\s*\(n\)/i,
  /\b\d+\s*\(\s*\d+(\.\d+)?%\s*\)/,
  /^references?$/i,
  /^bibliography$/i,
  /\bch[1-5]_[a-z0-9_]+\b/i,
];

export const MAX_APA_REFERENCES = 10;

function scoreReferenceRelevance(ref: string): number {
  let score = 0;
  const yearMatch = ref.match(/\b(20\d{2}|19\d{2})\b/);
  if (yearMatch) {
    const yr = Number(yearMatch[1]);
    if (yr >= 2020) score += 6;
    else if (yr >= 2015) score += 4;
    else score += 2;
  }
  if (/https?:\/\/doi\.org|doi:/i.test(ref)) score += 3;
  if (/\b\d+\s*\(\s*\d+\s*\)\s*,?\s*\d+[-–]\d+/.test(ref)) score += 3; // volume(issue), pages
  if (/world health organization|who|ministry of health|kenya|journal|bmc|lancet|pubmed|nursing|clinical|health/i.test(ref)) score += 2;
  if (ref.length >= 60 && ref.length <= 320) score += 1;
  return score;
}

export function cleanReferencesList(rawInput: string[] | string): {
  cleaned: string[];
  removedCount: number;
  trimmedOverCap: number;
} {
  const lines = Array.isArray(rawInput) ? rawInput : rawInput.split(/\n+/);
  const seen = new Set<string>();
  const valid: string[] = [];
  let removedCount = 0;

  for (const raw of lines) {
    const line = String(raw ?? '')
      .replace(/^[\s•\-*\d.)]+(?=[A-Z])/, '')
      .replace(/\bch[1-5]_[a-z0-9_]+\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!line || line.length < 18) {
      if (String(raw ?? '').trim()) removedCount++;
      continue;
    }
    if (JUNK_REF_PATTERNS.some((pat) => pat.test(line))) {
      removedCount++;
      continue;
    }

    const key = line.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80);
    if (seen.has(key)) {
      removedCount++;
      continue;
    }
    seen.add(key);
    valid.push(line);
  }

  // Strictly cap at 10 most relevant APA references
  let trimmedOverCap = 0;
  let kept = valid;
  if (valid.length > MAX_APA_REFERENCES) {
    const ranked = valid
      .map((ref, idx) => ({ ref, idx, score: scoreReferenceRelevance(ref) }))
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .slice(0, MAX_APA_REFERENCES)
      .map((x) => x.ref);
    trimmedOverCap = valid.length - MAX_APA_REFERENCES;
    kept = ranked;
  }

  kept.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  return { cleaned: kept, removedCount, trimmedOverCap };
}

/**
 * Splits a single APA 7th reference string into plain and italicized segments
 * (supporting both *markdown italics* and automatic detection of Journal Title, Volume
 * or Book/Report Title after "(YYYY).").
 */
export interface ApaTextSegment {
  text: string;
  italics?: boolean;
}

export function parseApaReferenceSegments(ref: string): ApaTextSegment[] {
  const clean = String(ref ?? '').trim();
  if (!clean) return [];

  // If explicit *italic* markers are present, honour them directly
  if (/\*[^*]+\*/.test(clean)) {
    const segments: ApaTextSegment[] = [];
    const re = /(\*[^*]+\*)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(clean)) !== null) {
      if (m.index > last) segments.push({ text: clean.slice(last, m.index) });
      segments.push({ text: m[1].slice(1, -1), italics: true });
      last = m.index + m[0].length;
    }
    if (last < clean.length) segments.push({ text: clean.slice(last) });
    return segments;
  }

  // Case 1: Journal article -> italicize "Journal Name, Volume" right before "(Issue)" or ", pages"
  const journalMatch = clean.match(
    /(\.\s+)([A-Z][A-Za-z&'’:\- ]{2,95},\s*\d{1,4})(\s*\([^)]+\)|\s*,\s*(?:Article\s+)?[eA-Z]?\d+[-–]?\d*|\s*\.)/
  );
  if (journalMatch && journalMatch.index !== undefined) {
    const prefixEnd = journalMatch.index + journalMatch[1].length;
    const italicPart = journalMatch[2];
    const afterStart = prefixEnd + italicPart.length;
    return [
      { text: clean.slice(0, prefixEnd) },
      { text: italicPart, italics: true },
      { text: clean.slice(afterStart) },
    ];
  }

  // Case 2: Book / Report / Guideline -> italicize title immediately after "(YYYY)." or "(n.d.)."
  const bookMatch = clean.match(/(\((?:(?:19|20)\d{2}[a-z]?|n\.d\.)\)\.\s+)([^.]{4,140}\.)/);
  if (bookMatch && bookMatch.index !== undefined) {
    const prefixEnd = bookMatch.index + bookMatch[1].length;
    const italicPart = bookMatch[2].replace(/\.$/, '');
    const afterStart = prefixEnd + italicPart.length;
    return [
      { text: clean.slice(0, prefixEnd) },
      { text: italicPart, italics: true },
      { text: clean.slice(afterStart) },
    ];
  }

  return [{ text: clean }];
}

export function computeDocStats(draft: DraftDocument): DocStats {
  const isProposal = draft.metadata.studyType === 'Proposal';
  const abstractWords = countWords(draft.abstract);
  const dedicationWords = countWords(draft.dedication);
  const acknowledgementWords = countWords(draft.acknowledgement);

  const activeChapters = getActiveChapters(draft.metadata.studyType);
  const activeSections = draft.sections.filter((s) => activeChapters.includes(s.chapter));
  const combinedBodyText = activeSections.map((s) => s.content).join('\n');

  const bodyWords =
    activeSections.reduce((acc, s) => acc + countWords(s.content), 0) +
    countWords(draft.broadObjective) +
    draft.specificObjectives.reduce((a, b) => a + countWords(b), 0) +
    draft.researchQuestions.reduce((a, b) => a + countWords(b), 0) +
    abstractWords +
    (isProposal ? 0 : dedicationWords + acknowledgementWords);

  const bgText = draft.sections.find((s) => s.number === '1.1')?.content ?? '';
  const probText = draft.sections.find((s) => s.number === '1.2')?.content ?? '';
  const ch2Words = draft.sections
    .filter((s) => s.chapter === 2)
    .reduce((acc, s) => acc + countWords(s.content), 0);

  const ch1BackgroundPages = Number((countWords(bgText) / 290).toFixed(2));
  const ch1ProblemPages = Number((countWords(probText) / 290).toFixed(2));
  const ch2Pages = Number((ch2Words / 290).toFixed(2));

  const isHigherDip = draft.metadata.awardLevel.toLowerCase().includes('higher');
  const ch2MinPages = isHigherDip ? 7 : 5;
  const ch2MaxPages = 10;

  const problemHasEvidence =
    countWords(probText) > 25 && (/\d+%|\b\d{1,3}(,\d{3})*\b|\(\w+.*\d{4}\)/.test(probText));

  const unverifiedRefCount = draft.references.filter(isUnverifiedReference).length;
  const inTextCitationCount = countInTextCitations(combinedBodyText);

  let prelimPages = 1; // Declaration
  prelimPages += 1; // Dedication
  prelimPages += 1; // Acknowledgement
  prelimPages += 1; // TOC (ONCE only)
  if (!isProposal) {
    prelimPages += 1; // List of Tables
    prelimPages += 1; // List of Figures
  }
  prelimPages += 1; // Abbreviations
  prelimPages += 1; // Definition of Terms
  prelimPages += 1; // Abstract

  const prosePages = Math.max(
    activeChapters.length,
    Math.ceil(Math.max(bodyWords - abstractWords, 1) / 290)
  );
  const refPages = draft.references.length > 0 ? Math.max(1, Math.ceil(draft.references.length / 16)) : 0;
  const chartPages = draft.chapter4Tables.length > 0 ? Math.ceil(draft.chapter4Tables.length / 2) : 0;
  let appendixPages = 2;
  if (draft.appendices.participantInfoSheet.trim()) appendixPages++;
  if (draft.appendices.consentForm.trim()) appendixPages++;
  if (draft.questionnaire) appendixPages++;
  appendixPages += draft.appendices.approvalLetters.length;
  appendixPages += draft.appendices.studyAreaMaps.length;

  const mainPages = prosePages + refPages + chartPages + appendixPages;
  const maxPages = isProposal ? 15 : 30;
  const maxWords = isProposal ? 4500 : 9000;

  return {
    prelimPages,
    mainPages,
    totalPages: 1 + prelimPages + mainPages,
    bodyWords,
    ch1BackgroundPages,
    ch1ProblemPages,
    ch2Pages,
    abstractWords,
    dedicationWords,
    acknowledgementWords,
    referenceCount: draft.references.length,
    unverifiedRefCount,
    inTextCitationCount,
    ch4TableCount: draft.chapter4Tables.length,
    maxPages,
    maxWords,
    ch2MinPages,
    ch2MaxPages,
    overPageCap: mainPages > maxPages,
    overWordCap: bodyWords > maxWords,
    problemHasEvidence,
  };
}

export function computeComplianceChecks(
  draft: DraftDocument,
  internalDraftPct = 35,
  internalHumanizationPct = 75
): ComplianceCheckItem[] {
  const s = computeDocStats(draft);
  const isProposal = draft.metadata.studyType === 'Proposal';

  const items: ComplianceCheckItem[] = [
    {
      id: 'plagiarism_ceiling',
      label: 'Plagiarism Ceiling (KMTC May 2024)',
      status: 'warn',
      actual: `Internal review targets: ${internalDraftPct}% draft / ${internalHumanizationPct}% humanised`,
      rule: 'KMTC mandates ≤10% plagiarism similarity (internal targets are for draft review only).',
    },
    {
      id: 'page_word_cap',
      label: `${draft.metadata.studyType} Length Cap`,
      status: s.overPageCap || s.overWordCap ? 'fail' : 'pass',
      actual: `${s.mainPages} pages · ${s.bodyWords.toLocaleString()} words (excl. refs)`,
      rule: isProposal ? '≤15 pages / ≤4,500 words (future tense)' : '≤30 pages / ≤9,000 words (past tense Ch 1–3)',
    },
    {
      id: 'abstract_cap',
      label: 'Abstract Length',
      status: s.abstractWords === 0 ? 'warn' : s.abstractWords <= 350 ? 'pass' : 'fail',
      actual: `${s.abstractWords} words`,
      rule: 'Single-spaced unparagraphed block, ≤350 words, 3–8 keywords.',
    },
    {
      id: 'ch1_bg',
      label: 'Chapter 1 Background Length',
      status: s.ch1BackgroundPages === 0 ? 'warn' : s.ch1BackgroundPages <= 1.5 ? 'pass' : 'fail',
      actual: `${s.ch1BackgroundPages} page(s) est.`,
      rule: 'Checklist cap: ≤1.5 pages (~435 words).',
    },
    {
      id: 'ch1_problem',
      label: 'Problem Statement Length & Evidence',
      status:
        s.ch1ProblemPages === 0
          ? 'warn'
          : s.ch1ProblemPages <= 0.55 && s.problemHasEvidence
          ? 'pass'
          : 'warn',
      actual: `${s.ch1ProblemPages} page(s) · ${s.problemHasEvidence ? 'Evidence detected' : 'Needs stats/evidence'}`,
      rule: '≤0.5 page and must include supporting evidence/statistics.',
    },
    {
      id: 'ch2_lit',
      label: 'Chapter 2 Literature Review Length',
      status:
        s.ch2Pages === 0
          ? 'warn'
          : s.ch2Pages >= s.ch2MinPages && s.ch2Pages <= s.ch2MaxPages
          ? 'pass'
          : 'warn',
      actual: `${s.ch2Pages} page(s) est.`,
      rule: `≥${s.ch2MinPages} pages (${draft.metadata.awardLevel || 'Diploma/Higher Dip'}) and ≤${s.ch2MaxPages} pages.`,
    },
    {
      id: 'citations_refs',
      label: 'In-Text Citations & APA References (max 10)',
      status:
        s.referenceCount >= 5 && s.referenceCount <= 10 && s.unverifiedRefCount === 0 && s.inTextCitationCount >= 3
          ? 'pass'
          : s.referenceCount > 10
          ? 'fail'
          : 'warn',
      actual: `${s.referenceCount}/10 refs (${s.unverifiedRefCount} unverified) · ${s.inTextCitationCount} in-text`,
      rule: 'Strictly capped at 10 most relevant APA 7th references, A–Z, italicized journals/titles, hanging indent.',
    },
  ];

  if (!isProposal) {
    items.push({
      id: 'ch4_count',
      label: 'Chapter 4 Tables & Graphs Minimum',
      status: s.ch4TableCount >= 5 ? 'pass' : 'fail',
      actual: `${s.ch4TableCount} table(s)/chart(s)`,
      rule: 'At least 5 varied tables/graphs reconciling to 100.0% with captions.',
    });
  }

  return items;
}

export function toRoman(num: number): string {
  const map: Array<[number, string]> = [
    [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
  ];
  let n = num;
  let out = '';
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out || 'i';
}

export interface TocEntry {
  label: string;
  level: 1 | 2;
  pageLabel: string;
  isFigureOrTable?: boolean;
}

export function buildDynamicTOC(draft: DraftDocument): TocEntry[] {
  const isProposal = draft.metadata.studyType === 'Proposal';
  const entries: TocEntry[] = [];
  let rPage = 1;

  entries.push({ label: 'DECLARATION', level: 1, pageLabel: toRoman(rPage++) });
  entries.push({ label: 'DEDICATION', level: 1, pageLabel: toRoman(rPage++) });
  entries.push({ label: 'ACKNOWLEDGEMENT', level: 1, pageLabel: toRoman(rPage++) });
  entries.push({ label: 'TABLE OF CONTENTS', level: 1, pageLabel: toRoman(rPage++) });
  if (!isProposal) {
    entries.push({ label: 'LIST OF TABLES', level: 1, pageLabel: toRoman(rPage++), isFigureOrTable: true });
    entries.push({ label: 'LIST OF FIGURES', level: 1, pageLabel: toRoman(rPage++), isFigureOrTable: true });
  }
  entries.push({ label: 'ABBREVIATIONS, ACRONYMS AND SYMBOLS', level: 1, pageLabel: toRoman(rPage++) });
  entries.push({ label: 'DEFINITION OF TERMS', level: 1, pageLabel: toRoman(rPage++) });
  entries.push({ label: 'ABSTRACT', level: 1, pageLabel: toRoman(rPage++) });

  let aPage = 1;
  const activeChapters = getActiveChapters(draft.metadata.studyType);
  const cleanSections = sanitizeAndOrderSections(draft.sections, draft.metadata.studyType);
  const seenChapters = new Set<number>();

  for (const ch of activeChapters) {
    if (seenChapters.has(ch)) continue;
    seenChapters.add(ch);
    entries.push({
      label: getChapterHeading(ch, draft.metadata.studyType),
      level: 1,
      pageLabel: String(aPage),
    });

    const chSections = cleanSections.filter(
      (s) => s.chapter === ch && s.content.trim().length > 0
    );
    let chWords = 0;
    for (const s of chSections) {
      entries.push({ label: `${s.number} ${s.heading}`.trim(), level: 2, pageLabel: String(aPage) });
      chWords += countWords(s.content);
      if (chWords >= 280) {
        aPage += Math.floor(chWords / 280);
        chWords %= 280;
      }
    }
    aPage += 1;
  }

  entries.push({ label: 'REFERENCES', level: 1, pageLabel: String(aPage) });
  aPage += Math.max(1, Math.ceil(draft.references.length / 16));
  entries.push({ label: 'APPENDICES', level: 1, pageLabel: String(aPage) });

  return entries;
}

export function computeMissingChecklist(draft: DraftDocument): ChecklistItem[] {
  const m = draft.metadata;
  const isProposal = m.studyType === 'Proposal';
  const unverifiedRefs = draft.references.filter(isUnverifiedReference).length;

  const items: ChecklistItem[] = [
    {
      id: 'admission_number',
      label: 'Admission / Registration Number',
      detail: m.admissionNumber.trim() ? m.admissionNumber : 'Required below student name on cover page & declaration.',
      resolved: m.admissionNumber.trim().length > 0,
      actionModal: 'metadata',
      severity: 'required',
    },
    {
      id: 'course_metadata',
      label: 'Department, Programme & Study Site',
      detail:
        m.department && m.programmeFullName && m.studySite
          ? `${formatDepartmentLabel(m.department)} · ${m.studySite}`
          : 'Complete KMTC course, award level, and exact study site.',
      resolved: Boolean(m.department.trim() && m.programmeFullName.trim() && m.awardLevel.trim() && m.studySite.trim()),
      actionModal: 'metadata',
      severity: 'required',
    },
    {
      id: 'exact_title',
      label: 'Research Title (15–20 words)',
      detail: m.exactTitle.trim()
        ? `${countWords(m.exactTitle)} words`
        : 'Add a focused title naming topic, target group, and study site.',
      resolved: countWords(m.exactTitle) >= 12 && countWords(m.exactTitle) <= 22,
      actionModal: 'title-helper',
      severity: 'required',
    },
    {
      id: 'declaration_signatures',
      label: 'Declaration Signatures & Supervisors',
      detail:
        m.supervisor1Name.trim() && m.studentName.trim()
          ? `Student & Lead Supervisor recorded`
          : 'Add student name and lead/second supervisor details for the Declaration page.',
      resolved: Boolean(m.studentName.trim() && m.supervisor1Name.trim()),
      actionModal: 'metadata',
      severity: 'required',
    },
    {
      id: 'sample_size',
      label: 'Chapter 3 Sample Size Lock (n < 100 & n ≤ N)',
      detail: (() => {
        const nVal = Number(m.calculatedSampleN);
        const popVal = Number(m.targetPopulationN);
        if (!m.calculatedSampleN.trim()) {
          return 'Compute or manually lock n (Yamane, Fisher, Cochran, or Manual override).';
        }
        if (Number.isFinite(nVal) && nVal >= 100) {
          return `n = ${nVal} exceeds required limit (must be < 100).`;
        }
        if (Number.isFinite(popVal) && popVal > 0 && Number.isFinite(nVal) && nVal > popVal) {
          return `n = ${nVal} exceeds target population N = ${popVal} (n must be ≤ N).`;
        }
        return `${m.sampleSizeFormula}: ${m.targetPopulationN ? `N = ${m.targetPopulationN}, ` : ''}n = ${m.calculatedSampleN}`;
      })(),
      resolved: (() => {
        const nVal = Number(m.calculatedSampleN);
        const popVal = Number(m.targetPopulationN);
        if (!Number.isFinite(nVal) || nVal < 1 || nVal >= 100) return false;
        if (Number.isFinite(popVal) && popVal > 0 && nVal > popVal) return false;
        return true;
      })(),
      actionModal: 'sample-calc',
      severity: 'required',
    },
    {
      id: 'questionnaire',
      label: 'Data Collection Tool / Questionnaire',
      detail: draft.questionnaire
        ? `${draft.questionnaire.sections.reduce((a, s) => a + s.questions.length, 0)} questions ready`
        : 'Generate instantly from objectives or build manually (Word, Google Forms, KoboToolbox).',
      resolved: Boolean(draft.questionnaire && draft.questionnaire.sections.length > 0),
      actionModal: 'questionnaire',
      severity: 'required',
    },
    {
      id: 'references',
      label: 'APA References (Strictly Max 10, A–Z)',
      detail:
        draft.references.length > 0
          ? `${draft.references.length}/10 refs${unverifiedRefs > 0 ? ` (${unverifiedRefs} unverified)` : ' · italicized & sorted'}`
          : 'Add up to 10 verifiable single-spaced APA references with proper italics.',
      resolved: draft.references.length > 0 && draft.references.length <= 10 && unverifiedRefs === 0,
      actionModal: 'references',
      severity: 'required',
    },
    {
      id: 'budget_gantt',
      label: 'Work Plan (Gantt chart) & Budget',
      detail:
        draft.appendices.budgetRows.length > 0 || draft.appendices.uploadedBudgetTable
          ? 'Work plan & budget tables configured'
          : 'Add budget rows (auto-totalled) and review Gantt chart appendix.',
      resolved: Boolean(
        (draft.appendices.workPlanRows.length > 0 || draft.appendices.uploadedWorkPlanTable) &&
          (draft.appendices.budgetRows.length > 0 || draft.appendices.uploadedBudgetTable)
      ),
      actionModal: 'appendix',
      actionTab: 'budget',
      severity: 'required',
    },
    {
      id: 'consent_form',
      label: 'Participant Info Sheet & Consent Form',
      detail: draft.appendices.consentForm.trim()
        ? 'Consent appendix added'
        : 'Add participant information sheet and informed consent form.',
      resolved: Boolean(draft.appendices.consentForm.trim()),
      actionModal: 'appendix',
      actionTab: 'consent',
      severity: 'required',
    },
    {
      id: 'approval_letter',
      label: 'Approval / Authorization Letter(s)',
      detail:
        draft.appendices.approvalLetters.length > 0
          ? `${draft.appendices.approvalLetters.length} letter(s) uploaded`
          : 'Upload scanned authorization/ethics approval letter(s).',
      resolved: draft.appendices.approvalLetters.length > 0,
      actionModal: 'appendix',
      actionTab: 'images',
      severity: 'recommended',
    },
    {
      id: 'study_map',
      label: 'Map of the Study Area (max 15.2cm wide)',
      detail:
        draft.appendices.studyAreaMaps.length > 0
          ? `${draft.appendices.studyAreaMaps.length} map screenshot(s) uploaded`
          : 'Upload/crop a Study Area Map image into Appendix VI.',
      resolved: draft.appendices.studyAreaMaps.length > 0,
      actionModal: 'appendix',
      actionTab: 'images',
      severity: 'recommended',
    },
  ];

  if (!isProposal) {
    items.splice(
      4,
      0,
      {
        id: 'dedication',
        label: 'Dedication (≤25 words)',
        detail: draft.dedication.trim() ? `${countWords(draft.dedication)} words` : 'Required for Dissertation & Case Study.',
        resolved: draft.dedication.trim().length > 0 && countWords(draft.dedication) <= 25,
        actionModal: 'dissertation-mode',
        severity: 'required',
      },
      {
        id: 'acknowledgement',
        label: 'Acknowledgement (≤200 words)',
        detail: draft.acknowledgement.trim() ? `${countWords(draft.acknowledgement)} words` : 'Required for Dissertation & Case Study.',
        resolved: draft.acknowledgement.trim().length > 0 && countWords(draft.acknowledgement) <= 200,
        actionModal: 'dissertation-mode',
        severity: 'required',
      },
      {
        id: 'list_tables_figures',
        label: 'Chapter 4 Tables & Figures (≥5 required)',
        detail:
          draft.chapter4Tables.length > 0
            ? `${draft.chapter4Tables.length}/5 table(s)/chart(s) built`
            : 'Generate at least 5 varied Chapter 4 data tables and charts.',
        resolved: draft.chapter4Tables.length >= 5,
        actionModal: 'chapter4',
        severity: 'required',
      }
    );
  }

  return items;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function exportQuestionnaireCSV(q: NonNullable<DraftDocument['questionnaire']>): string {
  const rows: string[] = ['type,name,label,required,options'];
  for (const sec of q.sections) {
    rows.push(`begin_group,${sec.code},"${sec.title.replace(/"/g, '""')}",false,`);
    for (const item of sec.questions) {
      const koboType =
        item.type === 'multi'
          ? 'select_multiple'
          : item.type === 'text'
          ? 'text'
          : 'select_one';
      rows.push(
        `${koboType},${item.id},"${item.text.replace(/"/g, '""')}",${item.required ? 'yes' : 'no'},"${item.options
          .join(' | ')
          .replace(/"/g, '""')}"`
      );
    }
    rows.push(`end_group,${sec.code},,false,`);
  }
  return rows.join('\n');
}

export function exportQuestionnaireGoogleFormsText(q: NonNullable<DraftDocument['questionnaire']>): string {
  const out: string[] = [q.title];
  if (q.lockedSampleNote) out.push(q.lockedSampleNote);
  out.push(q.instructions, '');
  for (const sec of q.sections) {
    out.push(`--- SECTION ${sec.code}: ${sec.title} ---`);
    sec.questions.forEach((item, idx) => {
      out.push(`${idx + 1}. ${item.text}${item.required ? ' *' : ''} [${item.type}]`);
      item.options.forEach((opt) => out.push(`   ( ) ${opt}`));
      out.push('');
    });
  }
  return out.join('\n');
}

export interface ExportValidationIssue {
  id: string;
  category: 'metadata' | 'content' | 'numbering' | 'tag' | 'copyright' | 'sample';
  label: string;
  detail: string;
  actionModal?: ChecklistItem['actionModal'];
  actionTab?: string;
}

/**
 * HARD VALIDATION BEFORE EXPORT (.docx, .doc, PDF).
 * Blocks export if ANY required section/metadata is missing, ANY [VERIFY: ...] tag
 * remains, copyright text exists, TOC/body numbering mismatches/duplicates exist,
 * raw parser tags remain, Abstract > 350 words, References > 10, or n > N / n >= 100.
 */
export function validateDraftForExport(draft: DraftDocument): {
  valid: boolean;
  blockers: ExportValidationIssue[];
} {
  const blockers: ExportValidationIssue[] = [];
  const m = draft.metadata;
  const activeChapters = getActiveChapters(m.studyType);
  const cleanSections = sanitizeAndOrderSections(draft.sections, m.studyType);

  // 1. Required metadata fields
  const missingMeta: string[] = [];
  if (!m.exactTitle.trim()) missingMeta.push('Research Title');
  if (!m.studentName.trim()) missingMeta.push('Student Name');
  if (!m.admissionNumber.trim()) missingMeta.push('Admission Number');
  if (!m.department.trim()) missingMeta.push('Department');
  if (!m.awardLevel.trim()) missingMeta.push('Award Level');
  if (!m.programmeFullName.trim()) missingMeta.push('Programme Full Name');
  if (!m.studySite.trim()) missingMeta.push('Study Site');
  if (missingMeta.length > 0) {
    blockers.push({
      id: 'missing_metadata',
      category: 'metadata',
      label: `Missing required cover details (${missingMeta.length})`,
      detail: `Complete before export: ${missingMeta.join(', ')}.`,
      actionModal: 'metadata',
    });
  }

  // 2. Sample size strict rules (1 <= n < 100 AND n <= N when N > 0)
  const nVal = Number(m.calculatedSampleN);
  const popVal = Number(m.targetPopulationN);
  if (!m.calculatedSampleN.trim() || !Number.isFinite(nVal) || nVal < 1) {
    blockers.push({
      id: 'missing_sample_size',
      category: 'sample',
      label: 'Locked sample size (n) is missing',
      detail: 'Lock a valid sample size in Chapter 3 (strictly n < 100 and n ≤ N).',
      actionModal: 'sample-calc',
    });
  } else {
    if (nVal >= 100) {
      blockers.push({
        id: 'sample_over_100',
        category: 'sample',
        label: `Sample size n = ${nVal} exceeds limit`,
        detail: 'KMTC DocFix requires strictly n < 100. Adjust sample size before export.',
        actionModal: 'sample-calc',
      });
    }
    if (Number.isFinite(popVal) && popVal > 0 && nVal > popVal) {
      blockers.push({
        id: 'sample_exceeds_pop',
        category: 'sample',
        label: `Sample size n = ${nVal} exceeds N = ${popVal}`,
        detail: 'Sample size (n) cannot be greater than target population (N). Recalculate in Sample Size Lock.',
        actionModal: 'sample-calc',
      });
    }
  }

  // 3. Abstract & keywords & Acknowledgement
  const absWords = countWords(draft.abstract);
  if (absWords === 0) {
    blockers.push({
      id: 'missing_abstract',
      category: 'content',
      label: 'Abstract is empty',
      detail: 'Add a single-spaced unparagraphed Abstract (≤350 words) before exporting.',
    });
  } else if (absWords > 350) {
    blockers.push({
      id: 'abstract_too_long',
      category: 'content',
      label: `Abstract exceeds 350 words (${absWords})`,
      detail: 'Shorten Abstract to 350 words or fewer to meet KMTC guidelines.',
    });
  }
  if (!draft.keywords.trim()) {
    blockers.push({
      id: 'missing_keywords',
      category: 'content',
      label: 'Keywords missing below Abstract',
      detail: 'Provide 3–8 comma-separated keywords on the Abstract page.',
    });
  }
  if (/_{3,}/.test(draft.acknowledgement || '')) {
    blockers.push({
      id: 'ack_blank_dashes',
      category: 'content',
      label: 'Blank dashes found in Acknowledgement',
      detail: 'Acknowledgement must be one clean paragraph thanking only the college/campus with no blank dashes (____).',
      actionModal: 'dissertation-mode',
    });
  }

  // 4. Required active chapter content
  for (const ch of activeChapters) {
    const hasProse = cleanSections.some((s) => s.chapter === ch && s.content.trim().length > 0);
    const hasCh4Tables = ch === 4 && draft.chapter4Tables.length > 0;
    if (!hasProse && !hasCh4Tables) {
      blockers.push({
        id: `missing_chapter_${ch}`,
        category: 'content',
        label: `Chapter ${ch} has no content`,
        detail: `Write or generate Chapter ${ch} before exporting the ${m.studyType}.`,
        actionModal: ch === 4 ? 'chapter4' : 'chapter-builder',
      });
    }
  }

  // 5. References (1–10 required)
  if (draft.references.length === 0) {
    blockers.push({
      id: 'missing_refs',
      category: 'content',
      label: 'References list is empty',
      detail: 'Add 1–10 verifiable APA 7th references sorted A–Z.',
      actionModal: 'references',
    });
  } else if (draft.references.length > MAX_APA_REFERENCES) {
    blockers.push({
      id: 'too_many_refs',
      category: 'content',
      label: `References exceed maximum of 10 (${draft.references.length})`,
      detail: 'Clean & cap APA references to 10 most relevant sources.',
      actionModal: 'references',
    });
  }

  // 6. Scan entire document text for banned [VERIFY: ...], copyright text, or raw code tags
  const scanChunks: Array<{ where: string; text: string }> = [
    { where: 'Cover Metadata', text: [m.exactTitle, m.studentName, m.admissionNumber, m.department, m.awardLevel, m.programmeFullName, m.studySite, m.campus, m.supervisor1Name, m.supervisor2Name].join(' ') },
    { where: 'Abstract / Prelims', text: [draft.abstract, draft.keywords, draft.dedication, draft.acknowledgement].join(' ') },
    { where: 'References', text: draft.references.join('\n') },
    { where: 'Appendices', text: [draft.appendices.participantInfoSheet, draft.appendices.consentForm, draft.appendices.workPlanNotes || ''].join('\n') },
    ...draft.sections.map((s) => ({ where: `Section ${s.number}`, text: `${s.heading}\n${s.content}` })),
    ...draft.chapter4Tables.map((t) => ({ where: `Table ${t.number}`, text: `${t.title}\n${t.figureCaption}\n${t.narrative}` })),
  ];

  const verifyHits: string[] = [];
  const copyrightHits: string[] = [];
  const rawTagHits: string[] = [];

  for (const chunk of scanChunks) {
    if (/\[verify\s*:/i.test(chunk.text)) verifyHits.push(chunk.where);
    if (/(?:©|\(c\))\s*copyright\b|\ball\s+rights\s+reserved\b/i.test(chunk.text)) copyrightHits.push(chunk.where);
    if (/\bch[1-5]_[a-z0-9_]+\b/i.test(chunk.text)) rawTagHits.push(chunk.where);
  }

  if (verifyHits.length > 0) {
    blockers.push({
      id: 'verify_tags_remaining',
      category: 'tag',
      label: '[VERIFY: ...] placeholder tag(s) remain',
      detail: `Remove placeholder tag(s) in: ${verifyHits.slice(0, 4).join(', ')}${verifyHits.length > 4 ? ` (+${verifyHits.length - 4} more)` : ''}.`,
    });
  }
  if (copyrightHits.length > 0) {
    blockers.push({
      id: 'copyright_text_found',
      category: 'copyright',
      label: 'Banned copyright notice detected',
      detail: `Remove "© Copyright / All rights reserved" text from: ${copyrightHits.slice(0, 3).join(', ')}.`,
    });
  }
  if (rawTagHits.length > 0) {
    blockers.push({
      id: 'raw_tags_found',
      category: 'tag',
      label: 'Raw internal tag(s) remain',
      detail: `Remove stray parser tag(s) (e.g., ch1_intro) in: ${rawTagHits.slice(0, 3).join(', ')}.`,
    });
  }

  // 7. Strict TOC / body numbering integrity & duplicate/foreign heading checks
  const seenNumByCh = new Map<string, number>();
  const numIssues: string[] = [];
  for (const s of draft.sections) {
    const ch = Number(s.chapter);
    if (!activeChapters.includes(ch)) continue;
    const rawNum = String(s.number || '').trim();
    if (!rawNum.startsWith(`${ch}.`)) {
      numIssues.push(`${rawNum || '(unnumbered)'} inside Chapter ${ch}`);
    }
    const key = `${ch}:${rawNum}`;
    seenNumByCh.set(key, (seenNumByCh.get(key) ?? 0) + 1);
    if (/^(\d+(?:\.\d+)+)\s+\1\b/.test(s.heading.trim())) {
      numIssues.push(`Duplicate number prefix "${s.heading.trim().slice(0, 28)}"`);
    }
    if (/(?:^|\n)\s*(?:TABLE\s+OF\s+CONTENTS|LIST\s+OF\s+TABLES|LIST\s+OF\s+FIGURES|ABSTRACT)\s*(?:\n|$)/i.test(s.content || '')) {
      numIssues.push(`Banned prelim header inside Section ${rawNum}`);
    }
  }
  for (const [k, count] of seenNumByCh.entries()) {
    if (count > 1) numIssues.push(`Duplicate section ${k} (${count}x)`);
  }

  // Ensure Table of Contents appears ONCE only and matches active chapters
  const toc = buildDynamicTOC(draft);
  const tocHeaderCount = toc.filter((t) => t.label === 'TABLE OF CONTENTS').length;
  if (tocHeaderCount !== 1) {
    numIssues.push(`Table of Contents count is ${tocHeaderCount} (must be exactly 1)`);
  }
  for (const ch of activeChapters) {
    const chHeading = getChapterHeading(ch, m.studyType);
    const hasInToc = toc.some((t) => t.label === chHeading);
    if (!hasInToc) numIssues.push(`Chapter ${ch} missing from Table of Contents`);
  }

  if (numIssues.length > 0) {
    blockers.push({
      id: 'numbering_mismatch',
      category: 'numbering',
      label: `TOC / Chapter numbering issue (${numIssues.length})`,
      detail: numIssues.slice(0, 3).join('; ') + (numIssues.length > 3 ? ` (+${numIssues.length - 3} more)` : ''),
      actionModal: 'chapter-builder',
    });
  }

  // 8. Duplicate programme words check
  if (/\b(diploma|higher\s+diploma|certificate)\s+in\s+\1\s+in\b/i.test(`${m.awardLevel} in ${m.programmeFullName}`)) {
    blockers.push({
      id: 'dup_programme_prefix',
      category: 'metadata',
      label: 'Duplicate award prefix in Programme name',
      detail: 'Remove repeated "Diploma in Diploma in ..." text in Edit Details.',
      actionModal: 'metadata',
    });
  }

  return {
    valid: blockers.length === 0,
    blockers,
  };
}

