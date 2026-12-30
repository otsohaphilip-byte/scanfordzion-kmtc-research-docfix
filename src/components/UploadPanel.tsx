import React, { useState } from 'react';
import { Upload, FileText, Loader2, CheckCircle2, CircleAlert, AlertTriangle } from 'lucide-react';
import { ActiveModal, ChecklistItem, DraftDocument } from '../types/kmtc';
import { extractLocalDraftFromText, parseUploadedFile } from '../lib/fileParser';
import { cleanReferencesList, computeMissingChecklist, uid } from '../lib/kmtcRules';
import { safeFetchJson } from '../lib/safeJson';

interface UploadPanelProps {
  draft: DraftDocument;
  onImportComplete: (updater: (prev: DraftDocument) => DraftDocument) => void;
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
  onOpenModal,
}) => {
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [scanSummary, setScanSummary] = useState('');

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
      const copyIfPresent = <K extends keyof typeof nextMeta>(key: K, val: unknown) => {
        if (typeof val === 'string' && val.trim()) {
          (nextMeta[key] as unknown) = val.trim();
        }
      };

      copyIfPresent('studentName', m.studentName);
      copyIfPresent('admissionNumber', m.admissionNumber);
      copyIfPresent('campus', m.campus);
      copyIfPresent('department', m.department);
      copyIfPresent('programmeFullName', m.programmeFullName);
      copyIfPresent('awardLevel', m.awardLevel);
      copyIfPresent('cadreTerm', m.cadreTerm);
      copyIfPresent('exactTitle', m.exactTitle);
      copyIfPresent('studySite', m.studySite);
      copyIfPresent('targetPopulationN', m.targetPopulationN);
      copyIfPresent('calculatedSampleN', m.calculatedSampleN);
      copyIfPresent('submissionDate', m.submissionDate);
      copyIfPresent('supervisor1Name', m.supervisor1Name);
      copyIfPresent('supervisor1Dept', m.supervisor1Dept);
      copyIfPresent('supervisor2Name', m.supervisor2Name);
      copyIfPresent('supervisor2Dept', m.supervisor2Dept);

      if (m.studyType === 'Proposal' || m.studyType === 'Dissertation' || m.studyType === 'Case Study') {
        nextMeta.studyType = m.studyType;
      }

      const nextSections = [...prev.sections];
      if (Array.isArray(data.sections)) {
        data.sections.forEach((sec, idx) => {
          if (!sec?.content?.trim()) return;
          const ch = Number(sec.chapter) || 1;
          const num = sec.id || `${ch}.${idx + 1}`;
          const foundIdx = nextSections.findIndex(
            (s) =>
              s.id === num ||
              s.number === num ||
              (s.chapter === ch && s.heading.toLowerCase() === (sec.heading || '').toLowerCase())
          );
          if (foundIdx >= 0) {
            nextSections[foundIdx] = { ...nextSections[foundIdx], content: sec.content.trim() };
          } else {
            nextSections.push({
              id: uid('sec'),
              chapter: ch,
              number: num,
              heading: sec.heading || 'Section',
              content: sec.content.trim(),
            });
          }
        });
      }

      const cleanRefs = Array.isArray(data.references)
        ? cleanReferencesList(data.references).cleaned
        : prev.references;

      return {
        ...prev,
        fileName,
        metadata: nextMeta,
        abstract: data.abstract?.trim() || prev.abstract,
        keywords: data.keywords?.trim() || prev.keywords,
        dedication: data.dedication?.trim() || prev.dedication,
        acknowledgement: data.acknowledgement?.trim() || prev.acknowledgement,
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
        references: cleanRefs.length > 0 ? cleanRefs : prev.references,
        appendices: {
          ...prev.appendices,
          uploadedBudgetTable: budgetTable ?? prev.appendices.uploadedBudgetTable,
          uploadedWorkPlanTable: ganttTable ?? prev.appendices.uploadedWorkPlanTable,
        },
        uploadedRawText: rawText || prev.uploadedRawText,
        detectedIssues: Array.isArray(data.detectedIssues) ? data.detectedIssues : prev.detectedIssues,
        updatedAt: new Date().toISOString(),
      };
    });

    const tableMsg =
      tablesCount > 0
        ? ` Preserved ${tablesCount} exact table(s)${ganttTable ? ' (Gantt chart detected)' : ''}${budgetTable ? ' (Budget detected)' : ''}.`
        : '';
    return tableMsg;
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setProgressPct(10);
    setError('');
    setWarning('');
    setScanSummary('');
    setStatus(`Reading ${file.name}…`);

    try {
      const parsed = await parseUploadedFile(file, (label, pct) => {
        setStatus(label);
        if (typeof pct === 'number') setProgressPct(Math.min(80, Math.max(10, Math.round(pct * 0.75))));
      });

      if (parsed.warning) {
        setWarning(parsed.warning);
      }

      // 1) Immediately run deterministic local extraction so state & checklist update even if offline
      const localData = extractLocalDraftFromText(parsed.rawText, parsed.fileName);
      const tableMsg = applyExtractedData(
        parsed.fileName,
        parsed.rawText,
        parsed.tables.length,
        parsed.budgetTable,
        parsed.ganttTable,
        localData
      );

      // 2) Try server-side structured scanner for deeper extraction (wrapped with safeFetchJson — never crashes on bad JSON)
      setProgressPct(82);
      setStatus(`Running deep KMTC structure scan (${parsed.extractionMethod})…`);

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
        'UploadPanel.handleFile'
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
          `${res.data.findingsSummary || localData.findingsSummary}${tableMsg} Checklist updated automatically.`
        );
      } else {
        // Keep local extraction intact and surface an actionable non-fatal notice
        if (parsed.rawText) {
          setScanSummary(`${localData.findingsSummary}${tableMsg} Checklist updated from local parser.`);
          setWarning(
            `Deep server scan skipped: ${res.error || 'server response unavailable.'} Your local parsed text and tables were still saved safely.`
          );
        } else {
          setError(
            res.error ||
              'No readable text could be extracted from this file. Try a clearer screenshot or a .docx/.pdf with selectable text.'
          );
        }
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

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#6D1B2A]/20 bg-[#6D1B2A] p-5 text-white shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <Upload className="h-5 w-5 text-[#FBF6EB]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold">Upload & Scan Your Document</h2>
            <p className="mt-1 text-xs leading-relaxed text-white/85">
              Real local parsing for <strong className="text-white">.docx</strong> (mammoth),{' '}
              <strong className="text-white">.pdf</strong> (pdf.js),{' '}
              <strong className="text-white">WPS Office photos/screenshots</strong> (OCR), and{' '}
              <strong className="text-white">.doc / .txt</strong>. Updates your document and checklist immediately.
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
            disabled={busy}
            onChange={handleFile}
          />
        </label>

        {busy && (
          <div className="mt-3 space-y-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full bg-[#C5A059] transition-all duration-300"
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
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-900">
          <strong className="font-semibold">Scan complete:</strong> {scanSummary}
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
