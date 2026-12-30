import {
  ChecklistItem,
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
    { id: '1.6', chapter: 1, number: '1.6', heading: 'Scope and limitations', content: '' },
    { id: '1.7', chapter: 1, number: '1.7', heading: 'Theoretical and conceptual framework', content: '' },
  ];

  const baseCh2: DocumentSection[] = [
    { id: '2.1', chapter: 2, number: '2.1', heading: 'Overview of related literature', content: '' },
    { id: '2.2', chapter: 2, number: '2.2', heading: 'Review aligned to specific objectives', content: '' },
    { id: '2.3', chapter: 2, number: '2.3', heading: 'Summary of literature review and gaps', content: '' },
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
      { id: '4.1', chapter: 4, number: '4.1', heading: 'Interpretation and discussion of case findings', content: '' },
      { id: '5.1', chapter: 5, number: '5.1', heading: 'Discussion', content: '' },
      { id: '5.2', chapter: 5, number: '5.2', heading: 'Conclusion', content: '' },
      { id: '5.3', chapter: 5, number: '5.3', heading: 'Recommendations', content: '' },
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
    { id: '4.1', chapter: 4, number: '4.1', heading: 'Response rate and overview of findings', content: '' },
    { id: '5.1', chapter: 5, number: '5.1', heading: 'Discussion', content: '' },
    { id: '5.2', chapter: 5, number: '5.2', heading: 'Conclusion', content: '' },
    { id: '5.3', chapter: 5, number: '5.3', heading: 'Recommendations', content: '' },
  ];
}

