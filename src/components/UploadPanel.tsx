import React, { useState } from 'react';
import { Upload, FileText, Loader2, CheckCircle2, CircleAlert, AlertTriangle, Sparkles, Zap } from 'lucide-react';
import { ActiveModal, ChecklistItem, DraftDocument } from '../types/kmtc';
import { extractLocalDraftFromText, parseUploadedFile, ParsedUploadResult } from '../lib/fileParser';
import { analyzePartialDocument } from '../lib/generators';
import {
  MAX_APA_REFERENCES,
  cleanReferencesList,
  computeMissingChecklist,
  sanitizeAndOrderSections,
  stripDepartmentPrefix,
  stripForeignHeadingsFromProse,
  stripRawArtifacts,
  uid,
} from '../lib/kmtcRules';
import { safeFetchJson } from '../lib/safeJson';

interface UploadPanelProps {
  draft: DraftDocument;
  onImportComplete: (updater: (prev: DraftDocument) => DraftDocument) => void;
  onAppendChapter?: (chapter: number) => void;
  onOpenModal: (modal: ActiveModal, initialTab?: string) => void;
}

interface ExtractApiResponse {
  metadata?: Record<string, unknown>;
  abstract?: string;
  keywords?: string;
  dedication?: string;
  acknowledgement?: string;
  specificObjectives?: string[];
  abbreviations?: Array<{ term: string; meaning: string }>;
  definitions?: Array<{ term: string; definition: string }>;
  sections?: Array<{ id?: string; chapter?: number; heading?: string; content?: string }>;
  references?: string[];
  findingsSummary?: string;
  detectedIssues?: string[];
  error?: string;
}

