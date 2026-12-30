import {
  Chapter4Table,
  DocumentSection,
  DraftDocument,
  QuestionnaireData,
  QuestionnaireSection,
} from '../types/kmtc';
import { sanitizeAndOrderSections, uid } from './kmtcRules';

/**
 * Deterministic largest-remainder allocator: guarantees the integer counts
 * ALWAYS sum strictly to exact sample size `n` (never n-1 or n+1).
 */
export function allocateToExactN(n: number, weights: number[]): number[] {
  const target = Math.max(1, Math.round(n));
  const safeWeights = weights.length > 0 ? weights : [1];
  const wSum = safeWeights.reduce((a, b) => a + Math.max(0, b), 0) || safeWeights.length;
  const exact = safeWeights.map((w) => (Math.max(0, w) / wSum) * target);
  const floors = exact.map((x) => Math.floor(x));
  let remainder = target - floors.reduce((a, b) => a + b, 0);

  const ranked = exact
    .map((x, idx) => ({ idx, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floors[ranked[i % ranked.length].idx] += 1;
  }
  return floors;
}

/**
 * Deterministic hash-based slight weight variation per question title so
 * tables never look identical/copy-pasted while remaining reproducible.
 */
function seededWeights(seedStr: string, optionCount: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const baseTemplates: Record<number, number[]> = {
    2: [0.64, 0.36],
    3: [0.46, 0.34, 0.2],
    4: [0.36, 0.31, 0.21, 0.12],
    5: [0.28, 0.32, 0.18, 0.14, 0.08],
  };
  const base = baseTemplates[optionCount] ?? Array.from({ length: optionCount }, (_, i) => Math.max(1, optionCount - i));
  return base.map((w, idx) => {
    const jitter = (((h >>> (idx * 3)) & 7) - 3) * 0.018;
    return Math.max(0.06, w + jitter);
  });
}

function getEffectiveSampleN(draft: DraftDocument): number {
  const parsed = Number(draft.metadata.calculatedSampleN);
  if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  return 60;
}

function getSitePhrase(draft: DraftDocument): string {
  return draft.metadata.studySite.trim() || 'the study facility';
}

function getStudyTopicPhrase(draft: DraftDocument): string {
  const t = draft.metadata.exactTitle.trim();
  if (!t) return 'the study variables';
  return t.length > 90 ? `${t.slice(0, 90).trim()}…` : t;
}

function getObjectivesList(draft: DraftDocument): string[] {
  const explicit = draft.specificObjectives
    .map((o) => o.replace(/^[\s•\-*\d.)ivxIVX]+/, '').trim())
    .filter((o) => o.length >= 10);
  if (explicit.length > 0) return explicit;

  const sec152 = draft.sections.find((s) => s.number === '1.5.2' || s.number === '1.5')?.content || '';
  const parsed = sec152
    .split('\n')
    .map((l) => l.replace(/^[\s•\-*\d.)ivxIVX]+/, '').trim())
    .filter((l) => l.length >= 16 && /^(to\s|assess|determine|identify|evaluate|establish|examine|describe|explore)/i.test(l));
  if (parsed.length > 0) return parsed.slice(0, 6);

  return [
    `To determine the socio-demographic characteristics of respondents at ${getSitePhrase(draft)}.`,
    `To assess the level of knowledge and practice regarding the study focus at ${getSitePhrase(draft)}.`,
    `To identify facility and individual factors influencing outcomes at ${getSitePhrase(draft)}.`,
  ];
}

/**
 * FAST (<5ms) objective-mapped questionnaire generator — zero network wait.
 * Students get an immediate, structured questionnaire synced to their exact
 * objectives and locked sample size n. Optional AI polish can be run after.
 */
