import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import { TableGridData } from '../types/kmtc';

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
  extractionMethod: 'mammoth' | 'pdf.js' | 'tesseract-ocr' | 'legacy-doc' | 'plain-text';
  warning?: string;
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
    studyType?: 'Proposal' | 'Dissertation' | 'Case Study';
  };
  abstract: string;
  keywords: string;
  specificObjectives: string[];
  sections: Array<{ chapter: number; heading: string; content: string }>;
  references: string[];
  findingsSummary: string;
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

function detectSpecialTables(tables: TableGridData[]): {
  budgetTable?: TableGridData;
  ganttTable?: TableGridData;
} {
  let budgetTable: TableGridData | undefined;
  let ganttTable: TableGridData | undefined;

  for (const t of tables) {
    const joined = `${t.headers.join(' ')} ${t.rows.slice(0, 4).flat().join(' ')}`.toLowerCase();
    if (
      !ganttTable &&
      (joined.includes('gantt') ||
        joined.includes('work plan') ||
        joined.includes('activity') ||
        joined.includes('month 1') ||
        joined.includes('week 1') ||
        t.rows.some((r) => r.some((c) => /[■✓✔☑✗×]/.test(c))))
    ) {
      ganttTable = t;
    } else if (
      !budgetTable &&
      (joined.includes('budget') ||
        joined.includes('cost') ||
        joined.includes('ksh') ||
        joined.includes('kes') ||
        joined.includes('unit price') ||
        joined.includes('total'))
    ) {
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
  const name = file.name;
  const lower = name.toLowerCase();
  const mime = file.type || '';

  if (lower.endsWith('.docx') || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    onProgress?.('Parsing .docx text and tables (mammoth)…', 30);
    const arrayBuffer = await file.arrayBuffer();
    const [textRes, htmlRes] = await Promise.all([
      mammoth.extractRawText({ arrayBuffer }),
      mammoth.convertToHtml({ arrayBuffer }),
    ]);
    const tables = parseTablesFromHtml(htmlRes.value);
    const { budgetTable, ganttTable } = detectSpecialTables(tables);
    onProgress?.('Finished reading .docx document', 100);
    return {
      fileName: name,
      fileType: 'docx',
      rawText: textRes.value.trim(),
      tables,
      budgetTable,
      ganttTable,
      mimeType: mime || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extractionMethod: 'mammoth',
    };
  }

  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    let extractedText = '';
    let pageCount = 0;
    let warning: string | undefined;

    try {
      const pdfRes = await extractPdfTextWithPdfJs(file, onProgress);
      extractedText = pdfRes.text;
      pageCount = pdfRes.pageCount;
    } catch {
      warning = 'Direct PDF text extraction could not read every page; sending file to document scanner if available.';
    }

    const dataUrl = await readAsDataUrl(file);
    return {
      fileName: name,
      fileType: 'pdf',
      rawText: extractedText,
      tables: [],
      fileBase64: dataUrl,
      mimeType: 'application/pdf',
      pageCount,
      extractionMethod: 'pdf.js',
      warning:
        !extractedText && !warning
          ? 'This PDF looks scanned (image-only). We will analyse it using the document scanner.'
          : warning,
    };
  }

  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(lower)) {
    const dataUrl = await readAsDataUrl(file);
    let ocrText = '';
    let warning: string | undefined;
    try {
      ocrText = await extractImageTextWithOcr(file, onProgress);
      if (!ocrText) {
        warning = 'OCR found very little text in this image. Ensure the screenshot is sharp and well-lit.';
      }
    } catch {
      warning = 'Offline OCR could not complete on this image. Sending screenshot to the server scanner if connected.';
    }
    return {
      fileName: name,
      fileType: 'image',
      rawText: ocrText,
      tables: [],
      fileBase64: dataUrl,
      mimeType: mime || (lower.endsWith('.png') ? 'image/png' : 'image/jpeg'),
      extractionMethod: 'tesseract-ocr',
      warning,
    };
  }

  if (lower.endsWith('.doc') || mime === 'application/msword') {
    onProgress?.('Extracting readable text from legacy .doc file…', 45);
    const buf = await file.arrayBuffer();
    const decoder = new TextDecoder('latin1');
    const raw = decoder.decode(buf);
    const printable = raw
      .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
      .replace(/\s{3,}/g, '\n')
      .trim();
    onProgress?.('Finished reading .doc file', 100);
    return {
      fileName: name,
      fileType: 'doc',
      rawText: printable.slice(0, 65000),
      tables: [],
      mimeType: mime || 'application/msword',
      extractionMethod: 'legacy-doc',
      warning: 'Legacy binary .doc detected. For best table fidelity (Gantt/Budget), save as .docx in WPS Office.',
    };
  }

  onProgress?.('Reading text file…', 50);
  const text = await readAsText(file);
  onProgress?.('Finished reading text file', 100);
  return {
    fileName: name,
    fileType: 'text',
    rawText: text.trim(),
    tables: [],
    mimeType: mime || 'text/plain',
    extractionMethod: 'plain-text',
  };
}

