import mammoth from 'mammoth';
import { TableGridData } from '../types/kmtc';

export interface ParsedUploadResult {
  fileName: string;
  fileType: 'docx' | 'doc' | 'pdf' | 'image' | 'text';
  rawText: string;
  tables: TableGridData[];
  budgetTable?: TableGridData;
  ganttTable?: TableGridData;
  fileBase64?: string;
  mimeType: string;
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
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read text file'));
    reader.readAsText(file);
  });
}

export async function parseUploadedFile(file: File): Promise<ParsedUploadResult> {
  const name = file.name;
  const lower = name.toLowerCase();
  const mime = file.type || '';

  if (lower.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const [textRes, htmlRes] = await Promise.all([
      mammoth.extractRawText({ arrayBuffer }),
      mammoth.convertToHtml({ arrayBuffer }),
    ]);
    const tables = parseTablesFromHtml(htmlRes.value);
    const { budgetTable, ganttTable } = detectSpecialTables(tables);
    return {
      fileName: name,
      fileType: 'docx',
      rawText: textRes.value.trim(),
      tables,
      budgetTable,
      ganttTable,
      mimeType: mime || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    const dataUrl = await readAsDataUrl(file);
    return {
      fileName: name,
      fileType: 'pdf',
      rawText: '',
      tables: [],
      fileBase64: dataUrl,
      mimeType: 'application/pdf',
    };
  }

  if (mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)) {
    const dataUrl = await readAsDataUrl(file);
    return {
      fileName: name,
      fileType: 'image',
      rawText: '',
      tables: [],
      fileBase64: dataUrl,
      mimeType: mime || (lower.endsWith('.png') ? 'image/png' : 'image/jpeg'),
    };
  }

  if (lower.endsWith('.doc')) {
    // Legacy binary .doc fallback: extract readable ASCII/Unicode runs for analysis
    const buf = await file.arrayBuffer();
    const decoder = new TextDecoder('latin1');
    const raw = decoder.decode(buf);
    const printable = raw
      .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
      .replace(/\s{3,}/g, '\n')
      .trim();
    return {
      fileName: name,
      fileType: 'doc',
      rawText: printable.slice(0, 65000),
      tables: [],
      mimeType: mime || 'application/msword',
    };
  }

  const text = await readAsText(file);
  return {
    fileName: name,
    fileType: 'text',
    rawText: text.trim(),
    tables: [],
    mimeType: mime || 'text/plain',
  };
}