export function createEmptyDraft(
  studyType: StudyType = 'Proposal',
  defaults?: Partial<MetadataState>
): DraftDocument {
  const now = new Date().toISOString();
  return {
    id: uid('draft'),
    fileName: 'Untitled KMTC Draft',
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

export function syncField(value: string | undefined | null, fieldLabel: string): string {
  const cleaned = (value ?? '').trim();
  return cleaned.length > 0 ? cleaned : `[VERIFY: ${fieldLabel}]`;
}

export function countWords(text: string | undefined | null): number {
  const cleaned = (text ?? '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function getSubmissionStatement(meta: MetadataState): string {
  const award = syncField(meta.awardLevel, 'awardLevel');
  const prog = syncField(meta.programmeFullName, 'programmeFullName');
  if (meta.studyType === 'Dissertation') {
    return `A research dissertation submitted to ${KMTC_INSTITUTION} for the award of ${award} in ${prog}.`;
  }
  if (meta.studyType === 'Case Study') {
    return `A case study submitted to ${KMTC_INSTITUTION} for the award of ${award} in ${prog}.`;
  }
  return `A research proposal submitted to ${KMTC_INSTITUTION} in partial fulfilment of the requirements for the award of ${award} in ${prog}.`;
}

export function getDeclarationStatement(meta: MetadataState): string {
  const award = meta.awardLevel?.trim() ? meta.awardLevel.trim().toLowerCase() : '[VERIFY: awardLevel]';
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
  zInput = '1.96'
): SampleSizeCalculationResult {
  const Nparsed = Number(populationInput);
  const N = Number.isFinite(Nparsed) && Nparsed > 0 ? Math.round(Nparsed) : null;
  const e = Math.min(0.2, Math.max(0.01, Number(marginInput) || 0.05));
  const p = Math.min(0.99, Math.max(0.01, Number(proportionInput) || 0.5));
  const q = Number((1 - p).toFixed(4));
  const z = Number(zInput) || 1.96;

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
        stepsText: 'Enter a valid target population (N > 0) to compute Yamane’s formula.',
      };
    }
    const eSq = e * e;
    const denom = 1 + safeN * eSq;
    const nRaw = safeN / denom;
    const nFinal = Math.ceil(nRaw);
    const stepsText = [
      `Using Yamane’s formula (1967): n = N / (1 + N × e²)`,
      `Where: n = required sample size, N = target population (${safeN}), e = margin of error (${e}, so e² = ${eSq.toFixed(6)}).`,
      `Step 1: N × e² = ${safeN} × ${eSq.toFixed(6)} = ${(safeN * eSq).toFixed(4)}`,
      `Step 2: 1 + (N × e²) = 1 + ${(safeN * eSq).toFixed(4)} = ${denom.toFixed(4)}`,
      `Step 3: n = ${safeN} / ${denom.toFixed(4)} = ${nRaw.toFixed(2)}`,
      `Rounded up to the nearest whole participant: n = ${nFinal} participants.`,
    ].join('\n');
    return {
      formula,
      N: safeN,
      e,
      p,
      z,
      nRaw,
      nFinal,
      usedFpc: false,
      stepsText,
      warning: safeN < 30 ? 'For very small populations (N < 30), a census of the entire target population is often considered.' : undefined,
    };
  }

  if (formula === 'Fisher') {
    const zSq = z * z;
    const n0 = (zSq * p * q) / (e * e);
    if (N !== null && N > 0 && N < 10000) {
      const denom = 1 + (n0 - 1) / N;
      const nAdj = n0 / denom;
      const nFinal = Math.ceil(nAdj);
      const stepsText = [
        `Using Fisher et al. (1998) formula for infinite populations: n₀ = (Z² × p × q) / d²`,
        `Where: Z = ${z} (confidence level), p = ${p}, q = 1 − p = ${q}, d = margin of error (${e}).`,
        `Step 1: n₀ = (${z}² × ${p} × ${q}) / ${e}² = ${(zSq * p * q).toFixed(4)} / ${(e * e).toFixed(6)} = ${n0.toFixed(2)}`,
        `Since the target population N = ${N} is less than 10,000, the finite-population correction (FPC) is applied:`,
        `nf = n₀ / (1 + (n₀ − 1) / N)`,
        `Step 2: nf = ${n0.toFixed(2)} / (1 + (${n0.toFixed(2)} − 1) / ${N}) = ${n0.toFixed(2)} / ${denom.toFixed(4)} = ${nAdj.toFixed(2)}`,
        `Rounded up to the nearest whole participant: n = ${nFinal} participants.`,
      ].join('\n');
      return {
        formula,
        N,
        e,
        p,
        z,
        nRaw: nAdj,
        nFinal,
        usedFpc: true,
        stepsText,
        warning: N < 100 ? 'For N < 100, Yamane’s formula is also commonly recommended under KMTC supervision.' : undefined,
      };
    }
    const nFinal = Math.ceil(n0);
    const stepsText = [
      `Using Fisher et al. (1998) formula: n = (Z² × p × q) / d²`,
      `Where: Z = ${z}, p = ${p}, q = 1 − p = ${q}, d = ${e}.`,
      `Step 1: Z² × p × q = ${zSq.toFixed(4)} × ${p} × ${q} = ${(zSq * p * q).toFixed(4)}`,
      `Step 2: d² = ${(e * e).toFixed(6)}`,
      `Step 3: n = ${(zSq * p * q).toFixed(4)} / ${(e * e).toFixed(6)} = ${n0.toFixed(2)}`,
      `Rounded up to the nearest whole participant: n = ${nFinal} participants.`,
    ].join('\n');
    return { formula, N, e, p, z, nRaw: n0, nFinal, usedFpc: false, stepsText };
  }

  // Cochran
  const zSq = z * z;
  const n0 = (zSq * p * q) / (e * e);
  if (N !== null && N > 0) {
    const denom = 1 + (n0 - 1) / N;
    const nAdj = n0 / denom;
    const nFinal = Math.ceil(nAdj);
    const stepsText = [
      `Using Cochran’s formula (1977): n₀ = (Z² × p × q) / e²`,
      `Where: Z = ${z}, p = ${p}, q = 1 − p = ${q}, e = ${e}.`,
      `Step 1: n₀ = (${zSq.toFixed(4)} × ${p} × ${q}) / ${(e * e).toFixed(6)} = ${n0.toFixed(2)}`,
      `Applying Cochran’s finite population modification for N = ${N}:`,
      `n = n₀ / (1 + (n₀ − 1) / N) = ${n0.toFixed(2)} / ${denom.toFixed(4)} = ${nAdj.toFixed(2)}`,
      `Rounded up to the nearest whole participant: n = ${nFinal} participants.`,
    ].join('\n');
    return { formula, N, e, p, z, nRaw: nAdj, nFinal, usedFpc: true, stepsText };
  }
  const nFinal = Math.ceil(n0);
  const stepsText = [
    `Using Cochran’s formula (1977): n₀ = (Z² × p × q) / e²`,
    `Where: Z = ${z}, p = ${p}, q = 1 − p = ${q}, e = ${e}.`,
    `Step 1: n₀ = (${zSq.toFixed(4)} × ${p} × ${q}) / ${(e * e).toFixed(6)} = ${n0.toFixed(2)}`,
    `Rounded up to the nearest whole participant: n = ${nFinal} participants.`,
  ].join('\n');
  return { formula, N: null, e, p, z, nRaw: n0, nFinal, usedFpc: false, stepsText };
}