/**
 * Deterministic local extractor so uploading a .docx, .pdf, or OCR screenshot
 * immediately populates document state and updates checklist readiness even
 * without an AI/backend call (e.g., offline, rate-limited, or static hosting).
 */
export function extractLocalDraftFromText(rawText: string, fileName: string): LocalExtractedDraftData {
  const text = (rawText || '').replace(/\r\n/g, '\n').trim();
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
    matchOne(/(?:admission|registration|reg\.?\s*(?:no|number)|college\s*no\.?)\s*[:\-]?\s*([A-Z]{1,6}\/[A-Z0-9\-\/]{4,24})/i) ||
    matchOne(/\b([DH]\/[A-Z]{2,6}\/\d{4,6}\/\d{2,4})\b/i);

  const department = matchOne(/department\s+of\s+([A-Za-z &,\-()]{3,70}?)(?:\n|\.|,|submitted)/i);
  const studentName = matchOne(/(?:name(?:\s+of\s+(?:the\s+)?(?:student|candidate|researcher))?|prepared\s+by|by)\s*[:\-]\s*([A-Za-z][A-Za-z .'\-]{3,55})/i);
  const campus = matchOne(/KMTC\s+([A-Za-z'’\- ]{3,30})\s+Campus/i) || matchOne(/([A-Za-z'’\- ]{3,25}\s+Campus)\b/i);
  const awardLevel = matchOne(/award\s+of\s+(Higher Diploma|Diploma|Certificate)/i);
  const programmeFullName = matchOne(/award\s+of\s+(?:Higher Diploma|Diploma|Certificate)\s+in\s+([A-Za-z &,\-()]{3,80}?)(?:\.|,|\n)/i);
  const studySite =
    matchOne(/(?:conducted\s+at|carried\s+out\s+at|study\s+site\s*[:\-]?)\s*([A-Za-z0-9 &,'’\-]{4,70}?)(?:\.|,|\n)/i) ||
    matchOne(/\bat\s+([A-Z][A-Za-z0-9 '\-]{2,45}(?:Referral Hospital|County Hospital|Teaching and Referral Hospital|District Hospital|Health Centre|Hospital|Clinic))/);

  const targetPopulationN = matchOne(/(?:target\s+population|\bN\s*=\s*)[\s:=]*(\d{2,6})\b/i);
  const calculatedSampleN = matchOne(/(?:sample\s+size|\bn\s*=\s*)[\s:=]*(\d{1,5})\b/i);
  const submissionDate = matchOne(/\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2})\b/i);

  // Pick a likely title from first few lines (10–28 words, skipping boilerplate)
  let exactTitle = '';
  for (const line of lines.slice(0, 12)) {
    const wc = line.split(/\s+/).length;
    if (
      wc >= 8 &&
      wc <= 28 &&
      !/kenya medical training|table of contents|declaration|abstract|department of|submitted to/i.test(line)
    ) {
      exactTitle = line.replace(/\s+/g, ' ').trim();
      break;
    }
  }

  // Extract Abstract block
  const abstractMatch = text.match(/ABSTRACT\s*\n+([\s\S]{80,2800}?)(?:\n\s*(?:Key\s*words?|Keywords?|CHAPTER\s+(?:ONE|1)|1\.0\s+INTRODUCTION))/i);
  const abstract = abstractMatch ? abstractMatch[1].replace(/\s+/g, ' ').trim() : '';

  const kwMatch = text.match(/(?:Key\s*words?|Keywords?)\s*[:\-]\s*([^\n]{5,240})/i);
  const keywords = kwMatch ? kwMatch[1].trim() : '';

  // Extract Specific Objectives
  const objBlock = text.match(/Specific\s+Objectives?\s*[:\-]?\s*\n+([\s\S]{40,1200}?)(?:\n\s*(?:1\.\d|Research\s+Questions?|Justification|Scope|CHAPTER\s+(?:TWO|2)))/i);
  const specificObjectives = objBlock
    ? objBlock[1]
        .split('\n')
        .map((l) => l.replace(/^[\s•\-*\d.)ivxIVX]+/, '').trim())
        .filter((l) => l.length >= 18)
        .slice(0, 8)
    : [];

  // Extract References block
  const refBlock = text.match(/\n\s*REFERENCES?\s*\n+([\s\S]{40,15000}?)(?:\n\s*APPENDI(?:X|CES)|$)/i);
  const references = refBlock
    ? refBlock[1]
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length >= 25 && /\b(19|20)\d{2}\b/.test(l))
        .slice(0, 60)
    : [];

  // Extract chapter prose blocks cleanly
  const sections: Array<{ chapter: number; heading: string; content: string }> = [];
  const chapterMarkers: Array<{ ch: number; idx: number; heading: string }> = [];
  const chRegex = /(?:^|\n)\s*(?:CHAPTER\s+(ONE|TWO|THREE|FOUR|FIVE|1|2|3|4|5))\s*[:\-–.]?\s*([^\n]{0,80})/gi;
  let match: RegExpExecArray | null;
  while ((match = chRegex.exec(text)) !== null) {
    const token = match[1].toUpperCase();
    const chMap: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5 };
    const chNum = chMap[token];
    if (!chNum) continue;
    chapterMarkers.push({
      ch: chNum,
      idx: match.index + match[0].length,
      heading: (match[2] || `Chapter ${chNum}`).trim(),
    });
  }

  for (let i = 0; i < chapterMarkers.length; i++) {
    const cur = chapterMarkers[i];
    const end = i + 1 < chapterMarkers.length ? chapterMarkers[i + 1].idx : text.search(/\n\s*REFERENCES?\s*\n/i);
    const bodySlice = text.slice(cur.idx, end > cur.idx ? end : undefined).trim();
    if (bodySlice.length >= 40) {
      sections.push({
        chapter: cur.ch,
        heading: cur.heading,
        content: bodySlice.slice(0, 12000),
      });
    }
  }

  // If no chapter headers matched, keep main prose in Chapter 1 so Preview shows real uploaded content
  if (sections.length === 0 && text.length > 60) {
    sections.push({
      chapter: 1,
      heading: 'Uploaded document text',
      content: text.slice(0, 12000),
    });
  }

  const wc = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const foundParts: string[] = [];
  if (exactTitle) foundParts.push('title');
  if (department) foundParts.push('department');
  if (admissionNumber) foundParts.push('admission number');
  if (abstract) foundParts.push('abstract');
  if (references.length) foundParts.push(`${references.length} reference(s)`);
  if (sections.length) foundParts.push(`${sections.length} chapter block(s)`);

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
      studyType,
    },
    abstract,
    keywords,
    specificObjectives,
    sections,
    references,
    findingsSummary:
      wc > 0
        ? `Locally extracted ${wc.toLocaleString()} word(s) from ${fileName}${foundParts.length ? ` (detected: ${foundParts.join(', ')})` : ''}.`
        : `Loaded ${fileName}.`,
  };
}