export function buildFastQuestionnaire(draft: DraftDocument, extraFocus = ''): QuestionnaireData {
  const site = getSitePhrase(draft);
  const sampleN = draft.metadata.calculatedSampleN.trim();
  const popN = draft.metadata.targetPopulationN.trim();
  const objectives = getObjectivesList(draft);
  const extraClean = extraFocus.trim();

  const sections: QuestionnaireSection[] = [
    {
      code: 'A',
      title: 'Socio-Demographic Characteristics',
      questions: [
        {
          id: 'q_age',
          text: 'What is your age bracket?',
          type: 'single',
          options: ['18–29 years', '30–39 years', '40–49 years', '50 years and above'],
          required: true,
        },
        {
          id: 'q_sex',
          text: 'What is your sex?',
          type: 'single',
          options: ['Female', 'Male'],
          required: true,
        },
        {
          id: 'q_education',
          text: 'What is your highest level of education / professional qualification?',
          type: 'single',
          options: ['Certificate / Primary', 'Diploma / Secondary', 'Higher Diploma / Degree', 'Postgraduate'],
          required: true,
        },
        {
          id: 'q_duration',
          text: `How long have you been attending or working at ${site}?`,
          type: 'single',
          options: ['Less than 1 year', '1–3 years', '4–6 years', 'Over 6 years'],
          required: true,
        },
      ],
    },
  ];

  const sectionCodes = ['B', 'C', 'D', 'E', 'F', 'G'];
  objectives.slice(0, 6).forEach((obj, idx) => {
    const code = sectionCodes[idx] || String.fromCharCode(66 + idx);
    const shortObj = obj.replace(/^to\s+/i, '').replace(/\.$/, '');
    const titleObj = shortObj.charAt(0).toUpperCase() + shortObj.slice(1);
    const lowerObj = obj.toLowerCase();

    const q1Options = lowerObj.includes('knowledge') || lowerObj.includes('awareness')
      ? ['Adequate knowledge', 'Moderate knowledge', 'Limited knowledge']
      : lowerObj.includes('practice') || lowerObj.includes('adherence') || lowerObj.includes('compliance') || lowerObj.includes('utilization')
      ? ['Always / Consistently', 'Sometimes', 'Rarely', 'Never']
      : ['Strongly Agree', 'Agree', 'Neutral', 'Disagree', 'Strongly Disagree'];

    const q2Options = lowerObj.includes('factor') || lowerObj.includes('barrier') || lowerObj.includes('challenge')
      ? ['Staffing / workload constraints', 'Knowledge or training gaps', 'Supply / resource shortage', 'Access or waiting time']
      : ['Yes, fully available', 'Partially available', 'Not available'];

    sections.push({
      code,
      title: titleObj.length > 68 ? `${titleObj.slice(0, 65).trim()}…` : titleObj,
      questions: [
        {
          id: `q_${code.toLowerCase()}_1`,
          text: `Overall, how would you rate your experience regarding: ${shortObj}?`,
          type: q1Options.length === 5 ? 'likert' : 'single',
          options: q1Options,
          required: true,
        },
        {
          id: `q_${code.toLowerCase()}_2`,
          text: `Which primary factor most affects ${shortObj.toLowerCase()} at ${site}?`,
          type: 'single',
          options: q2Options,
          required: true,
        },
        {
          id: `q_${code.toLowerCase()}_3`,
          text: `Have you received formal guidance, training, or counselling related to ${shortObj.toLowerCase()} in the past 12 months?`,
          type: 'single',
          options: ['Yes', 'No', 'Not sure'],
          required: true,
        },
        {
          id: `q_${code.toLowerCase()}_4`,
          text: extraClean
            ? `Additional focus (${extraClean}): Share any specific suggestion for improving this area.`
            : `What improvement would you recommend regarding ${shortObj.toLowerCase()} at ${site}?`,
          type: 'text',
          options: [],
          required: false,
        },
      ],
    });
  });

  const lockedSampleNote = sampleN
    ? `Locked Target Sample Size: n = ${sampleN}${popN ? ` (from N = ${popN})` : ''} — ${draft.metadata.sampleSizeFormula}.`
    : undefined;

  return {
    title: draft.metadata.exactTitle.trim()
      ? `Structured Questionnaire: ${draft.metadata.exactTitle.trim()}`
      : 'Structured Research Questionnaire',
    instructions: `Dear respondent, please tick (✓) the single best option for each closed question or write briefly in the open spaces provided. Participation is voluntary and confidential. All data will be used strictly for academic research at ${site}.`,
    lockedSampleNote,
    sections,
  };
}

