import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import { TableGridData } from '../types/kmtc';
import {
  cleanAwardLevel,
  cleanHeadingText,
  stripDepartmentPrefix,
  stripForeignHeadingsFromProse,
  stripProgrammePrefix,
  stripRawArtifacts,
} from './kmtcRules';

// Point PDF.js to the Vite-bundled worker URL so it works offline & on Cloudflare Pages
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedUploadResult {
  fileName: string;
  fileType: 'docx' | 'doc' | 'pdf' | 'image' | 'text';
  rawText: string;
  tables: TableGridData[];
  budgetTable?: TableGridData;
  ganttTable?: TableGridData;
  fileBase64?: string;
  mimeType: string;
  pageCount?: number;
  extractionMethod: 'docx-xml' | 'mammoth' | 'pdf.js' | 'tesseract-ocr' | 'legacy-doc' | 'plain-text';
  warning?: string;
  parseTimeMs: number;
}

export interface LocalExtractedDraftData {
  metadata: {
    studentName: string;
    admissionNumber: string;
    campus: string;
    department: string;
    programmeFullName: string;
    awardLevel: string;
    exactTitle: string;
    studySite: string;
    targetPopulationN: string;
    calculatedSampleN: string;
    submissionDate: string;
    supervisor1Name: string;
    supervisor1Dept: string;
    supervisor2Name: string;
    supervisor2Dept: string;
    studyType?: 'Proposal' | 'Dissertation' | 'Case Study';
  };
  abstract: string;
  keywords: string;
  dedication: string;
  acknowledgement: string;
  specificObjectives: string[];
  abbreviations: Array<{ term: string; meaning: string }>;
  sections: Array<{ id: string; chapter: number; heading: string; content: string }>;
  references: string[];
  findingsSummary: string;
  detectedIssues: string[];
}

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

/**
 * Direct fast in-browser DOCX XML parser using JSZip + DOMParser.
 * Single pass over word/document.xml — avoids double-decompressing with
 * mammoth and extracts exact text, headings, and tables cleanly on mobile.
 */
async function parseDocxXmlDirect(arrayBuffer: ArrayBuffer): Promise<{
  text: string;
  tables: TableGridData[];
}> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Missing word/document.xml inside .docx archive');
  }

  const xmlText = await docXmlFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const parseError = xmlDoc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Malformed XML in word/document.xml');
  }

  const getParagraphText = (pEl: Element): string => {
    const parts: string[] = [];
    const walk = (node: Node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as Element;
      const local = el.localName;
      if (local === 't' && (el.namespaceURI === W_NS || !el.namespaceURI)) {
        parts.push(el.textContent ?? '');
        return;
      }
      if (local === 'tab') {
        parts.push('\t');
        return;
      }
      if (local === 'br' || local === 'cr') {
        parts.push('\n');
        return;
      }
      for (const child of Array.from(el.childNodes)) {
        walk(child);
      }
    };
    walk(pEl);
    return parts.join('').replace(/[ \t]{2,}/g, ' ').trim();
  };

  const body =
    xmlDoc.getElementsByTagNameNS(W_NS, 'body')[0] ??
    xmlDoc.getElementsByTagName('w:body')[0] ??
    xmlDoc.documentElement;

  const paragraphs: string[] = [];
  const tables: TableGridData[] = [];

  for (const child of Array.from(body.childNodes)) {
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    const local = el.localName;

    if (local === 'p') {
      const txt = getParagraphText(el);
      if (txt) paragraphs.push(txt);
    } else if (local === 'tbl') {
      const trs = Array.from(el.childNodes).filter(
        (n) => n.nodeType === Node.ELEMENT_NODE && (n as Element).localName === 'tr'
      ) as Element[];
      if (trs.length < 2) continue;

      const grid: string[][] = [];
      for (const tr of trs) {
        const tcs = Array.from(tr.childNodes).filter(
          (n) => n.nodeType === Node.ELEMENT_NODE && (n as Element).localName === 'tc'
        ) as Element[];
        const rowCells = tcs.map((tc) => {
          const cellPs = Array.from(tc.childNodes).filter(
            (n) => n.nodeType === Node.ELEMENT_NODE && (n as Element).localName === 'p'
          ) as Element[];
          return cellPs.map(getParagraphText).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
        });
        grid.push(rowCells);
      }

      const maxCols = Math.max(...grid.map((r) => r.length), 0);
      if (maxCols < 2) continue;

      const headers = grid[0].concat(Array(maxCols - grid[0].length).fill(''));
      const rows = grid.slice(1).map((r) => r.concat(Array(maxCols - r.length).fill('')));
      tables.push({ headers, rows });
    }
  }

  return {
    text: paragraphs.join('\n').trim(),
    tables,
  };
}