export const UploadPanel: React.FC<UploadPanelProps> = ({
  draft,
  onImportComplete,
  onAppendChapter,
  onOpenModal,
}) => {
  const [busy, setBusy] = useState(false);
  const [aiScanning, setAiScanning] = useState(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [scanSummary, setScanSummary] = useState('');
  const [lastParsed, setLastParsed] = useState<ParsedUploadResult | null>(null);

  const applyExtractedData = (
    fileName: string,
    rawText: string,
    tablesCount: number,
    budgetTable: DraftDocument['appendices']['uploadedBudgetTable'],
    ganttTable: DraftDocument['appendices']['uploadedWorkPlanTable'],
    data: ExtractApiResponse
  ) => {
    onImportComplete((prev) => {
      const m = (data.metadata || {}) as Record<string, unknown>;
      const nextMeta = { ...prev.metadata };
      const copyIfPresent = <K extends keyof typeof nextMeta>(
        key: K,
        val: unknown,
        stripDept = false
      ) => {
        if (typeof val === 'string' && val.trim()) {
          const cleaned = stripDept
            ? stripDepartmentPrefix(val)
            : stripRawArtifacts(val);
          if (cleaned) (nextMeta[key] as unknown) = cleaned;
        }
      };

      copyIfPresent('studentName', m.studentName);
      copyIfPresent('admissionNumber', m.admissionNumber);
      copyIfPresent('campus', m.campus);
      copyIfPresent('department', m.department, true);
      copyIfPresent('programmeFullName', m.programmeFullName);
      copyIfPresent('awardLevel', m.awardLevel);
      copyIfPresent('cadreTerm', m.cadreTerm);
      copyIfPresent('exactTitle', m.exactTitle);
      copyIfPresent('studySite', m.studySite);
      copyIfPresent('targetPopulationN', m.targetPopulationN);
      copyIfPresent('calculatedSampleN', m.calculatedSampleN);
      copyIfPresent('submissionDate', m.submissionDate);
      copyIfPresent('supervisor1Name', m.supervisor1Name);
      copyIfPresent('supervisor1Dept', m.supervisor1Dept, true);
      copyIfPresent('supervisor2Name', m.supervisor2Name);
      copyIfPresent('supervisor2Dept', m.supervisor2Dept, true);

      if (m.studyType === 'Proposal' || m.studyType === 'Dissertation' || m.studyType === 'Case Study') {
        nextMeta.studyType = m.studyType;
      }

      const incomingSections = Array.isArray(data.sections)
        ? data.sections
            .filter((sec) => sec && typeof sec.content === 'string' && sec.content.trim().length > 0)
            .map((sec, idx) => {
              const ch = Math.max(1, Math.min(5, Number(sec.chapter) || 1));
              const num = sec.id || `${ch}.${idx + 1}`;
              return {
                id: num,
                chapter: ch,
                number: num,
                heading: stripRawArtifacts(sec.heading || `Section ${num}`),
                content: stripForeignHeadingsFromProse(sec.content || '', ch),
              };
            })
        : [];

      const mergedRawSections = [...prev.sections];
      incomingSections.forEach((sec) => {
        const idx = mergedRawSections.findIndex(
          (x) => x.chapter === sec.chapter && (x.number === sec.number || x.id === sec.id)
        );
        if (idx >= 0) {
          mergedRawSections[idx] = { ...mergedRawSections[idx], heading: sec.heading || mergedRawSections[idx].heading, content: sec.content };
        } else {
          mergedRawSections.push(sec);
        }
      });

      const nextSections = sanitizeAndOrderSections(mergedRawSections, nextMeta.studyType);

      const refResult = Array.isArray(data.references) && data.references.length > 0
        ? cleanReferencesList([...prev.references, ...data.references])
        : { cleaned: prev.references, removedCount: 0, trimmedOverCap: 0 };
      const cleanRefs = refResult.cleaned;
      if (refResult.trimmedOverCap > 0) {
        setWarning((w) =>
          w
            ? `${w} Trimmed ${refResult.trimmedOverCap} reference(s) to enforce the strict cap of ${MAX_APA_REFERENCES} APA references.`
            : `Kept the ${MAX_APA_REFERENCES} most relevant references (trimmed ${refResult.trimmedOverCap} extra reference(s) over the strict cap of ${MAX_APA_REFERENCES}).`
        );
      }

      // Preserve existing Budget/Gantt unless strictly classified as Budget/Gantt
      const nextAppendices = { ...prev.appendices };
      if (budgetTable) nextAppendices.uploadedBudgetTable = budgetTable;
      if (ganttTable) nextAppendices.uploadedWorkPlanTable = ganttTable;

      return {
        ...prev,
        fileName: prev.fileName && prev.fileName !== 'Untitled_KMTC_Draft' && prev.fileName !== 'Untitled KMTC Draft'
          ? prev.fileName
          : fileName.replace(/\.(docx|doc|pdf|txt|md)$/i, ''),
        metadata: nextMeta,
        abstract: data.abstract?.trim() ? stripRawArtifacts(data.abstract).replace(/\s*\n+\s*/g, ' ').trim() : prev.abstract,
        keywords: data.keywords?.trim() || prev.keywords,
        dedication: data.dedication?.trim() ? stripRawArtifacts(data.dedication) : prev.dedication,
        acknowledgement: data.acknowledgement?.trim() ? stripRawArtifacts(data.acknowledgement) : prev.acknowledgement,
        specificObjectives:
          Array.isArray(data.specificObjectives) && data.specificObjectives.length > 0
            ? data.specificObjectives
            : prev.specificObjectives,
        abbreviations:
          Array.isArray(data.abbreviations) && data.abbreviations.length > 0
            ? data.abbreviations.map((a) => ({
                id: uid('ab'),
                term: a.term,
                meaning: a.meaning,
              }))
            : prev.abbreviations,
        definitions:
          Array.isArray(data.definitions) && data.definitions.length > 0
            ? data.definitions.map((d) => ({
                id: uid('df'),
                term: d.term,
                definition: d.definition,
              }))
            : prev.definitions,
        sections: nextSections,
        references: cleanRefs,
        appendices: nextAppendices,
        uploadedRawText: rawText || prev.uploadedRawText,
        detectedIssues: Array.isArray(data.detectedIssues) ? data.detectedIssues : prev.detectedIssues,
        updatedAt: new Date().toISOString(),
      };
    });

    const tableMsg =
      tablesCount > 0
        ? ` Found ${tablesCount} table(s)${ganttTable ? ' · Gantt chart preserved' : ''}${budgetTable ? ' · Budget preserved' : ''}.`
        : '';
    return tableMsg;
  };

  const runOptionalAiScan = async (parsed: ParsedUploadResult, tableMsg = '') => {
    setAiScanning(true);
    setError('');
    setStatus('Running optional deep AI structure polish…');
    try {
      const res = await safeFetchJson<ExtractApiResponse>(
        '/api/extract-document',
        {
          method: 'POST',
          body: JSON.stringify({
            fileName: parsed.fileName,
            text: parsed.rawText,
            fileBase64: parsed.fileBase64,
            mimeType: parsed.mimeType,
          }),
        },
        'UploadPanel.runOptionalAiScan'
      );

      if (res.ok && res.data) {
        applyExtractedData(
          parsed.fileName,
          parsed.rawText,
          parsed.tables.length,
          parsed.budgetTable,
          parsed.ganttTable,
          res.data
        );
        setScanSummary(
          `${res.data.findingsSummary || 'Deep structure scan finished.'}${tableMsg} Duplicate tags stripped and chapters re-ordered cleanly.`
        );
        setWarning('');
      } else {
        setWarning(
          `Optional AI scan skipped: ${res.error || 'service unavailable.'} Your fast local parsed document and tables are already saved.`
        );
      }
    } finally {
      setAiScanning(false);
      setStatus('');
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setProgressPct(15);
    setError('');
    setWarning('');
    setScanSummary('');
    setStatus(`Reading ${file.name}…`);

    try {
      const parsed = await parseUploadedFile(file, (label, pct) => {
        setStatus(label);
        if (typeof pct === 'number') setProgressPct(Math.min(95, Math.max(15, pct)));
      });

      setLastParsed(parsed);
      if (parsed.warning) setWarning(parsed.warning);

      // FAST LOCAL-FIRST EXTRACTION: runs in < 50ms on .docx / .txt / text-rich PDFs!
      const localData = extractLocalDraftFromText(parsed.rawText, parsed.fileName);
      const tableMsg = applyExtractedData(
        parsed.fileName,
        parsed.rawText,
        parsed.tables.length,
        parsed.budgetTable,
        parsed.ganttTable,
        localData
      );

      const hasUsableText = parsed.rawText.replace(/\s+/g, '').length >= 40;
      if (hasUsableText) {
        setScanSummary(
          `${localData.findingsSummary}${tableMsg} Completed locally in ${parsed.parseTimeMs}ms (${parsed.extractionMethod}) — checklist updated instantly.`
        );
      } else if (parsed.fileBase64) {
        // Only invoke server scanner automatically when local text is missing (e.g. image-only scanned PDF)
        await runOptionalAiScan(parsed, tableMsg);
      } else {
        setError(
          'No readable text could be extracted from this file. Try a clearer screenshot or a .docx/.pdf with selectable text.'
        );
      }

      setProgressPct(100);
      setStatus('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not parse the selected file. Please verify it is a valid .docx, .doc, .pdf, .txt, or image file.'
      );
      setStatus('');
      setProgressPct(0);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const checklist: ChecklistItem[] = computeMissingChecklist(draft);
  const resolvedCount = checklist.filter((c) => c.resolved).length;
  const pctComplete = checklist.length > 0 ? Math.round((resolvedCount / checklist.length) * 100) : 0;
  const partialAnalysis = analyzePartialDocument(draft);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#6D1B2A]/20 bg-[#6D1B2A] p-5 text-white shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <Upload className="h-5 w-5 text-[#FBF6EB]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold">Fast Upload & Scan</h2>
              <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-[#FBF6EB]">
                <Zap className="h-3 w-3" /> Instant XML
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-white/85">
              Direct <strong className="text-white">.docx XML</strong> parsing in-browser (no slow full-doc AI rewrites),{' '}
              <strong className="text-white">.pdf</strong> text reading, and OCR <strong className="text-white">only on image uploads</strong>.
              Preserves exact student details, authorization letters, Budget & Gantt tables.
            </p>
          </div>
        </div>

        <label className="mt-4 flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-[#6D1B2A] transition-colors hover:bg-[#FBF6EB]">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
          <span className="truncate">{busy ? status || 'Scanning…' : 'Choose .docx / .doc / PDF / Image'}</span>
          <input
            type="file"
            accept=".docx,.doc,.pdf,.txt,.md,image/*"
            className="hidden"
            disabled={busy || aiScanning}
            onChange={handleFile}
          />
        </label>

        {busy && (
          <div className="mt-3 space-y-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full bg-[#C5A059] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-[11px] text-white/85">{status} ({progressPct}%)</p>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {warning && (
        <div className="flex items-start gap-2 rounded-xl border border-[#C5A059]/60 bg-[#FBF6EB] p-3.5 text-xs text-[#543E14]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9B7B3C]" />
          <span>{warning}</span>
        </div>
      )}

      {scanSummary && (
        <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-900">
          <p>
            <strong className="font-semibold">Scan complete:</strong> {scanSummary}
          </p>
          {lastParsed && (
            <button
              type="button"
              disabled={aiScanning}
              onClick={() => runOptionalAiScan(lastParsed)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#6D1B2A]/30 bg-white px-3 text-xs font-semibold text-[#6D1B2A] hover:bg-[#F6ECEE] disabled:opacity-50"
            >
              {aiScanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {aiScanning ? 'Polishing structure…' : 'Run Optional AI Deep Polish'}
            </button>
          )}
        </div>
      )}

      {/* Partial-Chapter Review & One-Click Append */}
      {(partialAnalysis.presentChapters.length > 0 || partialAnalysis.gaps.length > 0) && (
        <div className="space-y-3 rounded-2xl border border-[#2B6CB0]/30 bg-[#EFF6FF]/60 p-4 text-xs text-[#1E3A8A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1D1819]">
                Document Review &amp; Gap Report
              </h3>
              <p className="mt-0.5 text-[11px] text-[#1E3A8A]">
                {partialAnalysis.summary}
              </p>
            </div>
            <span className="font-mono text-[11px] font-bold text-[#2B6CB0]">
              {partialAnalysis.questionnaireCount}/20 Qs · {partialAnalysis.referenceCount}/{MAX_APA_REFERENCES} Refs
            </span>
          </div>
          {partialAnalysis.gaps.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[#334155]">
              {partialAnalysis.gaps.map((gap, i) => (
                <li key={i}>{gap}</li>
              ))}
            </ul>
          )}
          {onAppendChapter && partialAnalysis.missingChapters.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {partialAnalysis.missingChapters.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => onAppendChapter(ch)}
                  className="min-h-[36px] rounded-lg bg-[#6D1B2A] px-3 text-[11px] font-semibold text-white hover:bg-[#541420]"
                >
                  + Append Ch {ch}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* One-Click Missing Items & Fixes Checklist */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#1D1819]">
              Missing Items & Fixes Checklist
            </h3>
            <p className="mt-0.5 text-xs text-[#655B5D]">
              {resolvedCount} of {checklist.length} items ready · Tap any button to add or fix directly
            </p>
          </div>
          <span className="font-mono text-sm font-bold text-[#6D1B2A] tabular-nums">
            {pctComplete}%
          </span>
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-stone-100">
          <div
            className="h-full bg-[#C5A059] transition-all duration-300"
            style={{ width: `${pctComplete}%` }}
          />
        </div>

        <div className="mt-4 divide-y divide-stone-100">
          {checklist.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-start gap-2.5">
                {item.resolved ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                ) : (
                  <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#9B7B3C]" />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#1D1819]">
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-xs text-[#655B5D]">{item.detail}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenModal(item.actionModal, item.actionTab)}
                className={`min-h-[38px] shrink-0 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  item.resolved
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-[#F6ECEE] text-[#6D1B2A] hover:bg-[#6D1B2A] hover:text-white'
                }`}
              >
                {item.resolved ? '✓ Edit' : 'Add / Fix'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
