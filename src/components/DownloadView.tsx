import React, { useState } from 'react';
import { Download, Loader2, ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { AppSettings, ActiveModal, DraftDocument } from '../types/kmtc';
import { computeDocStats, computeMissingChecklist } from '../lib/kmtcRules';
import { generateKmtcDocx } from '../lib/docxExport';

interface DownloadViewProps {
  draft: DraftDocument;
  settings: AppSettings;
  onOpenModal: (m: ActiveModal) => void;
}

export const DownloadView: React.FC<DownloadViewProps> = ({
  draft,
  settings,
  onOpenModal,
}) => {
  const [exporting, setExporting] = useState(false);
  const [doneMsg, setDoneMsg] = useState('');
  const [error, setError] = useState('');

  const stats = computeDocStats(draft);
  const checklist = computeMissingChecklist(draft);
  const missingMeta = [
    ['Exact Title', draft.metadata.exactTitle],
    ['Student Name', draft.metadata.studentName],
    ['Admission Number', draft.metadata.admissionNumber],
    ['Department', draft.metadata.department],
    ['Programme', draft.metadata.programmeFullName],
    ['Award Level', draft.metadata.awardLevel],
    ['Study Site', draft.metadata.studySite],
  ].filter(([, val]) => !val.trim());

  const handleExport = async () => {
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
      setDoneMsg(`Exported ${fileName} — ready for WPS Office & Microsoft Word.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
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
            <h2 className="text-lg font-bold text-[#1D1819]">Metadata Sync Guard</h2>
            <p className="mt-1 text-xs text-[#655B5D]">
              Ensures Cover Page, Declaration, Acknowledgement, and Chapters match your locked metadata before creating the .docx file.
            </p>
          </div>
        </div>

        {missingMeta.length > 0 ? (
          <div className="mt-4 rounded-xl border border-[#C5A059]/50 bg-[#FBF6EB] p-3.5 text-xs text-[#543E14]">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="h-4 w-4 text-[#9B7B3C]" />
              {missingMeta.length} field(s) will export as [VERIFY: field_name]:
            </div>
            <p className="mt-1">{missingMeta.map(([label]) => label).join(', ')}</p>
            <button
              type="button"
              onClick={() => onOpenModal('metadata')}
              className="mt-2.5 min-h-[38px] rounded-lg bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white"
            >
              Fill Missing Metadata
            </button>
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> All core metadata fields are locked and synced across every section.
          </div>
        )}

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
            <div className="mt-0.5 font-mono font-semibold text-[#1D1819] tabular-nums">
              {stats.referenceCount}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="mt-5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#6D1B2A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#541420] disabled:opacity-50"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {exporting ? 'Building Word Document…' : 'Download Final Word (.docx)'}
        </button>

        {doneMsg && (
          <p className="mt-3 text-center text-xs font-medium text-emerald-700">{doneMsg}</p>
        )}
        {error && (
          <p className="mt-3 text-center text-xs text-red-700">{error}</p>
        )}
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5 text-xs leading-relaxed text-[#655B5D]">
        <h3 className="text-sm font-bold text-[#1D1819]">Export Specification (WPS Office & Microsoft Word)</h3>
        <p className="mt-2">
          A4 paper · Left 40 mm (1.5 in), Top/Right/Bottom 25 mm (1 in) · Times New Roman {settings.fontSize}pt black ·{' '}
          {settings.bodyAlignment === 'left' ? 'Left aligned' : 'Justified'} double-spaced body · Single-spaced cover, abstract & hanging-indent APA references · Unnumbered cover · Bottom-centre Roman (i, ii, iii) prelims · Arabic (1, 2, 3) main body · Dot-leader Table of Contents · No KMTC logo.
        </p>
        <p className="mt-2 text-[#1D1819]">
          Checklist status: <strong>{checklist.filter((c) => c.resolved).length}/{checklist.length}</strong> ready.
        </p>
      </div>
    </div>
  );
};