function parseTablesFromHtml(html: string): TableGridData[] {
  const tables: TableGridData[] = [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tableEls = Array.from(doc.querySelectorAll('table'));

  for (const table of tableEls) {
    const trs = Array.from(table.querySelectorAll('tr'));
    if (trs.length < 2) continue;

    const grid: string[][] = trs.map((tr) =>
      Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
      )
    );

    const maxCols = Math.max(...grid.map((r) => r.length));
    if (maxCols < 2) continue;

    const headers = grid[0].concat(Array(maxCols - grid[0].length).fill(''));
    const rows = grid.slice(1).map((r) => r.concat(Array(maxCols - r.length).fill('')));
    tables.push({ headers, rows });
  }
  return tables;
}

/**
 * STRICT table classifier: NEVER lets a Chapter 4 survey table (Frequency / % / Total)
 * overwrite Appendix II (Estimated Budget) or Appendix I (Work Plan / Gantt Chart).
 */
function detectSpecialTables(tables: TableGridData[]): {
  budgetTable?: TableGridData;
  ganttTable?: TableGridData;
} {
  let budgetTable: TableGridData | undefined;
  let ganttTable: TableGridData | undefined;

  for (const t of tables) {
    const headerText = t.headers.join(' ').toLowerCase();
    const bodyText = t.rows.slice(0, 8).flat().join(' ').toLowerCase();
    const joined = `${headerText} ${bodyText}`;

    // Strongly reject survey / demographic frequency tables from becoming Budget or Gantt
    const isSurveyTable =
      /\bfrequency\b|\bpercentage\b|\brespondents?\b|\bvalid\s*%\b|\bcumulative\b|\bage\s*(?:group|bracket)\b|\bsex\b|\bgender\b|\bmarital\s+status\b|\beducation\s+level\b|\blikert\b/.test(
        headerText
      ) ||
      (headerText.includes('%') && /\bn\b|freq|count/.test(headerText));

    if (isSurveyTable) continue;

    // Gantt / Work Plan check
    const hasGanttHeader =
      /\bactivity\b|\btask\b|\bwork\s*plan\b|\bgantt\b|\btimeline\b|\bmilestone\b/.test(headerText) &&
      (/\bmonth\b|\bweek\b|\bm\s*1\b|\bw\s*1\b|\bjan\b|\bfeb\b|\bmar\b|\bapr\b|\bmay\b|\bjun\b/.test(headerText) ||
        t.rows.some((r) => r.some((c) => /[■✓✔☑✗×]/.test(c))));
    const hasGanttTicks = t.rows.filter((r) => r.some((c) => /[■✓✔☑]/.test(c))).length >= 2;

    if (!ganttTable && (hasGanttHeader || hasGanttTicks)) {
      ganttTable = t;
      continue;
    }

    // Strict Budget check: MUST contain real monetary/budget terms — never plain "total"!
    const hasBudgetHeader =
      /\bksh\b|\bkes\b|\bunit\s*(?:cost|price)\b|\bsubtotal\b|\bsub-total\b|\bbudget\b|\bamount\b|\bcost\s*\(/.test(
        headerText
      );
    const hasBudgetBodyItems =
      /\bstationery\b|\bprinting\b|\bbinding\b|\bphotocop|\bairtime\b|\btransport\b|\bethics\b|\bgrand\s+total\b|\bcontingency\b|\bdata\s+collection\b/.test(
        bodyText
      ) && /\bksh\b|\bkes\b|\bcost\b|\bamount\b|\bprice\b/.test(joined);

    if (!budgetTable && (hasBudgetHeader || hasBudgetBodyItems)) {
      budgetTable = t;
    }
  }
  return { budgetTable, ganttTable };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file bytes from device.'));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read text file from device.'));
    reader.readAsText(file);
  });
}