/**
 * Generates realistic, internally consistent Chapter 4 tables/charts AND
 * Chapter 5 (5.1 Introduction, 5.2 Discussion, 5.3 Conclusions,
 * 5.4 Recommendations, 5.5 Summary) strictly locked to:
 *  - the exact sample size n from Chapter 3 (every table sums strictly to n and 100.0%)
 *  - the exact sections & options from the study's questionnaire
 *  - the exact study site and specific objectives (zero off-site names)
 */
export function generateCompleteChapter4And5(draft: DraftDocument): {
  tables: Chapter4Table[];
  ch4Sections: DocumentSection[];
  ch5Sections: DocumentSection[];
} {
  const n = getEffectiveSampleN(draft);
  const site = getSitePhrase(draft);
  const topic = getStudyTopicPhrase(draft);
  const objectives = getObjectivesList(draft);
  const questionnaire =
    draft.questionnaire && draft.questionnaire.sections.length > 0
      ? draft.questionnaire
      : buildFastQuestionnaire(draft);

  const tables: Chapter4Table[] = [];
  const chartCycle: Array<'bar' | 'pie' | 'line'> = ['bar', 'pie', 'bar', 'line', 'pie'];
  let tblIndex = 1;

  // Build tables directly from the study's questionnaire sections & options
  for (const sec of questionnaire.sections) {
    const closedQs = sec.questions.filter((q) => q.type !== 'text' && q.options.length >= 2);
    for (const q of closedQs) {
      if (tables.length >= 8) break;
      const options = q.options.slice(0, 6);
      const weights = seededWeights(`${sec.code}:${q.id}:${q.text}`, options.length);
      const counts = allocateToExactN(n, weights);
      const rows = options.map((opt, idx) => ({
        id: uid('r'),
        category: opt,
        frequency: counts[idx],
      }));

      // Identify modal (highest) and lowest response for crisp academic narrative
      const sorted = [...rows].sort((a, b) => b.frequency - a.frequency);
      const top = sorted[0];
      const topPct = ((top.frequency / n) * 100).toFixed(1);
      const low = sorted[sorted.length - 1];
      const lowPct = ((low.frequency / n) * 100).toFixed(1);
      const runnerUp = sorted[1];
      const runnerPct = runnerUp ? ((runnerUp.frequency / n) * 100).toFixed(1) : '0.0';

      const cleanTitle = q.text.replace(/\?$/, '').trim();
      const shortVar = sec.title.length > 36 ? sec.title.slice(0, 33).trim() + '…' : sec.title;
      const numStr = `4.${tblIndex}`;
      const chartType =
        options.length === 2
          ? 'pie'
          : chartCycle[(tblIndex - 1) % chartCycle.length];

      const narrative = `Table ${numStr} shows that out of the ${n} respondents at ${site}, the majority (${top.frequency}; ${topPct}%) selected "${top.category}"${
        runnerUp && options.length >= 3
          ? `, followed by "${runnerUp.category}" (${runnerUp.frequency}; ${runnerPct}%)`
          : ''
      }. The lowest proportion was recorded for "${low.category}" (${low.frequency}; ${lowPct}%). All frequencies reconcile strictly to the locked sample size n = ${n} (100.0%).`;

      tables.push({
        id: uid('tbl'),
        number: numStr,
        title: `Section ${sec.code}: ${cleanTitle}`,
        figureNumber: numStr,
        figureCaption: `Distribution of respondents by "${cleanTitle}" at ${site} (n = ${n})`,
        chartType,
        variableLabel: shortVar || 'Category',
        rows,
        narrative,
        isIllustrative: true,
      });

      tblIndex += 1;
    }
    if (tables.length >= 8) break;
  }

  // Guarantee at least 5 tables even if questionnaire had very few closed questions
  const fallbackDefs: Array<{ title: string; variable: string; options: string[]; chart: 'bar' | 'pie' | 'line' }> = [
    {
      title: 'Overall level of knowledge / awareness on the study topic',
      variable: 'Knowledge level',
      options: ['High', 'Moderate', 'Low'],
      chart: 'pie',
    },
    {
      title: 'Reported practice / adherence level among respondents',
      variable: 'Practice level',
      options: ['Consistently practised', 'Partially practised', 'Rarely practised'],
      chart: 'bar',
    },
    {
      title: 'Primary barrier reported by respondents',
      variable: 'Reported barrier',
      options: ['Resource / supply gap', 'Training / knowledge gap', 'Workload / time', 'Other barriers'],
      chart: 'bar',
    },
    {
      title: 'Overall satisfaction / outcome rating',
      variable: 'Outcome rating',
      options: ['Met expectation', 'Partially met', 'Below expectation'],
      chart: 'line',
    },
    {
      title: 'Recommendation for targeted quality improvement',
      variable: 'Priority action',
      options: ['Continuous training', 'Resource strengthening', 'Supervision & feedback'],
      chart: 'pie',
    },
  ];
  let fbIdx = 0;
  while (tables.length < 5 && fbIdx < fallbackDefs.length) {
    const def = fallbackDefs[fbIdx++];
    const counts = allocateToExactN(n, seededWeights(def.title, def.options.length));
    const rows = def.options.map((opt, idx) => ({ id: uid('r'), category: opt, frequency: counts[idx] }));
    const sorted = [...rows].sort((a, b) => b.frequency - a.frequency);
    const numStr = `4.${tblIndex}`;
    tables.push({
      id: uid('tbl'),
      number: numStr,
      title: def.title,
      figureNumber: numStr,
      figureCaption: `${def.title} at ${site} (n = ${n})`,
      chartType: def.chart,
      variableLabel: def.variable,
      rows,
      narrative: `Out of ${n} respondents at ${site}, "${sorted[0].category}" accounted for the largest share (${sorted[0].frequency}; ${((sorted[0].frequency / n) * 100).toFixed(1)}%), reconciling strictly to n = ${n} (100.0%).`,
      isIllustrative: true,
    });
    tblIndex += 1;
  }

  // Build clean sequential Chapter 4 prose sections (4.1, 4.2, 4.3, 4.4)
  const topFindingsBullets = tables
    .slice(0, 5)
    .map((t) => {
      const top = [...t.rows].sort((a, b) => b.frequency - a.frequency)[0];
      const pct = ((top.frequency / n) * 100).toFixed(1);
      return `For ${t.title.replace(/^Section [A-Z]:\s*/i, '')}, the leading response was "${top.category}" (${top.frequency}/${n}; ${pct}%).`;
    })
    .join(' ');

  const demoTableCount = questionnaire.sections[0]?.questions.filter((q) => q.type !== 'text').length ?? 2;
  const ch4Sections: DocumentSection[] = [
    {
      id: '4.1',
      chapter: 4,
      number: '4.1',
      heading: 'Response rate',
      content: `A total of ${n} questionnaires were administered to eligible respondents at ${site} in line with the locked Chapter 3 sample size (n = ${n}). All ${n} questionnaires were completed, verified for internal completeness, and included in the analysis, yielding an effective response rate of 100.0%. Every table and figure presented in this chapter reconciles strictly to n = ${n} (100.0%).`,
    },
    {
      id: '4.2',
      chapter: 4,
      number: '4.2',
      heading: 'Socio-demographic characteristics of respondents',
      content: `Section A of the data collection instrument captured ${Math.min(demoTableCount, tables.length)} core socio-demographic variables among the ${n} participants at ${site}. The detailed frequency distributions and percentage breakdowns are displayed in the corresponding tables and figures below. All totals sum exactly to n = ${n} (100.0%).`,
    },
    {
      id: '4.3',
      chapter: 4,
      number: '4.3',
      heading: 'Findings aligned to specific objectives',
      content: `This section presents results organised directly according to the specific objectives of the study and the corresponding sections of the structured questionnaire administered at ${site}. Tables and figures report both absolute frequencies (n) and exact percentages (%), with accompanying interpretations referencing each dominant and minority category.`,
    },
    {
      id: '4.4',
      chapter: 4,
      number: '4.4',
      heading: 'Summary of key findings',
      content: `Across the ${n} respondents assessed at ${site}, the illustrative dataset highlights clear patterns linked to the study objectives. ${topFindingsBullets} Note: Figures in this generated draft are watermarked as illustrative and may be edited directly in Chapter 4 Maker whenever new field data are collected.`,
    },
  ];

  // Build clean sequential Chapter 5 strictly from those Chapter 4 findings & objectives
  // Exact KMTC numbering: 5.1, 5.2 (5.2.1..), 5.3 (5.3.1..), 5.4 (5.4.1..), 5.5
  const nonDemoTables = tables.slice(Math.min(2, Math.max(0, tables.length - 3)));

  const ch5Sections: DocumentSection[] = [
    {
      id: '5.1',
      chapter: 5,
      number: '5.1',
      heading: 'Introduction',
      content: `This chapter presents the discussion of the findings reported in Chapter Four, draws conclusions aligned directly to the specific objectives, and puts forward actionable recommendations for ${site}. All interpretations strictly reflect the locked sample size of n = ${n} respondents assessed for the study titled "${topic}".`,
    },
    {
      id: '5.2',
      chapter: 5,
      number: '5.2',
      heading: 'Discussion',
      content: `The discussion below interprets the primary findings from ${site} in relation to the specific objectives established in Chapter One and relevant literature reviewed in Chapter Two.`,
    },
  ];

  objectives.slice(0, 4).forEach((obj, idx) => {
    const cleanObj = obj.replace(/\.$/, '');
    const tbl = nonDemoTables[idx % nonDemoTables.length] ?? tables[idx % tables.length];
    const sorted = [...tbl.rows].sort((a, b) => b.frequency - a.frequency);
    const lead = sorted[0];
    const leadPct = ((lead.frequency / n) * 100).toFixed(1);
    const second = sorted[1];
    const secondPct = second ? ((second.frequency / n) * 100).toFixed(1) : null;

    ch5Sections.push({
      id: `5.2.${idx + 1}`,
      chapter: 5,
      number: `5.2.${idx + 1}`,
      heading: cleanObj.replace(/^to\s+/i, '').charAt(0).toUpperCase() + cleanObj.replace(/^to\s+/i, '').slice(1),
      content: `With regard to Objective ${idx + 1} (${cleanObj}), Table ${tbl.number} demonstrated that ${lead.frequency} respondents (${leadPct}%) at ${site} reported "${lead.category}"${
        second && secondPct ? `, while ${second.frequency} (${secondPct}%) reported "${second.category}"` : ''
      }. This distribution suggests that targeted interventions addressing the dominant category could yield measurable quality improvements within ${site}. Consistent with related empirical literature, strengthened institutional support, clear standard operating procedures, and continuous capacity building remain pivotal to sustaining desirable outcomes. Students replacing these illustrative values with actual field data should update the percentages above and verify exact comparisons against published local studies in Chapter Two.`,
    });
  });

  ch5Sections.push({
    id: '5.3',
    chapter: 5,
    number: '5.3',
    heading: 'Conclusions',
    content: `Based on the findings from the ${n} participants assessed at ${site}, the study draws the following objective-aligned conclusions:`,
  });

  objectives.slice(0, 4).forEach((obj, idx) => {
    const tbl = nonDemoTables[idx % nonDemoTables.length] ?? tables[idx % tables.length];
    const lead = [...tbl.rows].sort((a, b) => b.frequency - a.frequency)[0];
    const leadPct = ((lead.frequency / n) * 100).toFixed(1);
    ch5Sections.push({
      id: `5.3.${idx + 1}`,
      chapter: 5,
      number: `5.3.${idx + 1}`,
      heading: `Conclusion on Objective ${idx + 1}`,
      content: `Regarding "${obj.replace(/\.$/, '')}", the predominant finding at ${site} was "${lead.category}" (${lead.frequency}/${n}; ${leadPct}%), indicating a priority area requiring structured follow-up and monitoring.`,
    });
  });

  ch5Sections.push({
    id: '5.4',
    chapter: 5,
    number: '5.4',
    heading: 'Recommendations',
    content: `Informed by the conclusions above, the following practical recommendations are proposed for implementation at ${site} and for future researchers:`,
  });

  ch5Sections.push(
    {
      id: '5.4.1',
      chapter: 5,
      number: '5.4.1',
      heading: `Recommendations for practice and management at ${site}`,
      content: `Facility leadership and departmental teams at ${site} should strengthen routine continuous professional education, maintain consistent availability of essential guidelines and supplies, and integrate regular audit-and-feedback cycles aligned directly to the gaps identified in Chapter Four (n = ${n}).`,
    },
    {
      id: '5.4.2',
      chapter: 5,
      number: '5.4.2',
      heading: 'Recommendations for policy',
      content: `Relevant county health departments and institutional training committees should align local operational protocols and mentorship plans with evidence emerging from periodic facility-level assessments such as the present study.`,
    },
    {
      id: '5.4.3',
      chapter: 5,
      number: '5.4.3',
      heading: 'Recommendations for further research',
      content: `Further multi-site longitudinal or mixed-methods studies incorporating larger probability samples beyond ${site} are recommended to evaluate long-term trends and test targeted quality improvement interventions.`,
    },
    {
      id: '5.5',
      chapter: 5,
      number: '5.5',
      heading: 'Summary',
      content: `In summary, Chapter Five integrated the findings from n = ${n} respondents at ${site} into an objective-aligned discussion, evidence-grounded conclusions, and practical recommendations for service delivery, policy, and future enquiry. Before final KMTC submission, ensure all illustrative Chapter Four values are replaced with verified field data where applicable and confirm alignment with the Abstract and References.`,
    }
  );

  return { tables, ch4Sections, ch5Sections };
}

/**
 * Merges generated Ch 4 & Ch 5 sections cleanly into the draft with strict
 * sequential numbering and zero duplicate/foreign headings.
 */
export function applyGeneratedChapter4And5ToDraft(draft: DraftDocument): DraftDocument {
  const { tables, ch4Sections, ch5Sections } = generateCompleteChapter4And5(draft);
  const keptOther = draft.sections.filter((s) => s.chapter !== 4 && s.chapter !== 5);
  const nextStudyType = draft.metadata.studyType === 'Proposal' ? 'Dissertation' : draft.metadata.studyType;
  const merged = sanitizeAndOrderSections([...keptOther, ...ch4Sections, ...ch5Sections], nextStudyType);

  return {
    ...draft,
    metadata: {
      ...draft.metadata,
      studyType: nextStudyType,
      calculatedSampleN: draft.metadata.calculatedSampleN.trim() || String(getEffectiveSampleN(draft)),
    },
    sections: merged,
    chapter4Tables: tables,
    isIllustrativeDataMode: true,
    updatedAt: new Date().toISOString(),
  };
}
