import { AppSettings, DraftDocument } from '../types/kmtc';
import {
  KMTC_INSTITUTION,
  buildDynamicTOC,
  cleanReferencesList,
  formatDepartmentLabel,
  getActiveChapters,
  getChapterHeading,
  getDeclarationStatement,
  getDefaultAcknowledgement,
  getSubmissionStatement,
  parseApaReferenceSegments,
  sanitizeAndOrderSections,
  sanitizeExportFileName,
  syncField,
  toRoman,
} from './kmtcRules';

function escapeHtml(raw: string | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeDataImage(url: string | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  // Allow only raster data URLs to avoid script/SVG injection in exported Word HTML
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(url.trim())) {
    return url.trim();
  }
  return null;
}

function formatParagraphs(text: string, align: string, doubleSpaced = true): string {
  const ls = doubleSpaced ? '200%' : '115%';
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 10pt 0;text-align:${align};line-height:${ls};">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`
    )
    .join('\n');
}

/**
 * Generates a real, editable Word-compatible (.doc) file reflecting the live
 * KMTC document state (WPS Office, Microsoft Word, LibreOffice compatible).
 */
export function generateKmtcDocHtml(draft: DraftDocument, settings: AppSettings): {
  blob: Blob;
  fileName: string;
} {
  const m = draft.metadata;
  const isProposal = m.studyType === 'Proposal';
  const align = settings.bodyAlignment === 'left' ? 'left' : 'justify';
  const fontPt = settings.fontSize === 11 ? 11 : 12;
  const tocBlue = settings.tocNumberColorHex || '#2B6CB0';
  const displayYear = m.submissionDate.trim() || m.year || String(new Date().getFullYear());
  const toc = buildDynamicTOC(draft);
  const { cleaned: refs } = cleanReferencesList(draft.references);
  const activeChapters = getActiveChapters(m.studyType);

  let rPage = 1;
  const pageBreak = '<br clear="all" style="page-break-before:always;mso-break-type:section-break" />';
  const footerLine = (label: string) =>
    `<div style="margin-top:24pt;text-align:center;font-size:11pt;">${escapeHtml(label)}</div>`;

  const parts: string[] = [];

  // COVER PAGE (unnumbered, single-spaced, NO KMTC logo)
  parts.push(`
    <div style="text-align:center;line-height:115%;padding-top:40pt;">
      <p style="font-size:${fontPt + 2}pt;font-weight:bold;text-transform:uppercase;margin-bottom:48pt;">
        ${escapeHtml(syncField(m.exactTitle, 'exactTitle'))}
      </p>
      <p style="font-weight:bold;text-transform:uppercase;margin:6pt 0;">${escapeHtml(syncField(m.studentName, 'studentName'))}</p>
      <p style="font-weight:bold;margin:6pt 0;">${escapeHtml(syncField(m.admissionNumber, 'admissionNumber'))}</p>
      <p style="font-weight:bold;margin:18pt 0 6pt 0;">${escapeHtml(
        m.campus.trim() ? `${KMTC_INSTITUTION} — ${m.campus.trim()}` : KMTC_INSTITUTION
      )}</p>
      <p style="margin:6pt 0 42pt 0;">${escapeHtml(formatDepartmentLabel(m.department, ''))}</p>
      <p style="max-width:420pt;margin:0 auto 42pt auto;line-height:135%;">${escapeHtml(getSubmissionStatement(m))}</p>
      <p style="font-weight:bold;margin-top:36pt;">${escapeHtml(displayYear)}</p>
    </div>
  `);

  // DECLARATION (Roman i) — NO copyright notice anywhere
  parts.push(pageBreak);
  parts.push(`
    <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:18pt;">DECLARATION</h2>
    <p style="text-align:${align};line-height:200%;margin-bottom:20pt;">${escapeHtml(getDeclarationStatement(m))}</p>
    <p style="margin:12pt 0;">Signature: ___________________________ &nbsp;&nbsp; Date: _______________</p>
    <p style="font-weight:bold;margin:4pt 0;">Name: ${escapeHtml(syncField(m.studentName, 'studentName'))}</p>
    <p style="margin:4pt 0 22pt 0;">Admission Number: ${escapeHtml(syncField(m.admissionNumber, 'admissionNumber'))}</p>
    <p style="font-weight:bold;margin-bottom:6pt;">Supervisors:</p>
    <p style="margin:0 0 12pt 0;">This ${escapeHtml(m.studyType.toLowerCase())} has been submitted for review with our approval as supervisors.</p>
    <p style="margin:12pt 0 4pt 0;">1. Signature: ________________________ &nbsp;&nbsp; Date: _______________</p>
    <p style="margin:2pt 0 2pt 18pt;font-weight:bold;">${escapeHtml(syncField(m.supervisor1Name, 'supervisor1Name'))}</p>
    <p style="margin:2pt 0 14pt 18pt;">${escapeHtml(syncField(m.supervisor1Dept || m.department, 'supervisor1Dept'))}</p>
    <p style="margin:12pt 0 4pt 0;">2. Signature: ________________________ &nbsp;&nbsp; Date: _______________</p>
    <p style="margin:2pt 0 2pt 18pt;font-weight:bold;">${escapeHtml(syncField(m.supervisor2Name, 'supervisor2Name', 'External Supervisor'))}</p>
    <p style="margin:2pt 0 24pt 18pt;">${escapeHtml(syncField(m.supervisor2Dept, 'supervisor2Dept', 'External Affiliation'))}</p>
    ${footerLine(toRoman(rPage++))}
  `);

  // DEDICATION
  if (!isProposal || draft.dedication.trim()) {
    parts.push(pageBreak);
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">DEDICATION</h2>
      ${formatParagraphs(draft.dedication.trim() || 'Dedicated to my family and peers for their encouragement throughout this academic journey.', align, true)}
      ${footerLine(toRoman(rPage++))}
    `);
  }

  // ACKNOWLEDGEMENT — ONE short paragraph thanking ONLY the college/campus
  parts.push(pageBreak);
  parts.push(`
    <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">ACKNOWLEDGEMENT</h2>
    ${formatParagraphs(draft.acknowledgement.trim() || getDefaultAcknowledgement(m), align, true)}
    ${footerLine(toRoman(rPage++))}
  `);

  // TABLE OF CONTENTS
  parts.push(pageBreak);
  const tocRows = toc
    .map(
      (entry) => `
      <tr>
        <td style="border-bottom:1pt dotted #999;padding:3pt 6pt 3pt ${entry.level === 2 ? '20pt' : '0'};font-weight:${entry.level === 1 ? 'bold' : 'normal'};color:${tocBlue};">
          ${escapeHtml(entry.label)}
        </td>
        <td style="border-bottom:1pt dotted #999;padding:3pt 0;width:44pt;text-align:right;font-weight:${entry.level === 1 ? 'bold' : 'normal'};color:${tocBlue};">
          ${settings.showTocPageNumbers ? escapeHtml(entry.pageLabel) : ''}
        </td>
      </tr>`
    )
    .join('\n');
  parts.push(`
    <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">TABLE OF CONTENTS</h2>
    <table style="width:100%;border-collapse:collapse;font-size:${fontPt}pt;">${tocRows}</table>
    ${footerLine(toRoman(rPage++))}
  `);

  // LIST OF TABLES
  if (!isProposal || draft.chapter4Tables.length > 0) {
    parts.push(pageBreak);
    const lotHtml = draft.chapter4Tables.length
      ? draft.chapter4Tables
          .map(
            (t) =>
              `<p style="margin:3pt 0;color:${tocBlue};"><strong>Table ${escapeHtml(t.number)}:</strong> ${escapeHtml(t.title)}</p>`
          )
          .join('\n')
      : '<p style="font-style:italic;color:#555;">No tables added yet.</p>';
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">LIST OF TABLES</h2>
      ${lotHtml}
      ${footerLine(toRoman(rPage++))}
    `);
  }

  // LIST OF FIGURES
  const figs = draft.chapter4Tables.filter((t) => t.chartType !== 'none');
  if (!isProposal || figs.length > 0) {
    parts.push(pageBreak);
    const lofHtml = figs.length
      ? figs
          .map(
            (t) =>
              `<p style="margin:3pt 0;color:${tocBlue};"><strong>Figure ${escapeHtml(t.figureNumber)}:</strong> ${escapeHtml(t.figureCaption)}</p>`
          )
          .join('\n')
      : '<p style="font-style:italic;color:#555;">No figures added yet.</p>';
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">LIST OF FIGURES</h2>
      ${lofHtml}
      ${footerLine(toRoman(rPage++))}
    `);
  }

  // ABBREVIATIONS
  if (draft.abbreviations.length > 0) {
    const abRows = [...draft.abbreviations]
      .filter((a) => a.term.trim())
      .sort((a, b) => a.term.localeCompare(b.term))
      .map((a) => `<p style="margin:3pt 0;"><strong>${escapeHtml(a.term)}</strong> — ${escapeHtml(a.meaning)}</p>`)
      .join('\n');
    if (abRows) {
      parts.push(pageBreak);
      parts.push(`
        <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">ABBREVIATIONS, ACRONYMS AND SYMBOLS</h2>
        ${abRows}
        ${footerLine(toRoman(rPage++))}
      `);
    }
  }

  // DEFINITION OF TERMS
  if (draft.definitions.some((d) => d.term.trim())) {
    const defRows = draft.definitions
      .filter((d) => d.term.trim())
      .map((d) => `<p style="margin:4pt 0;line-height:150%;"><strong>${escapeHtml(d.term)}:</strong> ${escapeHtml(d.definition)}</p>`)
      .join('\n');
    parts.push(pageBreak);
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">DEFINITION OF TERMS</h2>
      ${defRows}
      ${footerLine(toRoman(rPage++))}
    `);
  }

  // ABSTRACT (single-spaced unparagraphed block, <= 350 words)
  parts.push(pageBreak);
  const absText = draft.abstract.replace(/\s*\n+\s*/g, ' ').trim();
  parts.push(`
    <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">ABSTRACT</h2>
    <p style="text-align:${align};line-height:115%;margin:0 0 12pt 0;">
      ${escapeHtml(absText || 'Abstract not yet entered. Provide a single-spaced unparagraphed block (maximum 350 words).')}
    </p>
    <p style="line-height:115%;"><strong>Key words:</strong> ${escapeHtml(draft.keywords.trim() || 'Not yet entered (3–8 keywords).')}</p>
    ${footerLine(toRoman(rPage++))}
  `);

  // CHAPTERS (Arabic 1, 2, 3...)
  const cleanSections = sanitizeAndOrderSections(draft.sections, m.studyType);
  for (const ch of activeChapters) {
    parts.push(pageBreak);
    const chSections = cleanSections.filter((s) => s.chapter === ch && s.content.trim());
    const secHtml = chSections
      .map(
        (sec) => `
        <h3 style="font-size:${fontPt}pt;font-weight:bold;margin:14pt 0 6pt 0;">${escapeHtml(`${sec.number} ${sec.heading}`)}</h3>
        ${formatParagraphs(sec.content, align, true)}
      `
      )
      .join('\n');

    let ch4TablesHtml = '';
    if (ch === 4 && draft.chapter4Tables.length > 0) {
      ch4TablesHtml += draft.chapter4Tables
        .map((tbl) => {
          const total = tbl.rows.reduce((s, r) => s + (Number(r.frequency) || 0), 0) || 1;
          const rowsHtml = tbl.rows
            .map(
              (r) => `
              <tr>
                <td style="border:1pt solid #000;padding:4pt 6pt;">${escapeHtml(r.category)}</td>
                <td style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">${Number(r.frequency) || 0}</td>
                <td style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">${(((Number(r.frequency) || 0) / total) * 100).toFixed(1)}%</td>
              </tr>`
            )
            .join('');
          return `
            <p style="font-weight:bold;margin:14pt 0 4pt 0;"><span style="color:${tocBlue};">Table ${escapeHtml(tbl.number)}:</span> ${escapeHtml(tbl.title)}</p>
            <table style="width:100%;border-collapse:collapse;font-size:${fontPt - 1}pt;">
              <thead>
                <tr style="background:#f3f3f3;">
                  <th style="border:1pt solid #000;padding:4pt 6pt;text-align:left;">${escapeHtml(tbl.variableLabel)}</th>
                  <th style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">Frequency (n)</th>
                  <th style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">%</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}
                <tr style="font-weight:bold;">
                  <td style="border:1pt solid #000;padding:4pt 6pt;">Total</td>
                  <td style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">${total}</td>
                  <td style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">100.0%</td>
                </tr>
              </tbody>
            </table>
            ${tbl.narrative ? `<p style="text-align:${align};line-height:200%;margin:8pt 0;">${escapeHtml(tbl.narrative)}</p>` : ''}
          `;
        })
        .join('\n');
    }

    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">${escapeHtml(getChapterHeading(ch, m.studyType))}</h2>
      ${secHtml || (ch === 4 && ch4TablesHtml ? '' : `<p style="font-style:italic;color:#555;">Chapter ${ch} content has not been entered yet.</p>`)}
      ${ch4TablesHtml}
      ${footerLine(String(ch))}
    `);
  }

  // REFERENCES (single-spaced hanging indent APA A-Z)
  parts.push(pageBreak);
  const refsHtml =
    refs.length > 0
      ? refs
          .map((r) => {
            const inner = parseApaReferenceSegments(r)
              .map((seg) => (seg.italics ? `<i>${escapeHtml(seg.text)}</i>` : escapeHtml(seg.text)))
              .join('');
            return `<p style="margin:0 0 8pt 28pt;text-indent:-28pt;line-height:115%;text-align:left;">${inner}</p>`;
          })
          .join('\n')
      : '<p style="font-style:italic;color:#555;">No APA references added yet (up to 10 verifiable APA 7th references).</p>';
  parts.push(`
    <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:16pt;">REFERENCES</h2>
    ${refsHtml}
    ${footerLine('Refs')}
  `);

  // APPENDICES: Work Plan / Budget / Consent / Maps
  parts.push(pageBreak);
  const wpRows = draft.appendices.workPlanRows
    .map((r) => {
      const cells = draft.appendices.workPlanColumns
        .map((_, ci) => `<td style="border:1pt solid #000;padding:3pt;text-align:center;">${r.months[ci] ? '■' : ''}</td>`)
        .join('');
      return `<tr><td style="border:1pt solid #000;padding:3pt 6pt;">${escapeHtml(r.activity)}</td>${cells}</tr>`;
    })
    .join('');
  const wpHeaders = draft.appendices.workPlanColumns
    .map((c) => `<th style="border:1pt solid #000;padding:3pt;text-align:center;">${escapeHtml(c.replace('Month ', 'M'))}</th>`)
    .join('');
  parts.push(`
    <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:12pt;">${escapeHtml(draft.appendices.workPlanTitle)}</h2>
    <table style="width:100%;border-collapse:collapse;font-size:10pt;">
      <thead><tr style="background:#f3f3f3;"><th style="border:1pt solid #000;padding:3pt 6pt;text-align:left;">Activity</th>${wpHeaders}</tr></thead>
      <tbody>${wpRows}</tbody>
    </table>
    ${draft.appendices.workPlanNotes?.trim() ? `<p style="margin-top:10pt;line-height:150%;"><strong>Notes:</strong> ${escapeHtml(draft.appendices.workPlanNotes)}</p>` : ''}
    ${footerLine('App. I')}
  `);

  if (draft.appendices.budgetRows.length > 0) {
    const budgetTotal = draft.appendices.budgetRows.reduce(
      (s, r) => s + (Number(r.unitCost) || 0) * (Number(r.quantity) || 0),
      0
    );
    const bRows = draft.appendices.budgetRows
      .map(
        (r) => `<tr>
          <td style="border:1pt solid #000;padding:4pt 6pt;">${escapeHtml(r.item)}</td>
          <td style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">${(Number(r.unitCost) || 0).toLocaleString()}</td>
          <td style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">${Number(r.quantity) || 0}</td>
          <td style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">${((Number(r.unitCost) || 0) * (Number(r.quantity) || 0)).toLocaleString()}</td>
        </tr>`
      )
      .join('');
    parts.push(pageBreak);
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:12pt;">${escapeHtml(draft.appendices.budgetTitle)}</h2>
      <table style="width:100%;border-collapse:collapse;font-size:11pt;">
        <thead><tr style="background:#f3f3f3;">
          <th style="border:1pt solid #000;padding:4pt 6pt;text-align:left;">Item</th>
          <th style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">Unit KES</th>
          <th style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">Qty</th>
          <th style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">Total KES</th>
        </tr></thead>
        <tbody>${bRows}
          <tr style="font-weight:bold;">
            <td colspan="3" style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">Grand Total (KES)</td>
            <td style="border:1pt solid #000;padding:4pt 6pt;text-align:right;">${budgetTotal.toLocaleString()}</td>
          </tr>
        </tbody>
      </table>
      ${footerLine('App. II')}
    `);
  }

  // APPENDIX III: PARTICIPANT INFORMATION SHEET
  if (draft.appendices.participantInfoSheet.trim()) {
    parts.push(pageBreak);
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:12pt;">APPENDIX III: PARTICIPANT INFORMATION SHEET</h2>
      ${formatParagraphs(draft.appendices.participantInfoSheet.trim(), align, false)}
      ${footerLine('App. III')}
    `);
  }

  // APPENDIX IV: INFORMED CONSENT FORM
  if (draft.appendices.consentForm.trim()) {
    parts.push(pageBreak);
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:12pt;">APPENDIX IV: INFORMED CONSENT FORM</h2>
      ${formatParagraphs(draft.appendices.consentForm.trim(), align, false)}
      ${footerLine('App. IV')}
    `);
  }

  // APPENDIX V: DATA COLLECTION TOOL (QUESTIONNAIRE)
  if (draft.questionnaire && draft.questionnaire.sections.length > 0) {
    const qBody = draft.questionnaire.sections
      .map(
        (sec) => `
        <h3 style="font-size:${fontPt}pt;font-weight:bold;margin:12pt 0 4pt 0;">Section ${escapeHtml(sec.code)}: ${escapeHtml(sec.title)}</h3>
        ${sec.questions
          .map(
            (q, qi) => `
            <p style="font-weight:bold;margin:6pt 0 2pt 0;">${qi + 1}. ${escapeHtml(q.text)}</p>
            ${q.options.map((opt) => `<p style="margin:1pt 0 1pt 16pt;">[ &nbsp; ] ${escapeHtml(opt)}</p>`).join('')}
          `
          )
          .join('')}
      `
      )
      .join('\n');
    parts.push(pageBreak);
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:10pt;">APPENDIX V: DATA COLLECTION TOOL (QUESTIONNAIRE)</h2>
      <p style="font-weight:bold;margin:0 0 4pt 0;">${escapeHtml(draft.questionnaire.title)}</p>
      ${
        m.calculatedSampleN.trim()
          ? `<p style="font-style:italic;color:${tocBlue};margin:0 0 6pt 0;">Locked Target Sample Size: n = ${escapeHtml(m.calculatedSampleN)}${m.targetPopulationN.trim() ? ` (from N = ${escapeHtml(m.targetPopulationN)})` : ''} — ${escapeHtml(m.sampleSizeFormula)}.</p>`
          : ''
      }
      ${draft.questionnaire.instructions ? `<p style="font-style:italic;margin:0 0 10pt 0;">${escapeHtml(draft.questionnaire.instructions)}</p>` : ''}
      ${qBody}
      ${footerLine('App. V')}
    `);
  }

  // APPENDIX VI: MAP OF THE STUDY AREA
  draft.appendices.studyAreaMaps.forEach((img, idx) => {
    const safeSrc = safeDataImage(img.dataUrl);
    if (!safeSrc) return;
    parts.push(pageBreak);
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:12pt;">${
        draft.appendices.studyAreaMaps.length > 1
          ? `APPENDIX VI (${idx + 1}): MAP OF THE STUDY AREA`
          : 'APPENDIX VI: MAP OF THE STUDY AREA'
      }</h2>
      <div style="text-align:center;">
        <img src="${safeSrc}" alt="${escapeHtml(img.fileName)}" style="max-width:14.5cm;max-height:17cm;width:auto;height:auto;" />
      </div>
      <p style="text-align:center;font-style:italic;margin-top:8pt;">Map of ${escapeHtml(syncField(m.studySite, 'studySite', 'Study Site'))}</p>
      ${footerLine('App. VI')}
    `);
  });

  // APPENDIX VII: APPROVAL / AUTHORIZATION LETTER(S)
  draft.appendices.approvalLetters.forEach((img, idx) => {
    const safeSrc = safeDataImage(img.dataUrl);
    if (!safeSrc) return;
    parts.push(pageBreak);
    parts.push(`
      <h2 style="text-align:center;font-size:${fontPt + 1}pt;text-transform:uppercase;margin-bottom:12pt;">${
        draft.appendices.approvalLetters.length > 1
          ? `APPENDIX VII (${idx + 1}): APPROVAL / AUTHORIZATION LETTER`
          : 'APPENDIX VII: APPROVAL / AUTHORIZATION LETTER'
      }</h2>
      <div style="text-align:center;">
        <img src="${safeSrc}" alt="${escapeHtml(img.fileName)}" style="max-width:14.5cm;max-height:19cm;width:auto;height:auto;" />
      </div>
      <p style="text-align:center;font-style:italic;margin-top:8pt;">${escapeHtml(img.fileName)}</p>
      ${footerLine('App. VII')}
    `);
  });

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(m.exactTitle || draft.fileName)}</title>
<style>
  @page {
    size: A4 portrait;
    margin: 1in 1in 1in 1.5in;
  }
  body {
    font-family: "Times New Roman", Times, serif;
    font-size: ${fontPt}pt;
    color: #000000;
    margin: 0;
  }
</style>
</head>
<body>
${parts.join('\n')}
</body>
</html>`;

  const fileName = sanitizeExportFileName(
    draft.fileName,
    m.exactTitle,
    m.studyType,
    'doc'
  );

  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  return { blob, fileName };
}