async function extractPdfTextWithPdfJs(
  file: File,
  onProgress?: (label: string, pct?: number) => void
): Promise<{ text: string; pageCount: number }> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  const pages: string[] = [];

  for (let i = 1; i <= pageCount; i++) {
    onProgress?.(`Reading PDF page ${i} of ${pageCount}…`, Math.round((i / pageCount) * 100));
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean);
    pages.push(strings.join(' '));
  }

  return {
    text: pages.join('\n\n').replace(/[ \t]{2,}/g, ' ').trim(),
    pageCount,
  };
}

async function extractImageTextWithOcr(
  file: File,
  onProgress?: (label: string, pct?: number) => void
): Promise<string> {
  onProgress?.('Starting OCR engine for screenshot / photo…', 5);
  const worker = await createWorker('eng', undefined, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        const pct = Math.min(99, Math.max(10, Math.round(m.progress * 100)));
        onProgress?.(`Reading text from image (OCR ${pct}%)…`, pct);
      } else if (m.status) {
        onProgress?.(`Preparing OCR (${m.status})…`, 15);
      }
    },
  });
  try {
    const result = await worker.recognize(file);
    return (result.data?.text ?? '').trim();
  } finally {
    await worker.terminate();
  }
}

export async function parseUploadedFile(
  file: File,
  onProgress?: (label: string, pct?: number) => void
): Promise<ParsedUploadResult> {
  const startedAt = performance.now();
  const name = file.name;
  const lower = name.toLowerCase();
  const mime = file.type || '';

  // FAST PATH 1: .docx XML direct parsing (single pass, no double mammoth run, no LLM rewrite)
  if (lower.endsWith('.docx') || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    onProgress?.('Parsing .docx XML directly (fast mode)…', 35);
    const arrayBuffer = await file.arrayBuffer();
    try {
      const { text, tables } = await parseDocxXmlDirect(arrayBuffer);
      const { budgetTable, ganttTable } = detectSpecialTables(tables);
      const elapsed = Math.round(performance.now() - startedAt);
      onProgress?.(`Parsed .docx in ${elapsed}ms`, 100);
      return {
        fileName: name,
        fileType: 'docx',
        rawText: text,
        tables,
        budgetTable,
        ganttTable,
        mimeType: mime || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extractionMethod: 'docx-xml',
        parseTimeMs: elapsed,
      };
    } catch (xmlErr) {
      console.warn('[KMTC Parser] Direct DOCX XML fallback to mammoth:', xmlErr);
      onProgress?.('Using fallback .docx reader (mammoth)…', 55);
      const htmlRes = await mammoth.convertToHtml({ arrayBuffer });
      const doc = new DOMParser().parseFromString(htmlRes.value, 'text/html');
      const tables = parseTablesFromHtml(htmlRes.value);
      const { budgetTable, ganttTable } = detectSpecialTables(tables);
      const plain = (doc.body?.innerText || doc.body?.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
      const elapsed = Math.round(performance.now() - startedAt);
      onProgress?.(`Finished reading .docx in ${elapsed}ms`, 100);
      return {
        fileName: name,
        fileType: 'docx',
        rawText: plain,
        tables,
        budgetTable,
        ganttTable,
        mimeType: mime || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extractionMethod: 'mammoth',
        parseTimeMs: elapsed,
      };
    }
  }

  // FAST PATH 2: PDF with embedded text (skip OCR & skip sending base64 unless text is missing!)
  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    let extractedText = '';
    let pageCount = 0;
    let warning: string | undefined;

    try {
      const pdfRes = await extractPdfTextWithPdfJs(file, onProgress);
      extractedText = pdfRes.text;
      pageCount = pdfRes.pageCount;
    } catch {
      warning = 'Direct PDF text extraction could not read every page; optional deep scanner can read scanned pages.';
    }

    const needsDeepScan = extractedText.replace(/\s+/g, '').length < 40;
    const dataUrl = needsDeepScan ? await readAsDataUrl(file) : undefined;
    const elapsed = Math.round(performance.now() - startedAt);
    onProgress?.(`Read PDF (${pageCount} page(s)) in ${elapsed}ms`, 100);

    return {
      fileName: name,
      fileType: 'pdf',
      rawText: extractedText,
      tables: [],
      fileBase64: dataUrl,
      mimeType: 'application/pdf',
      pageCount,
      extractionMethod: 'pdf.js',
      warning: needsDeepScan && !warning
        ? 'This PDF looks scanned (image-only). Tap "Run Optional AI Scan" below to read image text.'
        : warning,
      parseTimeMs: elapsed,
    };
  }

  // IMAGE PATH: OCR runs ONLY for image uploads (screenshots/photos/authorization letters)
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(lower)) {
    const dataUrl = await readAsDataUrl(file);
    let ocrText = '';
    let warning: string | undefined;
    try {
      ocrText = await extractImageTextWithOcr(file, onProgress);
      if (!ocrText || ocrText.length < 15) {
        warning = 'OCR found very little text in this image. Ensure the screenshot is sharp or tap "Run Optional AI Scan".';
      }
    } catch {
      warning = 'Local OCR could not complete on this image. You can still use "Run Optional AI Scan" if connected.';
    }
    const elapsed = Math.round(performance.now() - startedAt);
    return {
      fileName: name,
      fileType: 'image',
      rawText: ocrText,
      tables: [],
      fileBase64: dataUrl,
      mimeType: mime || (lower.endsWith('.png') ? 'image/png' : 'image/jpeg'),
      extractionMethod: 'tesseract-ocr',
      warning,
      parseTimeMs: elapsed,
    };
  }

  // LEGACY BINARY .doc
  if (lower.endsWith('.doc') || mime === 'application/msword') {
    onProgress?.('Extracting readable text from legacy .doc file…', 45);
    const buf = await file.arrayBuffer();
    const decoder = new TextDecoder('latin1');
    const raw = decoder.decode(buf);
    const printable = raw
      .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
      .replace(/\s{3,}/g, '\n')
      .trim();
    const elapsed = Math.round(performance.now() - startedAt);
    onProgress?.(`Finished reading .doc in ${elapsed}ms`, 100);
    return {
      fileName: name,
      fileType: 'doc',
      rawText: printable.slice(0, 65000),
      tables: [],
      mimeType: mime || 'application/msword',
      extractionMethod: 'legacy-doc',
      warning: 'Legacy binary .doc detected. For exact tables (Gantt/Budget), save as .docx in WPS Office.',
      parseTimeMs: elapsed,
    };
  }

  // PLAIN TEXT / MARKDOWN
  onProgress?.('Reading text file…', 50);
  const text = await readAsText(file);
  const elapsed = Math.round(performance.now() - startedAt);
  onProgress?.(`Finished reading text in ${elapsed}ms`, 100);
  return {
    fileName: name,
    fileType: 'text',
    rawText: text.trim(),
    tables: [],
    mimeType: mime || 'text/plain',
    extractionMethod: 'plain-text',
    parseTimeMs: elapsed,
  };
}

