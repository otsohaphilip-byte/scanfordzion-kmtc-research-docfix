import React, { useState } from 'react';
import { Download, Loader2, ShieldCheck, AlertCircle, CheckCircle2, FileText, Printer } from 'lucide-react';
import { AppSettings, ActiveModal, DraftDocument } from '../types/kmtc';
import {
  computeComplianceChecks,
  computeDocStats,
  computeMissingChecklist,
  sanitizeExportFileName,
  validateDraftForExport,
} from '../lib/kmtcRules';
import { generateKmtcDocx } from '../lib/docxExport';
import { generateKmtcDocHtml } from '../lib/docExport';

interface DownloadViewProps {
  draft: DraftDocument;
  settings: AppSettings;
  onToggleTocNumbers: () => void;
  onRenameFile: (name: string) => void;
  onExported: (fileName: string) => void;
  onOpenModal: (m: ActiveModal, initialTab?: string) => void;
  onPrintPdf?: () => void;
}

export const DownloadView: React.FC<DownloadViewProps> = ({
  draft,
  settings,
  onToggleTocNumbers,
  onRenameFile,
  onExported,
  onOpenModal,
  onPrintPdf,
}) => {
  const [exporting, setExporting] = useState(false);
  const [doneMsg, setDoneMsg] = useState('');
  const [error, setError] = useState('');
  const finalDocxName = sanitizeExportFileName(
    draft.fileName,
    draft.metadata.exactTitle,
    draft.metadata.studyType,
    'docx'
  );
  const finalDocName = sanitizeExportFileName(
    draft.fileName,
    draft.metadata.exactTitle,
    draft.metadata.studyType,
    'doc'
  );

  const stats = computeDocStats(draft);
  const checklist = computeMissingChecklist(draft);
  const compliance = computeComplianceChecks(
    draft,
    settings.internalDraftTargetPct,
    settings.internalHumanizationTargetPct
  );
  const validation = validateDraftForExport(draft);
  const canExport = validation.valid;

  const handleExport = async () => {
    if (!canExport) {
      setError(`Export blocked: resolve all ${validation.blockers.length} item(s) above before downloading.`);
      return;
    }
    setExporting(true);
    setError('');
    setDoneMsg('');
    try {
      const { blob, fileName } = await generateKmtcDocx(draft, settings);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onExported(fileName);
      setDoneMsg(`Exported ${fileName} — ready for WPS Office & Microsoft Word.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportDoc = () => {
    if (!canExport) {
      setError(`Export blocked: resolve all ${validation.blockers.length} item(s) above before downloading.`);
      return;
    }
    setError('');
    setDoneMsg('');
    try {
      const { blob, fileName } = generateKmtcDocHtml(draft, settings);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onExported(fileName);
      setDoneMsg(`Exported ${fileName} — editable Word (.doc) file.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'DOC export failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#6D1B2A]/20 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F6ECEE] text-[#6D1B2A]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#1D1819]">Export Validation Guard</h2>
            <p className="mt-1 text-xs text-[#655B5D]">
              Blocks export until required sections, metadata, TOC numbering, sample size (n &lt; 100 &amp; n ≤ N), and clean prose pass every check.
            </p>
          </div>
        </div>

        {!canExport ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 space-y-2.5">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0" />
              Export Blocked — Fix {validation.blockers.length} required issue(s) to unlock download:
            </div>
            <ul className="space-y-2">
              {validation.blockers.map((b) => (
                <li key={b.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-red-200/70 bg-white/80 p-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-red-900">{b.label}</div>
                    <div className="mt-0.5 text-[11px] text-red-800/90">{b.detail}</div>
                  </div>
                  {b.actionModal && (
                    <button
                      type="button"
                      onClick={() => onOpenModal(b.actionModal!, b.actionTab)}
                      className="min-h-[30px] shrink-0 rounded-lg bg-[#6D1B2A] px-3 text-[11px] font-semibold text-white hover:bg-[#541420]"
                    >
                      Fix
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> All validation checks passed — zero placeholder tags, copyright text, or numbering mismatches. Ready to export.
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-[#FAF8F6] px-3.5 py-2.5 text-xs">
          <div>
            <span className="font-semibold text-[#1D1819]">TOC Page Numbering</span>
            <p className="text-[11px] text-[#655B5D]">
              Fixed right-aligned table · light-blue numbers & figures
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTocNumbers}
            className={`min-h-[36px] shrink-0 rounded-lg px-3 text-xs font-semibold transition-colors ${
              settings.showTocPageNumbers
                ? 'bg-[#2B6CB0] text-white'
                : 'border border-stone-300 bg-white text-[#655B5D]'
            }`}
          >
            {settings.showTocPageNumbers ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#FAF8F6] p-3.5 text-xs sm:grid-cols-4">
          <div>
            <span className="text-[#655B5D]">Document Type</span>
            <div className="mt-0.5 font-semibold text-[#1D1819]">{draft.metadata.studyType}</div>
          </div>
          <div>
            <span className="text-[#655B5D]">Pages (Est.)</span>
            <div className="mt-0.5 font-mono font-semibold text-[#1D1819] tabular-nums">
              {stats.prelimPages}r + {stats.mainPages}a
            </div>
          </div>
          <div>
            <span className="text-[#655B5D]">Words (excl. refs)</span>
            <div className={`mt-0.5 font-mono font-semibold tabular-nums ${stats.overWordCap ? 'text-red-700' : 'text-[#1D1819]'}`}>
              {stats.bodyWords.toLocaleString()} / {stats.maxWords.toLocaleString()}
            </div>
          </div>
          <div>
            <span className="text-[#655B5D]">References</span>
            <div className={`mt-0.5 font-mono font-semibold tabular-nums ${stats.referenceCount > 10 ? 'text-red-700' : 'text-[#1D1819]'}`}>
              {stats.referenceCount} / 10
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-stone-200 bg-[#FAF8F6] p-3.5">
          <label className="block">
            <span className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#1D1819]">
              <span>Rename Document (Download Filename)</span>
              <span className="font-mono text-[10px] font-normal text-[#655B5D]">.docx / .doc</span>
            </span>
            <input
              type="text"
              value={draft.fileName}
              onChange={(e) => onRenameFile(e.target.value)}
              placeholder="e.g., Mary_Wanjiru_KMTC_Proposal"
              className="min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-[#1D1819] focus:border-[#6D1B2A] focus:outline-none"
            />
          </label>
          <p className="mt-1.5 font-mono text-[11px] text-[#655B5D] break-all">
            Exports as: <strong className="text-[#1D1819]">{finalDocxName}</strong> ·{' '}
            <span>{finalDocName}</span>
          </p>
        </div>

        <button
          type="button"
          disabled={exporting || !canExport}
          onClick={handleExport}
          className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#6D1B2A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#541420] disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {exporting
            ? 'Building Word Document…'
            : !canExport
            ? `Fix ${validation.blockers.length} Issue(s) to Export (.docx)`
            : 'Download Final Word (.docx)'}
        </button>

        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!canExport}
            onClick={handleExportDoc}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 text-xs font-semibold text-[#1D1819] hover:bg-stone-50 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <FileText className="h-4 w-4 text-[#6D1B2A]" />
            Export Word (.doc)
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() => {
              if (!canExport) {
                setError(`Export blocked: resolve all ${validation.blockers.length} item(s) above before printing PDF.`);
                return;
              }
              if (onPrintPdf) {
                onPrintPdf();
              } else {
                const prev = document.title;
                document.title = finalDocxName.replace(/\.docx$/i, '');
                window.print();
                window.setTimeout(() => {
                  document.title = prev;
                }, 600);
              }
            }}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#C5A059] bg-[#FBF6EB] px-4 text-xs font-semibold text-[#543E14] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </button>
        </div>

        {doneMsg && (
          <p className="mt-3 text-center text-xs font-medium text-emerald-700">{doneMsg}</p>
        )}
        {error && (
          <p className="mt-3 text-center text-xs text-red-700">{error}</p>
        )}
      </div>

      {/* KMTC May 2024 Compliance & Plagiarism Ceiling Summary */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5">
        <h3 className="text-sm font-bold text-[#1D1819]">KMTC May 2024 Compliance Check</h3>
        <div className="mt-3 divide-y divide-stone-100">
          {compliance.map((c) => (
            <div key={c.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-[#1D1819]">{c.label}</div>
                <div className="mt-0.5 text-[#655B5D]">{c.rule}</div>
              </div>
              <div className="shrink-0 text-right">
                <span
                  className={`font-semibold ${
                    c.status === 'pass'
                      ? 'text-emerald-700'
                      : c.status === 'fail'
                      ? 'text-red-700'
                      : 'text-[#9B7B3C]'
                  }`}
                >
                  {c.status === 'pass' ? '✓ Pass' : c.status === 'fail' ? '✕ Fix' : 'Check'}
                </span>
                <div className="mt-0.5 font-mono text-[11px] text-[#655B5D]">{c.actual}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5 text-xs leading-relaxed text-[#655B5D]">
        <h3 className="text-sm font-bold text-[#1D1819]">Export Specification (WPS Office & Microsoft Word)</h3>
        <p className="mt-2">
          A4 paper · Left 40 mm (1.5 in), Top/Right/Bottom 25 mm (1 in) · Times New Roman {settings.fontSize}pt black ·{' '}
          {settings.bodyAlignment === 'left' ? 'Left aligned' : 'Justified'} double-spaced body · Single-spaced cover, abstract &amp; hanging-indent APA references (strictly max 10, A–Z with italics) · Sample size n &lt; 100 · 20 objective-aligned questionnaires · Unnumbered cover · Bottom-centre Roman (i, ii, iii) prelims · Arabic (1, 2, 3) main body · Light-blue TOC, List of Tables &amp; List of Figures · Bounded map width (≤15.2 cm / 6.0 in) · No KMTC logo.
        </p>
        <p className="mt-2 text-[#1D1819]">
          Checklist status: <strong>{checklist.filter((c) => c.resolved).length}/{checklist.length}</strong> ready.
        </p>
      </div>
    </div>
  );
};