const JUNK_REF_PATTERNS = [
  /\[insert[^\]]*\]/i,
  /\[verify[^\]]*\]/i,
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
];

export function cleanReferencesList(rawInput: string[] | string): {
  cleaned: string[];
  removedCount: number;
} {
  const lines = Array.isArray(rawInput)
    ? rawInput
    : rawInput.split(/\n+/);

  const seen = new Set<string>();
  const cleaned: string[] = [];
  let removedCount = 0;

  for (const raw of lines) {
    let line = raw
      .replace(/^[\s•\-*\d.)]+(?=[A-Z])/, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!line || line.length < 18) {
      if (raw.trim()) removedCount++;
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
    cleaned.push(line);
  }

  cleaned.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  return { cleaned, removedCount };
}

export function computeDocStats(draft: DraftDocument): DocStats {
  const isProposal = draft.metadata.studyType === 'Proposal';
  const abstractWords = countWords(draft.abstract);
  const dedicationWords = countWords(draft.dedication);
  const acknowledgementWords = countWords(draft.acknowledgement);

  const activeChapters = getActiveChapters(draft.metadata.studyType);
  const bodyWords = draft.sections
    .filter((s) => activeChapters.includes(s.chapter))
    .reduce((acc, s) => acc + countWords(s.content), 0)
    + countWords(draft.broadObjective)
    + draft.specificObjectives.reduce((a, b) => a + countWords(b), 0)
    + draft.researchQuestions.reduce((a, b) => a + countWords(b), 0)
    + abstractWords
    + (isProposal ? 0 : dedicationWords + acknowledgementWords);

  // Preliminary pages count (excluding unnumbered cover page)
  let prelimPages = 0;
  prelimPages += 1; // Declaration
  if (!isProposal) {
    prelimPages += 1; // Dedication
    prelimPages += 1; // Acknowledgement
  }
  prelimPages += 1; // TOC
  if (!isProposal) {
    prelimPages += 1; // List of Tables
    prelimPages += 1; // List of Figures
  }
  prelimPages += 1; // Abbreviations
  prelimPages += 1; // Definition of Terms
  prelimPages += 1; // Abstract

  // Estimate main pages (double-spaced TNR 11/12pt A4 with 40mm left margin holds ~290 words/page)
  const prosePages = Math.max(
    activeChapters.length,
    Math.ceil(Math.max(bodyWords - abstractWords, 1) / 290)
  );
  const refPages = draft.references.length > 0 ? Math.max(1, Math.ceil(draft.references.length / 16)) : 0;
  const chartPages = draft.chapter4Tables.length > 0 ? Math.ceil(draft.chapter4Tables.length / 2) : 0;
  let appendixPages = 2; // Work plan + budget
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
    abstractWords,
    dedicationWords,
    acknowledgementWords,
    referenceCount: draft.references.length,
    maxPages,
    maxWords,
    overPageCap: mainPages > maxPages,
    overWordCap: bodyWords > maxWords,
  };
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
}