/**
 * Deterministic fast local extractor preserving exact student name, admission no.,
 * department (deduplicated!), award/programme (including authorization letters),
 * study site, objectives, existing chapter prose, abbreviations & APA refs.
 */
export function extractLocalDraftFromText(rawText: string, fileName: string): LocalExtractedDraftData {
  const text = stripRawArtifacts((rawText || '').replace(/\r\n/g, '\n')).trim();
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const matchOne = (regex: RegExp): string => {
    const m = text.match(regex);
    return m?.[1]?.replace(/\s+/g, ' ').trim() || '';
  };

  // Detect document type strictly from explicit text
  let studyType: 'Proposal' | 'Dissertation' | 'Case Study' | undefined;
  if (/\bcase\s+study\b/i.test(text)) studyType = 'Case Study';
  else if (/\bresearch\s+dissertation\b|\bchapter\s+(?:four|4)\s*[:\-–]\s*results\b/i.test(text)) {
    studyType = 'Dissertation';
  } else if (/\bresearch\s+proposal\b/i.test(text)) {
    studyType = 'Proposal';
  }

  const admissionNumber =
    matchOne(/(?:admission|registration|reg\.?\s*(?:no|number)|college\s*no\.?|index\s*no\.?)\s*[:\-]?\s*([A-Z]{1,6}\/[A-Z0-9\-\/]{4,26})/i) ||
    matchOne(/\b([DH]\/[A-Z]{2,6}\/\d{4,6}\/\d{2,4})\b/i);

  // Preserve full award/programme from cover statements OR authorization letters (NEVER default to Clinical Medicine!)
  const awardLevel = cleanAwardLevel(
    matchOne(
      /(?:award\s+of|pursuing\s+a?n?|studying\s+a?n?|enrolled\s+(?:in|for)\s+a?n?)\s*(Higher Diploma|Diploma|Certificate|Bachelor(?:'s)?)/i
    )
  );
  const rawProgrammeFullName =
    matchOne(
      /(?:award\s+of|pursuing\s+a?n?|enrolled\s+(?:in|for)\s+a?n?|student\s+of|taking)\s*(?:Higher Diploma|Diploma|Certificate|Bachelor(?:'s)?)\s+(?:in|of)\s+([A-Za-z &,\-()]{3,95}?)(?:\.|,|\n|at\s+KMTC|who\s+is)/i
    ) ||
    matchOne(
      /\b(Kenya\s+Registered\s+Community\s+Health\s+Nursing|Kenya\s+Registered\s+[A-Za-z ]+Nursing|Clinical\s+Medicine\s+and\s+Surgery|Medical\s+Laboratory\s+Sciences|Orthopaedic\s+and\s+Trauma\s+Medicine|Nutrition\s+and\s+Dietetics|Community\s+Health\s+and\s+Development|Health\s+Records\s+and\s+Information(?:\s+Technology)?|Medical\s+Imaging\s+Sciences|Public\s+Health|Dental\s+Technology|Occupational\s+Therapy|Physiotherapy|Optometry|Pharmacy)\b/i
    ) ||
    matchOne(/(?:programme|course)\s*[:\-]\s*([A-Za-z &,\-()]{4,95})/i);
  const programmeFullName = stripProgrammePrefix(rawProgrammeFullName);

  // Strip duplicate "Department of" so we never produce "Department of Department of ..."
  const rawDept =
    matchOne(/department\s+of\s+([A-Za-z &,\-()]{3,70}?)(?:\n|\.|,|submitted|campus|in\s+partial)/i) ||
    matchOne(/faculty\s+of\s+([A-Za-z &,\-()]{3,70}?)(?:\n|\.|,)/i);
  let department = stripDepartmentPrefix(rawDept);

  // Only infer department from an EXPLICITLY extracted programme name (never guess otherwise!)
  if (!department && programmeFullName) {
    const pLow = programmeFullName.toLowerCase();
    if (/nursing|midwifery|krchn/i.test(pLow)) department = 'Nursing';
    else if (/clinical medicine/i.test(pLow)) department = 'Clinical Medicine';
    else if (/medical laboratory/i.test(pLow)) department = 'Medical Laboratory Sciences';
    else if (/pharmacy/i.test(pLow)) department = 'Pharmacy';
    else if (/orthopaedic/i.test(pLow)) department = 'Orthopaedic and Trauma Medicine';
    else if (/nutrition|dietetics/i.test(pLow)) department = 'Nutrition and Dietetics';
    else if (/public health/i.test(pLow)) department = 'Public Health';
    else if (/health records/i.test(pLow)) department = 'Health Records and Information';
    else if (/imaging/i.test(pLow)) department = 'Medical Imaging Sciences';
    else if (/dental/i.test(pLow)) department = 'Dental Technology';
    else if (/physiotherapy/i.test(pLow)) department = 'Physiotherapy';
    else if (/occupational therapy/i.test(pLow)) department = 'Occupational Therapy';
    else if (/optometry/i.test(pLow)) department = 'Optometry';
  }

  const studentName =
    matchOne(/(?:name(?:\s+of\s+(?:the\s+)?(?:student|candidate|researcher))?|prepared\s+by|submitted\s+by|by)\s*[:\-]\s*([A-Za-z][A-Za-z .'\-]{3,55})/i) ||
    matchOne(/(?:this\s+is\s+to\s+certify\s+that|authorize(?:d)?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\s*(?:,|\(|adm|reg)/i);

  const campus =
    matchOne(/KMTC\s+([A-Za-z'’\- ]{3,30})\s+Campus/i) ||
    matchOne(/([A-Za-z'’\- ]{3,25}\s+Campus)\b/i);

  const studySite =
    matchOne(/(?:conducted\s+at|carried\s+out\s+at|study\s+site\s*[:\-]?|data\s+collection\s+at)\s*([A-Za-z0-9 &,'’\-]{4,75}?)(?:\.|,|\n|in\s+\d{4})/i) ||
    matchOne(/\bat\s+([A-Z][A-Za-z0-9 '\-]{2,50}(?:Teaching\s+and\s+Referral\s+Hospital|County\s+Referral\s+Hospital|Referral\s+Hospital|County\s+Hospital|Sub-County\s+Hospital|District\s+Hospital|Health\s+Centre|Hospital|Clinic))/);

  const targetPopulationN = matchOne(/(?:target\s+population|\bN\s*=\s*)[\s:=]*(\d{2,6})\b/i);
  const calculatedSampleN = matchOne(/(?:sample\s+size|\bn\s*=\s*)[\s:=]*(\d{1,5})\b/i);
  const submissionDate = matchOne(/\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2})\b/i);

  const supervisor1Name = matchOne(/(?:1\.?\s*)?(?:lead\s+|first\s+)?supervisor(?:\s+name)?\s*[:\-]\s*([A-Za-z][A-Za-z .'\-]{3,55})/i);
  const supervisor1Dept = stripDepartmentPrefix(matchOne(/supervisor\s+department\s*[:\-]\s*([A-Za-z &,\-]{3,60})/i));
  const supervisor2Name = matchOne(/(?:2\.?\s*|second\s+|external\s+)supervisor(?:\s+name)?\s*[:\-]\s*([A-Za-z][A-Za-z .'\-]{3,55})/i);
  const supervisor2Dept = stripDepartmentPrefix(matchOne(/(?:second|external)\s+supervisor\s+(?:dept|department|affiliation)\s*[:\-]\s*([A-Za-z &,\-]{3,60})/i));

  // Pick a likely title from first few lines (8–28 words, skipping boilerplate)
  let exactTitle = '';
  for (const line of lines.slice(0, 14)) {
    const wc = line.split(/\s+/).length;
    if (
      wc >= 8 &&
      wc <= 28 &&
      !/kenya medical training|table of contents|declaration|abstract|department of|submitted to|admission|registration|authoriz/i.test(
        line
      )
    ) {
      exactTitle = stripRawArtifacts(line).replace(/\s+/g, ' ').trim();
      break;
    }
  }

  // Extract prelim blocks cleanly
  const abstractMatch = text.match(
    /(?:^|\n)\s*ABSTRACT\s*\n+([\s\S]{60,2800}?)(?:\n\s*(?:Key\s*words?|Keywords?|CHAPTER\s+(?:ONE|1)|1\.0\s+INTRODUCTION|1\.1\s+))/i
  );
  const abstract = abstractMatch ? stripRawArtifacts(abstractMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const kwMatch = text.match(/(?:Key\s*words?|Keywords?)\s*[:\-]\s*([^\n]{5,240})/i);
  const keywords = kwMatch ? kwMatch[1].trim() : '';

  const dedMatch = text.match(
    /(?:^|\n)\s*DEDICATION\s*\n+([\s\S]{10,400}?)(?:\n\s*(?:ACKNOWLEDGEMENT|ACKNOWLEDGMENTS|TABLE\s+OF\s+CONTENTS|ABSTRACT))/i
  );
  const dedication = dedMatch ? stripRawArtifacts(dedMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const ackMatch = text.match(
    /(?:^|\n)\s*ACKNOWLEDGEMENTS?\s*\n+([\s\S]{20,1800}?)(?:\n\s*(?:TABLE\s+OF\s+CONTENTS|LIST\s+OF|ABBREVIATIONS|ABSTRACT))/i
  );
  const acknowledgement = ackMatch ? stripRawArtifacts(ackMatch[1]).replace(/\s+/g, ' ').trim() : '';

  // Extract Specific Objectives
  const objBlock = text.match(
    /Specific\s+Objectives?\s*[:\-]?\s*\n+([\s\S]{30,1400}?)(?:\n\s*(?:1\.\d|Research\s+Questions?|Justification|Scope|CHAPTER\s+(?:TWO|2)))/i
  );
  const specificObjectives = objBlock
    ? objBlock[1]
        .split('\n')
        .map((l) => l.replace(/^[\s•\-*\d.)ivxIVX]+/, '').trim())
        .filter((l) => l.length >= 16)
        .slice(0, 8)
    : [];

  // Extract Abbreviations (e.g. "ERC - Ethics Review Committee")
  const abbrBlock = text.match(
    /(?:^|\n)\s*ABBREVIATIONS[^\n]*\n+([\s\S]{10,2000}?)(?:\n\s*(?:DEFINITION|OPERATIONAL|ABSTRACT|CHAPTER\s+(?:ONE|1)))/i
  );
  const abbreviations: Array<{ term: string; meaning: string }> = [];
  if (abbrBlock) {
    for (const line of abbrBlock[1].split('\n')) {
      const m = line.trim().match(/^([A-Z][A-Z0-9/&]{1,10})\s*[:\-–\t]+\s*(.{3,100})$/);
      if (m) abbreviations.push({ term: m[1].trim(), meaning: m[2].trim() });
    }
  }

  // Extract References block
  const refBlock = text.match(/\n\s*REFERENCES?\s*\n+([\s\S]{40,25000}?)(?:\n\s*APPENDI(?:X|CES)|$)/i);
  const references = refBlock
    ? refBlock[1]
        .split('\n')
        .map((l) => stripRawArtifacts(l).trim())
        .filter((l) => l.length >= 25 && /\b(19|20)\d{2}\b/.test(l))
        .slice(0, 80)
    : [];

  // Extract chapter prose blocks cleanly — strict chapter boundary & ban foreign prelim headings
  const sections: Array<{ id: string; chapter: number; heading: string; content: string }> = [];
  const chapterMarkers: Array<{ ch: number; idx: number; heading: string }> = [];
  const chRegex = /(?:^|\n)\s*(?:CHAPTER\s+(ONE|TWO|THREE|FOUR|FIVE|1|2|3|4|5))\s*[:\-–.]?\s*([^\n]{0,80})/gi;
  let match: RegExpExecArray | null;
  while ((match = chRegex.exec(text)) !== null) {
    const token = match[1].toUpperCase();
    const chMap: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5 };
    const chNum = chMap[token];
    if (!chNum) continue;
    // Skip TOC lines that end with page numbers (e.g. "CHAPTER ONE: INTRODUCTION .... 1")
    const afterLine = match[2] || '';
    if (/\.{3,}\s*\d+$/.test(afterLine.trim()) || /\t\d+$/.test(afterLine.trim())) continue;
    chapterMarkers.push({
      ch: chNum,
      idx: match.index + match[0].length,
      heading: cleanHeadingText(afterLine) || `Chapter ${chNum}`,
    });
  }

  const refStart = text.search(/\n\s*REFERENCES?\s*\n/i);
  const appStart = text.search(/\n\s*APPENDI(?:X|CES)\b/i);
  const docBodyEnd =
    refStart > 0 && appStart > 0
      ? Math.min(refStart, appStart)
      : refStart > 0
      ? refStart
      : appStart > 0
      ? appStart
      : text.length;

  const detectedIssues: string[] = [];

  for (let i = 0; i < chapterMarkers.length; i++) {
    const cur = chapterMarkers[i];
    const nextStart = i + 1 < chapterMarkers.length ? chapterMarkers[i + 1].idx - 12 : docBodyEnd;
    const end = Math.min(nextStart, docBodyEnd);
    const rawSlice = text.slice(cur.idx, end > cur.idx ? end : cur.idx);
    const bodySlice = stripForeignHeadingsFromProse(rawSlice, cur.ch);
    if (bodySlice.length < 30) continue;

    // Split into numbered subsections like "1.1 Background to the study"
    const subRegex = new RegExp(`(?:^|\\n)\\s*(${cur.ch}\\.\\d+(?:\\.\\d+)?)\\s+([^\\n]{3,90})`, 'g');
    const subMatches: Array<{ num: string; heading: string; start: number; bodyStart: number }> = [];
    let sm: RegExpExecArray | null;
    while ((sm = subRegex.exec(bodySlice)) !== null) {
      subMatches.push({
        num: sm[1],
        heading: cleanHeadingText(sm[2]),
        start: sm.index,
        bodyStart: sm.index + sm[0].length,
      });
    }

    if (subMatches.length > 0) {
      for (let j = 0; j < subMatches.length; j++) {
        const s = subMatches[j];
        const sEnd = j + 1 < subMatches.length ? subMatches[j + 1].start : bodySlice.length;
        const content = stripForeignHeadingsFromProse(bodySlice.slice(s.bodyStart, sEnd), cur.ch);
        if (content.length >= 15) {
          sections.push({
            id: s.num,
            chapter: cur.ch,
            heading: s.heading || `Section ${s.num}`,
            content: content.slice(0, 12000),
          });
        }
      }
    } else {
      sections.push({
        id: `${cur.ch}.1`,
        chapter: cur.ch,
        heading: cur.heading,
        content: bodySlice.slice(0, 12000),
      });
    }
  }

  // If no chapter headers matched, keep cleaned prose in Chapter 1 so Preview shows real uploaded content
  if (sections.length === 0 && text.length > 60) {
    sections.push({
      id: '1.1',
      chapter: 1,
      heading: 'Background to the study',
      content: stripForeignHeadingsFromProse(text.slice(0, 12000), 1),
    });
  }

  if (/department\s+of\s+department\s+of/i.test(rawText || '')) {
    detectedIssues.push('Removed duplicate "Department of Department of" label automatically.');
  }
  if (/\bch[1-5]_[a-z0-9_]+\b/i.test(rawText || '')) {
    detectedIssues.push('Stripped stray raw tag(s) (e.g., ch1_intro) automatically.');
  }
  if (!admissionNumber) detectedIssues.push('Admission / Registration Number missing.');
  if (!studySite) detectedIssues.push('Study Site / Facility missing.');
  if (references.length > 0 && references.length < 10) {
    detectedIssues.push(`${references.length}/10 APA reference(s) detected (strictly max 10 allowed).`);
  }

  const wc = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const foundParts: string[] = [];
  if (exactTitle) foundParts.push('title');
  if (studentName) foundParts.push('student name');
  if (department) foundParts.push('department');
  if (programmeFullName) foundParts.push('programme');
  if (admissionNumber) foundParts.push('admission number');
  if (studySite) foundParts.push('study site');
  if (abstract) foundParts.push('abstract');
  if (references.length) foundParts.push(`${references.length} reference(s)`);
  if (sections.length) foundParts.push(`${sections.length} section(s)`);

  return {
    metadata: {
      studentName,
      admissionNumber,
      campus,
      department,
      programmeFullName,
      awardLevel,
      exactTitle,
      studySite,
      targetPopulationN,
      calculatedSampleN,
      submissionDate,
      supervisor1Name,
      supervisor1Dept,
      supervisor2Name,
      supervisor2Dept,
      studyType,
    },
    abstract,
    keywords,
    dedication,
    acknowledgement,
    specificObjectives,
    abbreviations,
    sections,
    references,
    findingsSummary:
      wc > 0
        ? `Fast-parsed ${wc.toLocaleString()} word(s) from ${fileName}${foundParts.length ? ` (detected: ${foundParts.join(', ')})` : ''}.`
        : `Loaded ${fileName}.`,
    detectedIssues,
  };
}
