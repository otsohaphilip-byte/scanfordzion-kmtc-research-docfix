import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  NumberFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { AppSettings, DraftDocument, TableGridData } from '../types/kmtc';
import {
  KMTC_INSTITUTION,
  buildDynamicTOC,
  cleanReferencesList,
  formatDepartmentLabel,
  getActiveChapters,
  getChapterHeading,
  getDeclarationStatement,
  getSubmissionStatement,
  sanitizeAndOrderSections,
  sanitizeExportFileName,
  syncField,
} from './kmtcRules';
import { renderChapter4ChartToPng } from './chartToPng';

// Exact KMTC/QP-04/PRD/GUD (May 2024) dimensions in twips (1 in = 1440 twips, 1 mm = 56.6929 twips)
const mm = (val: number) => Math.round((val / 25.4) * 1440);
const A4_WIDTH = mm(210); // 11906 twips
const A4_HEIGHT = mm(297); // 16838 twips
const MARGIN_LEFT = mm(40); // 2268 twips (~1.57 in)
const MARGIN_OTHER = mm(25); // 1417 twips (~0.98 in)
const CONTENT_WIDTH = A4_WIDTH - MARGIN_LEFT - MARGIN_OTHER; // 8221 twips (~145mm / 5.71 in printable width)

// Map/image bounded max width: ~5.45 in (524px at 96dpi) safely inside 145mm printable width (<= 15.2cm / 6.0 in)
const MAX_IMAGE_WIDTH_PX = 524;
const MAX_IMAGE_HEIGHT_PX = 640;

function dataUrlToUint8(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 600 });
    img.onerror = () => resolve({ width: 800, height: 600 });
    img.src = dataUrl;
  });
}

function imgTypeFromMime(mime: string): 'png' | 'jpg' {
  return mime.includes('png') ? 'png' : 'jpg';
}