export function buildDynamicTOC(draft: DraftDocument): TocEntry[] {
  const isProposal = draft.metadata.studyType === 'Proposal';
  const entries: TocEntry[] = [];
  let rPage = 1;

  entries.push({ label: 'DECLARATION', level: 1, pageLabel: toRoman(rPage++) });
  if (!isProposal) {
    entries.push({ label: 'DEDICATION', level: 1, pageLabel: toRoman(rPage++) });
    entries.push({ label: 'ACKNOWLEDGEMENT', level: 1, pageLabel: toRoman(rPage++) });
  }
  entries.push({ label: 'TABLE OF CONTENTS', level: 1, pageLabel: toRoman(rPage++) });
  if (!isProposal) {
    entries.push({ label: 'LIST OF TABLES', level: 1, pageLabel: toRoman(rPage++) });
    entries.push({ label: 'LIST OF FIGURES', level: 1, pageLabel: toRoman(rPage++) });
  }
  entries.push({ label: 'ABBREVIATIONS, ACRONYMS AND SYMBOLS', level: 1, pageLabel: toRoman(rPage++) });
  entries.push({ label: 'DEFINITION OF TERMS', level: 1, pageLabel: toRoman(rPage++) });
  entries.push({ label: 'ABSTRACT', level: 1, pageLabel: toRoman(rPage++) });

  let aPage = 1;
  const activeChapters = getActiveChapters(draft.metadata.studyType);
  const seenChapters = new Set<number>();

  for (const ch of activeChapters) {
    if (seenChapters.has(ch)) continue;
    seenChapters.add(ch);
    entries.push({
      label: getChapterHeading(ch, draft.metadata.studyType),
      level: 1,
      pageLabel: String(aPage),
    });

    // Strictly take sections belonging to THIS chapter only (prevents nested chapter bugs)
    const chSections = draft.sections.filter(
      (s) => s.chapter === ch && s.content.trim().length > 0
    );
    let chWords = 0;
    for (const s of chSections) {
      const subHeading = `${s.number} ${s.heading}`.trim();
      entries.push({ label: subHeading, level: 2, pageLabel: String(aPage) });
      chWords += countWords(s.content);
      if (chWords >= 280) {
        aPage += Math.floor(chWords / 280);
        chWords = chWords % 280;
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
          ? `${m.department} · ${m.studySite}`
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
      label: 'Chapter 3 Sample Size Calculation',
      detail:
        m.targetPopulationN && m.calculatedSampleN
          ? `${m.sampleSizeFormula}: N = ${m.targetPopulationN}, n = ${m.calculatedSampleN}`
          : 'Compute and save exact N and n using Yamane, Fisher, or Cochran.',
      resolved: Boolean(m.targetPopulationN.trim() && m.calculatedSampleN.trim()),
      actionModal: 'sample-calc',
      severity: 'required',
    },
    {
      id: 'questionnaire',
      label: 'Data Collection Tool / Questionnaire',
      detail: draft.questionnaire
        ? `${draft.questionnaire.sections.reduce((a, s) => a + s.questions.length, 0)} questions ready`
        : 'Attach or generate structured questionnaire (Word, Google Forms, KoboToolbox).',
      resolved: Boolean(draft.questionnaire && draft.questionnaire.sections.length > 0),
      actionModal: 'questionnaire',
      severity: 'required',
    },
    {
      id: 'references',
      label: 'APA References (A–Z, Single-Spaced)',
      detail:
        draft.references.length > 0
          ? `${draft.references.length} clean references`
          : 'Add or clean references in single-spaced alphabetical APA format.',
      resolved: draft.references.length >= 3,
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
      severity: 'recommended',
    },
    {
      id: 'study_map',
      label: 'Map of the Study Area',
      detail:
        draft.appendices.studyAreaMaps.length > 0
          ? `${draft.appendices.studyAreaMaps.length} map screenshot(s) uploaded`
          : 'Upload a real Google Maps screenshot/photo into Appendix V.',
      resolved: draft.appendices.studyAreaMaps.length > 0,
      actionModal: 'appendix',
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
        label: 'List of Tables / Figures (Chapter 4)',
        detail:
          draft.chapter4Tables.length > 0
            ? `${draft.chapter4Tables.length} table(s)/chart(s) built`
            : 'Add Chapter 4 data tables and bar/pie/line charts.',
        resolved: draft.chapter4Tables.length > 0,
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
  const out: string[] = [q.title, q.instructions, ''];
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