export async function generateKmtcDocx(
  draft: DraftDocument,
  settings: AppSettings
): Promise<{ blob: Blob; fileName: string }> {
  const meta = draft.metadata;
  const fontSizeHalfPt = settings.fontSize * 2;
  const bodyAlign =
    settings.bodyAlignment === 'left' ? AlignmentType.LEFT : AlignmentType.JUSTIFIED;
  const isProposal = meta.studyType === 'Proposal';
  const tocBlueHex = (settings.tocNumberColorHex || '#2B6CB0').replace('#', '').toUpperCase();
  const showTocNumbers = settings.showTocPageNumbers !== false;

  const makeRun = (
    text: string,
    opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string }
  ) =>
    new TextRun({
      text,
      font: 'Times New Roman',
      size: opts?.size ?? fontSizeHalfPt,
      color: opts?.color ?? '000000',
      bold: opts?.bold ?? false,
      italics: opts?.italics ?? false,
    });

  const makeBodyP = (text: string, spacingAfter = 120) =>
    new Paragraph({
      alignment: bodyAlign,
      spacing: { line: 480, after: spacingAfter },
      children: [makeRun(text)],
    });

  const makeSingleP = (
    text: string,
    opts?: {
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      bold?: boolean;
      italics?: boolean;
      color?: string;
      after?: number;
      before?: number;
    }
  ) =>
    new Paragraph({
      alignment: opts?.align ?? AlignmentType.LEFT,
      spacing: { line: 240, before: opts?.before ?? 0, after: opts?.after ?? 80 },
      children: [
        makeRun(text, { bold: opts?.bold, italics: opts?.italics, color: opts?.color }),
      ],
    });

  const makeChapterTitle = (title: string) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 360, before: 120, after: 240 },
      children: [makeRun(title.toUpperCase(), { bold: true, size: fontSizeHalfPt + 2 })],
    });

  const makeSubHeading = (title: string) =>
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { line: 360, before: 200, after: 100 },
      children: [makeRun(title, { bold: true })],
    });

  const makeCenteredFooter = () =>
    new Footer({
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              children: [PageNumber.CURRENT],
              font: 'Times New Roman',
              size: fontSizeHalfPt,
              color: '000000',
            }),
          ],
        }),
      ],
    });

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  const tableBorders = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    left: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
    right: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: '666666' },
    insideVertical: { style: BorderStyle.SINGLE, size: 4, color: '666666' },
  };

  const renderGridTable = (grid: TableGridData) => {
    const colCount = Math.max(grid.headers.length, 1);
    const colW = Math.floor(CONTENT_WIDTH / colCount);
    return new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: Array(colCount).fill(colW),
      borders: tableBorders,
      rows: [
        new TableRow({
          tableHeader: true,
          children: grid.headers.map(
            (h) =>
              new TableCell({
                width: { size: colW, type: WidthType.DXA },
                shading: { fill: 'F2EFEA', type: ShadingType.CLEAR, color: 'auto' },
                children: [
                  new Paragraph({
                    spacing: { line: 240, before: 40, after: 40 },
                    children: [makeRun(h, { bold: true, size: fontSizeHalfPt - 2 })],
                  }),
                ],
              })
          ),
        }),
        ...grid.rows.map(
          (row) =>
            new TableRow({
              children: row.map(
                (cell) =>
                  new TableCell({
                    width: { size: colW, type: WidthType.DXA },
                    children: [
                      new Paragraph({
                        alignment: /[■✓✔☑]/.test(cell) ? AlignmentType.CENTER : AlignmentType.LEFT,
                        spacing: { line: 240, before: 30, after: 30 },
                        children: [makeRun(cell, { size: fontSizeHalfPt - 2 })],
                      }),
                    ],
                  })
              ),
            })
        ),
      ],
    });
  };

  const pagePropsBase = {
    size: { width: A4_WIDTH, height: A4_HEIGHT },
    margin: {
      left: MARGIN_LEFT,
      top: MARGIN_OTHER,
      right: MARGIN_OTHER,
      bottom: MARGIN_OTHER,
      footer: mm(12),
    },
  };

  // ========================
  // SECTION 1: COVER PAGE (Unnumbered, single-spaced, NO KMTC logo)
  // Includes: Title, Researcher Name, Admission Number, KMTC, Department, Year
  // ========================
  const displayYear = meta.submissionDate.trim() || meta.year || String(new Date().getFullYear());
  const coverChildren: Paragraph[] = [
    new Paragraph({
      spacing: { before: 1200, after: 200 },
      alignment: AlignmentType.CENTER,
      children: [makeRun(syncField(meta.exactTitle, 'exactTitle').toUpperCase(), { bold: true, size: fontSizeHalfPt + 4 })],
    }),
    new Paragraph({
      spacing: { before: 1200, after: 120 },
      alignment: AlignmentType.CENTER,
      children: [makeRun(syncField(meta.studentName, 'studentName').toUpperCase(), { bold: true })],
    }),
    new Paragraph({
      spacing: { after: 160 },
      alignment: AlignmentType.CENTER,
      children: [makeRun(syncField(meta.admissionNumber, 'admissionNumber'), { bold: true })],
    }),
    new Paragraph({
      spacing: { after: 100 },
      alignment: AlignmentType.CENTER,
      children: [makeRun(meta.campus.trim() ? `${KMTC_INSTITUTION} — ${meta.campus.trim()}` : KMTC_INSTITUTION, { bold: true })],
    }),
    new Paragraph({
      spacing: { after: 900 },
      alignment: AlignmentType.CENTER,
      children: [makeRun(formatDepartmentLabel(meta.department, 'Department of [VERIFY: department]'))],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 260, before: 600, after: 1100 },
      children: [makeRun(getSubmissionStatement(meta))],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 240, before: 700 },
      children: [makeRun(displayYear, { bold: true })],
    }),
  ];

  // ========================
  // SECTION 2: PRELIMINARIES (Lowercase Roman i, ii, iii...)
  // ========================
  const prelimChildren: Array<Paragraph | Table> = [];

  // Declaration
  prelimChildren.push(makeChapterTitle('DECLARATION'));
  prelimChildren.push(makeBodyP(getDeclarationStatement(meta), 240));
  prelimChildren.push(
    makeSingleP('Signature: __________________________________    Date: ______________________', { before: 280, after: 80 }),
    makeSingleP(`Name: ${syncField(meta.studentName, 'studentName')}`, { bold: true, after: 40 }),
    makeSingleP(`Admission Number: ${syncField(meta.admissionNumber, 'admissionNumber')}`, { after: 320 }),
    makeSingleP('Supervisors:', { bold: true, before: 180, after: 80 }),
    makeSingleP(
      `This ${meta.studyType.toLowerCase()} has been submitted for review with our approval as supervisors.`,
      { after: 280 }
    ),
    makeSingleP('1. Signature: _______________________________    Date: ______________________', { after: 60 }),
    makeSingleP(`    ${syncField(meta.supervisor1Name, 'supervisor1Name')}`, { bold: true, after: 20 }),
    makeSingleP(`    ${syncField(meta.supervisor1Dept || meta.department, 'supervisor1Dept')}`, { after: 260 }),
    makeSingleP('2. Signature: _______________________________    Date: ______________________', { after: 60 }),
    makeSingleP(`    ${syncField(meta.supervisor2Name, 'supervisor2Name')}`, { bold: true, after: 20 }),
    makeSingleP(`    ${syncField(meta.supervisor2Dept || 'External Affiliation', 'supervisor2Dept')}`, { after: 480 }),
    makeSingleP(
      `© Copyright, ${meta.year || new Date().getFullYear()}. ${syncField(meta.studentName, 'studentName')}. All rights reserved.`,
      { before: 320, italics: true, align: AlignmentType.CENTER }
    )
  );

  // Dedication (Dissertation/Case Study OR if user explicitly entered it)
  if (!isProposal || draft.dedication.trim()) {
    prelimChildren.push(new Paragraph({ children: [new PageBreak()] }));
    prelimChildren.push(makeChapterTitle('DEDICATION'));
    prelimChildren.push(makeBodyP(draft.dedication.trim() || '[VERIFY: dedication — maximum 25 words]'));
  }

  // Acknowledgement (Dissertation/Case Study OR if user explicitly entered it)
  if (!isProposal || draft.acknowledgement.trim()) {
    prelimChildren.push(new Paragraph({ children: [new PageBreak()] }));
    prelimChildren.push(makeChapterTitle('ACKNOWLEDGEMENT'));
    prelimChildren.push(makeBodyP(draft.acknowledgement.trim() || '[VERIFY: acknowledgement — maximum 200 words]'));
  }

  // Dynamic Table of Contents — Fixed-layout borderless 2-column table for guaranteed cross-device right alignment (WPS Android / Word / LibreOffice)
  // Honours ON/OFF page-numbering toggle and light-blue numbers/figures!
  const tocEntries = buildDynamicTOC(draft);
  const tocNumColW = 900;
  const tocLabelColW = CONTENT_WIDTH - tocNumColW;

  prelimChildren.push(new Paragraph({ children: [new PageBreak()] }));
  prelimChildren.push(makeChapterTitle('TABLE OF CONTENTS'));
  prelimChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [tocLabelColW, tocNumColW],
      borders: noBorders,
      rows: tocEntries.map(
        (entry) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: tocLabelColW, type: WidthType.DXA },
                borders: {
                  bottom: {
                    style: BorderStyle.DOTTED,
                    size: 2,
                    color: 'BBBBBB',
                  },
                },
                children: [
                  new Paragraph({
                    indent: entry.level === 2 ? { left: 320 } : undefined,
                    spacing: { line: 240, before: entry.level === 1 ? 60 : 20, after: 40 },
                    children: [
                      makeRun(entry.label, {
                        bold: entry.level === 1,
                        size: fontSizeHalfPt - (entry.level === 2 ? 1 : 0),
                        color: entry.isFigureOrTable ? tocBlueHex : '000000',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: tocNumColW, type: WidthType.DXA },
                borders: {
                  bottom: {
                    style: BorderStyle.DOTTED,
                    size: 2,
                    color: 'BBBBBB',
                  },
                },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { line: 240, before: entry.level === 1 ? 60 : 20, after: 40 },
                    children: [
                      makeRun(showTocNumbers ? entry.pageLabel : '', {
                        bold: entry.level === 1,
                        size: fontSizeHalfPt - (entry.level === 2 ? 1 : 0),
                        color: tocBlueHex, // Light-blue page numbers
                      }),
                    ],
                  }),
                ],
              }),
            ],
          })
      ),
    })
  );

  // List of Tables & List of Figures (Dissertation / Case Study)
  if (!isProposal) {
    prelimChildren.push(new Paragraph({ children: [new PageBreak()] }));
    prelimChildren.push(makeChapterTitle('LIST OF TABLES'));
    if (draft.chapter4Tables.length === 0) {
      prelimChildren.push(makeSingleP('No tables recorded yet.'));
    } else {
      prelimChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          columnWidths: [tocLabelColW, tocNumColW],
          borders: noBorders,
          rows: draft.chapter4Tables.map(
            (tbl) =>
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: tocLabelColW, type: WidthType.DXA },
                    children: [
                      new Paragraph({
                        spacing: { line: 260, after: 60 },
                        children: [
                          makeRun(`Table ${tbl.number}: `, { bold: true, color: tocBlueHex }),
                          makeRun(tbl.title),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: tocNumColW, type: WidthType.DXA },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        spacing: { line: 260, after: 60 },
                        children: [
                          makeRun(showTocNumbers ? tbl.number : '', { bold: true, color: tocBlueHex }),
                        ],
                      }),
                    ],
                  }),
                ],
              })
          ),
        })
      );
    }

    prelimChildren.push(new Paragraph({ children: [new PageBreak()] }));
    prelimChildren.push(makeChapterTitle('LIST OF FIGURES'));
    const figs = draft.chapter4Tables.filter((t) => t.chartType !== 'none');
    if (figs.length === 0) {
      prelimChildren.push(makeSingleP('No figures recorded yet.'));
    } else {
      prelimChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          columnWidths: [tocLabelColW, tocNumColW],
          borders: noBorders,
          rows: figs.map(
            (fig) =>
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: tocLabelColW, type: WidthType.DXA },
                    children: [
                      new Paragraph({
                        spacing: { line: 260, after: 60 },
                        children: [
                          makeRun(`Figure ${fig.figureNumber}: `, { bold: true, color: tocBlueHex }),
                          makeRun(fig.figureCaption),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: tocNumColW, type: WidthType.DXA },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        spacing: { line: 260, after: 60 },
                        children: [
                          makeRun(showTocNumbers ? fig.figureNumber : '', { bold: true, color: tocBlueHex }),
                        ],
                      }),
                    ],
                  }),
                ],
              })
          ),
        })
      );
    }
  }

  // Abbreviations (Alphabetical)
  prelimChildren.push(new Paragraph({ children: [new PageBreak()] }));
  prelimChildren.push(makeChapterTitle('ABBREVIATIONS, ACRONYMS AND SYMBOLS'));
  const sortedAbbr = [...draft.abbreviations].sort((a, b) => a.term.localeCompare(b.term));
  if (sortedAbbr.length === 0) {
    prelimChildren.push(makeSingleP('[VERIFY: Add alphabetical abbreviations and acronyms used in the study.]'));
  } else {
    for (const item of sortedAbbr) {
      prelimChildren.push(
        new Paragraph({
          spacing: { line: 260, after: 80 },
          children: [makeRun(item.term, { bold: true }), makeRun(` (${item.meaning})`)],
        })
      );
    }
  }

  // Definition of Terms (Alphabetical)
  prelimChildren.push(new Paragraph({ children: [new PageBreak()] }));
  prelimChildren.push(makeChapterTitle('DEFINITION OF TERMS'));
  const sortedDefs = [...draft.definitions].sort((a, b) => a.term.localeCompare(b.term));
  if (sortedDefs.length === 0) {
    prelimChildren.push(makeSingleP('[VERIFY: Add alphabetical operational definitions of key study terms.]'));
  } else {
    for (const item of sortedDefs) {
      prelimChildren.push(
        new Paragraph({
          alignment: bodyAlign,
          spacing: { line: 260, after: 100 },
          children: [makeRun(`${item.term}: `, { bold: true }), makeRun(item.definition)],
        })
      );
    }
  }

  // Abstract (Single-spaced, unparagraphed block, <=350 words, 3-8 keywords)
  prelimChildren.push(new Paragraph({ children: [new PageBreak()] }));
  prelimChildren.push(makeChapterTitle('ABSTRACT'));
  const abstractBlock = draft.abstract.replace(/\s*\n+\s*/g, ' ').trim();
  prelimChildren.push(
    new Paragraph({
      alignment: bodyAlign,
      spacing: { line: 240, after: 200 },
      children: [
        makeRun(
          abstractBlock ||
            `[VERIFY: abstract — single-spaced unparagraphed block, max 350 words, ${isProposal ? 'future' : 'past'} tense]`
        ),
      ],
    })
  );
  prelimChildren.push(
    new Paragraph({
      spacing: { line: 240, before: 120 },
      children: [
        makeRun('Key words: ', { bold: true }),
        makeRun(draft.keywords.trim() || '[VERIFY: 3 to 8 keywords separated by commas]'),
      ],
    })
  );

  // ========================
  // SECTION 3: MAIN BODY, REFERENCES & APPENDICES (Arabic 1, 2, 3...)
  // ========================
  const mainChildren: Array<Paragraph | Table> = [];
  const activeChapters = getActiveChapters(meta.studyType);
  const cleanSections = sanitizeAndOrderSections(draft.sections, meta.studyType);

  for (let idx = 0; idx < activeChapters.length; idx++) {
    const ch = activeChapters[idx];
    if (idx > 0) mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
    mainChildren.push(makeChapterTitle(getChapterHeading(ch, meta.studyType)));

    const chSections = cleanSections.filter(
      (s) => s.chapter === ch && s.content.trim().length > 0
    );

    if (chSections.length === 0 && !(ch === 4 && draft.chapter4Tables.length > 0)) {
      mainChildren.push(
        makeBodyP(
          `[VERIFY: Chapter ${ch} prose has not yet been entered. Add continuous academic prose for this chapter in ${isProposal ? 'future' : 'past'} tense before submission.]`
        )
      );
    }

    for (const s of chSections) {
      mainChildren.push(makeSubHeading(`${s.number} ${s.heading}`));
      const paragraphs = s.content.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      for (const p of paragraphs) {
        mainChildren.push(makeBodyP(p));
      }

      if (s.number === '1.5' && (draft.broadObjective.trim() || draft.specificObjectives.length > 0)) {
        if (draft.broadObjective.trim() && !s.content.includes(draft.broadObjective.trim())) {
          mainChildren.push(makeSubHeading('Broad objective'));
          mainChildren.push(makeBodyP(draft.broadObjective.trim()));
        }
        if (draft.specificObjectives.length > 0) {
          mainChildren.push(makeSubHeading('Specific objectives'));
          draft.specificObjectives.forEach((obj, i) => {
            if (obj.trim()) mainChildren.push(makeBodyP(`${i + 1}. ${obj.trim()}`, 60));
          });
        }
      }
    }

    // Chapter 4 Dynamic Tables & Charts
    if (ch === 4 && draft.chapter4Tables.length > 0) {
      if (draft.isIllustrativeDataMode) {
        mainChildren.push(
          makeSingleP(
            'WATERMARK — ILLUSTRATIVE DRAFT DATA ONLY: Replace the simulated figures below with actual coded field data before submission.',
            { bold: true, italics: true, color: '9B7B3C', after: 140 }
          )
        );
      }

      for (const tbl of draft.chapter4Tables) {
        const total = tbl.rows.reduce((sum, r) => sum + (Number(r.frequency) || 0), 0) || 1;
        // Table title strictly ABOVE table
        mainChildren.push(
          new Paragraph({
            spacing: { line: 240, before: 200, after: 80 },
            children: [
              makeRun(`Table ${tbl.number}: `, { bold: true, color: tocBlueHex }),
              makeRun(`${tbl.title}${tbl.isIllustrative ? ' [Illustrative Draft]' : ''}`, { bold: true }),
            ],
          })
        );

        const grid: TableGridData = {
          headers: [tbl.variableLabel || 'Category', 'Frequency (n)', 'Percentage (%)'],
          rows: [
            ...tbl.rows.map((r) => [
              r.category,
              String(r.frequency),
              `${(((Number(r.frequency) || 0) / total) * 100).toFixed(1)}%`,
            ]),
            ['Total', String(total), '100.0%'],
          ],
        };
        mainChildren.push(renderGridTable(grid));

        // Chart image with caption strictly BELOW
        if (tbl.chartType !== 'none') {
          const png = await renderChapter4ChartToPng(tbl);
          if (png) {
            mainChildren.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 200, after: 60 },
                children: [
                  new ImageRun({
                    data: png.bytes,
                    transformation: { width: 490, height: 245 },
                    type: 'png',
                  }),
                ],
              })
            );
            mainChildren.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { line: 240, after: 140 },
                children: [
                  makeRun(`Figure ${tbl.figureNumber}: `, { italics: true, bold: true, color: tocBlueHex }),
                  makeRun(tbl.figureCaption, { italics: true }),
                ],
              })
            );
          }
        }

        if (tbl.narrative.trim()) {
          mainChildren.push(makeBodyP(tbl.narrative.trim()));
        }
      }
    }
  }

  // REFERENCES (Single-spaced, alphabetical A-Z, hanging indent, stripped of junk)
  mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
  mainChildren.push(makeChapterTitle('REFERENCES'));
  const { cleaned: cleanRefs } = cleanReferencesList(draft.references);
  if (cleanRefs.length === 0) {
    mainChildren.push(makeSingleP('[VERIFY: Add at least 10 verifiable APA 7th edition references in alphabetical order.]'));
  } else {
    for (const ref of cleanRefs) {
      mainChildren.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          indent: { left: 720, hanging: 720 },
          spacing: { line: 240, after: 120 },
          children: [makeRun(ref)],
        })
      );
    }
  }

  // ========================
  // APPENDICES — EVERY Appendix on its own separate page with numbered title
  // ========================
  let appendixIndex = 1;
  const toRomanUpper = (n: number) =>
    ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1] ?? String(n);

  // Appendix I: Work Plan / Gantt chart
  mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
  mainChildren.push(makeChapterTitle(`APPENDIX ${toRomanUpper(appendixIndex++)}: WORK PLAN / GANTT CHART`));
  if (draft.appendices.uploadedWorkPlanTable) {
    mainChildren.push(renderGridTable(draft.appendices.uploadedWorkPlanTable));
  } else {
    const wpGrid: TableGridData = {
      headers: ['Activity', ...draft.appendices.workPlanColumns],
      rows: draft.appendices.workPlanRows.map((r) => [
        r.activity,
        ...draft.appendices.workPlanColumns.map((_, i) => (r.months[i] ? '■' : '')),
      ]),
    };
    mainChildren.push(renderGridTable(wpGrid));
  }

  // Appendix II: Estimated Budget
  mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
  mainChildren.push(makeChapterTitle(`APPENDIX ${toRomanUpper(appendixIndex++)}: ESTIMATED BUDGET`));
  if (draft.appendices.uploadedBudgetTable) {
    mainChildren.push(renderGridTable(draft.appendices.uploadedBudgetTable));
  } else if (draft.appendices.budgetRows.length > 0) {
    let grandTotal = 0;
    const rows = draft.appendices.budgetRows.map((r) => {
      const sub = (Number(r.unitCost) || 0) * (Number(r.quantity) || 0);
      grandTotal += sub;
      return [r.item, Number(r.unitCost).toLocaleString(), String(r.quantity), sub.toLocaleString()];
    });
    rows.push(['Grand Total (KES)', '', '', grandTotal.toLocaleString()]);
    mainChildren.push(
      renderGridTable({
        headers: ['Item Description', 'Unit Cost (KES)', 'Quantity', 'Total (KES)'],
        rows,
      })
    );
  } else {
    mainChildren.push(makeSingleP('[VERIFY: Add estimated budget items in the Appendix Maker.]'));
  }

  // Appendix III: Participant Information Sheet
  if (draft.appendices.participantInfoSheet.trim()) {
    mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
    mainChildren.push(makeChapterTitle(`APPENDIX ${toRomanUpper(appendixIndex++)}: PARTICIPANT INFORMATION SHEET`));
    draft.appendices.participantInfoSheet.split(/\n+/).forEach((line) => {
      if (line.trim()) mainChildren.push(makeBodyP(line.trim(), 80));
    });
  }

  // Appendix IV: Informed Consent Form
  if (draft.appendices.consentForm.trim()) {
    mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
    mainChildren.push(makeChapterTitle(`APPENDIX ${toRomanUpper(appendixIndex++)}: INFORMED CONSENT FORM`));
    draft.appendices.consentForm.split(/\n+/).forEach((line) => {
      if (line.trim()) mainChildren.push(makeBodyP(line.trim(), 80));
    });
  }

  // Questionnaire (includes locked sample note)
  if (draft.questionnaire && draft.questionnaire.sections.length > 0) {
    mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
    mainChildren.push(makeChapterTitle(`APPENDIX ${toRomanUpper(appendixIndex++)}: DATA COLLECTION TOOL (QUESTIONNAIRE)`));
    mainChildren.push(makeSingleP(draft.questionnaire.title, { bold: true, after: 60 }));
    if (draft.metadata.calculatedSampleN.trim()) {
      mainChildren.push(
        makeSingleP(
          `Locked Target Sample Size: n = ${draft.metadata.calculatedSampleN}${draft.metadata.targetPopulationN.trim() ? ` (from N = ${draft.metadata.targetPopulationN})` : ''} — ${draft.metadata.sampleSizeFormula}.`,
          { italics: true, color: tocBlueHex, after: 80 }
        )
      );
    }
    if (draft.questionnaire.instructions) {
      mainChildren.push(makeSingleP(draft.questionnaire.instructions, { italics: true, after: 140 }));
    }
    for (const sec of draft.questionnaire.sections) {
      mainChildren.push(makeSubHeading(`Section ${sec.code}: ${sec.title}`));
      sec.questions.forEach((q, qi) => {
        mainChildren.push(makeSingleP(`${qi + 1}. ${q.text}`, { bold: true, before: 80, after: 40 }));
        q.options.forEach((opt) => {
          mainChildren.push(makeSingleP(`    [  ] ${opt}`, { after: 30 }));
        });
      });
    }
  }

  // Map(s) of the Study Area — bounded max width (~141–152mm / <=6.0 in) safely inside A4 margins
  for (const mapImg of draft.appendices.studyAreaMaps) {
    mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
    mainChildren.push(makeChapterTitle(`APPENDIX ${toRomanUpper(appendixIndex++)}: MAP OF THE STUDY AREA`));
    const dims = await getImageDimensions(mapImg.dataUrl);
    const scale = Math.min(MAX_IMAGE_WIDTH_PX / dims.width, MAX_IMAGE_HEIGHT_PX / dims.height);
    mainChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 180, after: 120 },
        children: [
          new ImageRun({
            data: dataUrlToUint8(mapImg.dataUrl),
            transformation: {
              width: Math.round(dims.width * scale),
              height: Math.round(dims.height * scale),
            },
            type: imgTypeFromMime(mapImg.mimeType),
          }),
        ],
      })
    );
    mainChildren.push(
      makeSingleP(`Map of ${syncField(meta.studySite, 'studySite')} (${mapImg.fileName})`, {
        italics: true,
        align: AlignmentType.CENTER,
      })
    );
  }

  // Approval / Authorization Letter(s) — bounded cleanly within A4 printable area
  for (const letter of draft.appendices.approvalLetters) {
    mainChildren.push(new Paragraph({ children: [new PageBreak()] }));
    mainChildren.push(makeChapterTitle(`APPENDIX ${toRomanUpper(appendixIndex++)}: APPROVAL / AUTHORIZATION LETTER`));
    const dims = await getImageDimensions(letter.dataUrl);
    const scale = Math.min(MAX_IMAGE_WIDTH_PX / dims.width, MAX_IMAGE_HEIGHT_PX / dims.height);
    mainChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 100 },
        children: [
          new ImageRun({
            data: dataUrlToUint8(letter.dataUrl),
            transformation: {
              width: Math.round(dims.width * scale),
              height: Math.round(dims.height * scale),
            },
            type: imgTypeFromMime(letter.mimeType),
          }),
        ],
      })
    );
  }

  const doc = new Document({
    creator: 'KMTC DocFix',
    title: meta.exactTitle || draft.fileName,
    description: `KMTC/QP-04/PRD/GUD (May 2024) formatted ${meta.studyType}`,
    sections: [
      {
        properties: { page: pagePropsBase },
        children: coverChildren,
      },
      {
        properties: {
          page: {
            ...pagePropsBase,
            pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN },
          },
        },
        footers: { default: makeCenteredFooter() },
        children: prelimChildren,
      },
      {
        properties: {
          page: {
            ...pagePropsBase,
            pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL },
          },
        },
        footers: { default: makeCenteredFooter() },
        children: mainChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = sanitizeExportFileName(
    draft.fileName,
    draft.metadata.exactTitle,
    meta.studyType,
    'docx'
  );

  return { blob, fileName };
}
