import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, Download, Eye, EyeOff, FileText, Loader2, PencilLine, Printer } from 'lucide-react';
import { ActiveModal, AppSettings, DraftDocument } from '../types/kmtc';
import {
  KMTC_INSTITUTION,
  buildDynamicTOC,
  cleanReferencesList,
  countWords,
  formatDepartmentLabel,
  getActiveChapters,
  getChapterHeading,
  getDeclarationStatement,
  getDefaultAcknowledgement,
  getSubmissionStatement,
  parseApaReferenceSegments,
  sanitizeAndOrderSections,
  sanitizeExportFileName,
  toRoman,
  validateDraftForExport,
} from '../lib/kmtcRules';
import { generateKmtcDocx } from '../lib/docxExport';
import { generateKmtcDocHtml } from '../lib/docExport';

const COLORS = ['#6D1B2A', '#C5A059', '#3D5A6C', '#8C4A56', '#6B7B5C', '#9A7B3C'];

interface DocumentPreviewProps {
  draft: DraftDocument;
  settings: AppSettings;
  previewMode: 'wps' | 'edit';
  onTogglePreviewMode: () => void;
  onToggleTocNumbers: () => void;
  onUpdateDraft: (updater: (prev: DraftDocument) => DraftDocument) => void;
  onRenameFile?: (name: string) => void;
  onOpenModal: (m: ActiveModal, initialTab?: string) => void;
  onExported?: (label: string) => void;
}

export const DocumentPreview: React.FC<DocumentPreviewProps> = ({
  draft,
  settings,
  previewMode,
  onTogglePreviewMode,
  onToggleTocNumbers,
  onUpdateDraft,
  onRenameFile,
  onOpenModal,
  onExported,
}) => {
  const [exporting, setExporting] = useState<'docx' | 'doc' | null>(null);
  const [exportNote, setExportNote] = useState('');
  const [showBlockers, setShowBlockers] = useState(false);

  const m = draft.metadata;
  const isProposal = m.studyType === 'Proposal';
  const alignClass = settings.bodyAlignment === 'left' ? 'text-left' : 'text-justify';
  const toc = buildDynamicTOC(draft);
  const { cleaned: refs } = cleanReferencesList(draft.references);
  const activeChapters = getActiveChapters(m.studyType);
  const cleanSections = sanitizeAndOrderSections(draft.sections, m.studyType);
  const tocBlue = settings.tocNumberColorHex || '#2B6CB0';
  const displayYear = m.submissionDate.trim() || m.year || String(new Date().getFullYear());
  const abstractWords = countWords(draft.abstract);
  const previewDocxName = sanitizeExportFileName(draft.fileName, m.exactTitle, m.studyType, 'docx');
  const exportValidation = validateDraftForExport(draft);
  const budgetTotal = draft.appendices.budgetRows.reduce(
    (sum, r) => sum + (Number(r.unitCost) || 0) * (Number(r.quantity) || 0),
    0
  );

  const renderField = (val: string | undefined | null, fallbackPrompt: string) => {
    const cleaned = (val ?? '').trim();
    if (cleaned) return cleaned;
    return (
      <span className="italic text-[#6D1B2A] underline decoration-dotted no-print-muted">
        {fallbackPrompt}
      </span>
    );
  };

  const triggerDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const ensureValidBeforeExport = (): boolean => {
    if (!exportValidation.valid) {
      setShowBlockers(true);
      setExportNote(`Export blocked: fix ${exportValidation.blockers.length} item(s) listed below.`);
      return false;
    }
    setShowBlockers(false);
    return true;
  };

  const handleExportDocx = async () => {
    if (!ensureValidBeforeExport()) return;
    setExporting('docx');
    setExportNote('');
    try {
      const { blob, fileName } = await generateKmtcDocx(draft, settings);
      triggerDownload(blob, fileName);
      onExported?.(`Exported ${fileName}`);
      setExportNote(`Downloaded ${fileName}`);
    } catch (err) {
      setExportNote(err instanceof Error ? err.message : 'DOCX export failed.');
    } finally {
      setExporting(null);
    }
  };

  const handleExportDoc = () => {
    if (!ensureValidBeforeExport()) return;
    setExporting('doc');
    setExportNote('');
    try {
      const { blob, fileName } = generateKmtcDocHtml(draft, settings);
      triggerDownload(blob, fileName);
      onExported?.(`Exported ${fileName}`);
      setExportNote(`Downloaded ${fileName} (WPS / Word editable)`);
    } catch (err) {
      setExportNote(err instanceof Error ? err.message : 'DOC export failed.');
    } finally {
      setExporting(null);
    }
  };

  const handlePrintPdf = () => {
    if (!ensureValidBeforeExport()) return;
    const prevTitle = document.title;
    const pdfBaseName = previewDocxName.replace(/\.docx$/i, '');
    const runPrint = () => {
      document.title = pdfBaseName;
      window.print();
      window.setTimeout(() => {
        document.title = prevTitle;
      }, 600);
    };
    if (previewMode !== 'wps') {
      onTogglePreviewMode();
      window.setTimeout(runPrint, 250);
    } else {
      runPrint();
    }
  };

  let rPage = 1;
  const PageFooter = ({ label }: { label?: string }) => (
    <div className="mt-10 border-t border-stone-100 pt-3 text-center text-[11px] font-normal text-black">
      {label ?? ''}
    </div>
  );

  const sheetClass = `wps-sheet mx-auto w-full max-w-[794px] rounded-sm border border-stone-300/80 text-[12pt] leading-relaxed`;

  return (
    <div className="wps-scroll-container space-y-5 pb-10">
      {/* Sticky Preview Toolbar with Eye Icon Toggle + Export Buttons */}
      <div className="no-print sticky top-14 z-20 rounded-2xl border border-[#C5A059]/45 bg-white/95 p-3 shadow-sm backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePreviewMode}
              className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${
                previewMode === 'wps'
                  ? 'bg-[#6D1B2A] text-white'
                  : 'border border-[#6D1B2A] bg-[#F6ECEE] text-[#6D1B2A]'
              }`}
            >
              {previewMode === 'wps' ? (
                <>
                  <Eye className="h-4 w-4" /> WPS Sheet View
                </>
              ) : (
                <>
                  <EyeOff className="h-4 w-4" /> Compact / Edit View
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleTocNumbers}
              className={`min-h-[40px] rounded-xl px-3 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                settings.showTocPageNumbers
                  ? 'bg-[#2B6CB0] text-white'
                  : 'border border-stone-300 bg-white text-[#655B5D]'
              }`}
            >
              TOC #: {settings.showTocPageNumbers ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleExportDoc}
              className="flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 text-[11px] font-semibold text-[#1D1819] hover:bg-stone-50 disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5 text-[#6D1B2A]" />
              .doc
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleExportDocx}
              className="flex min-h-[38px] items-center gap-1 rounded-lg bg-[#6D1B2A] px-2.5 text-[11px] font-semibold text-white hover:bg-[#541420] disabled:opacity-50"
            >
              {exporting === 'docx' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              .docx
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="flex min-h-[38px] items-center gap-1 rounded-lg border border-[#C5A059] bg-[#FBF6EB] px-2.5 text-[11px] font-semibold text-[#543E14]"
            >
              <Printer className="h-3.5 w-3.5" />
              PDF
            </button>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2.5">
          <label className="flex min-w-[200px] flex-1 items-center gap-2 text-[11px] font-semibold text-[#655B5D]">
            <span className="shrink-0 whitespace-nowrap">Rename Document:</span>
            <input
              type="text"
              value={draft.fileName}
              onChange={(e) => {
                const next = e.target.value;
                if (onRenameFile) onRenameFile(next);
                else
                  onUpdateDraft((prev) => ({
                    ...prev,
                    fileName: next,
                    updatedAt: new Date().toISOString(),
                  }));
              }}
              placeholder="e.g., Mary_Wanjiru_KMTC_Proposal"
              className="min-h-[34px] w-full rounded-lg border border-stone-300 bg-[#FAF8F6] px-2.5 text-xs font-normal text-[#1D1819] focus:border-[#6D1B2A] focus:bg-white focus:outline-none"
            />
          </label>
          <span className="text-[10px] font-mono text-[#655B5D] truncate max-w-[220px]" title={previewDocxName}>
            → {previewDocxName}
          </span>
        </div>

        <p className="mt-2 text-[11px] text-[#655B5D]">
          {previewMode === 'wps'
            ? 'A4 continuous sheets · Times New Roman 12pt · Left 1.5 in / Others 1 in · Prelims Roman (i, ii, iii) · Chapters Arabic (1, 2, 3) · Single-spaced Abstract.'
            : 'Compact / Edit View — tap any box below to edit your live draft directly, then tap the Eye button for WPS Sheet View.'}
        </p>
        {exportNote && (
          <p className={`mt-1 text-[11px] font-semibold ${exportValidation.valid ? 'text-emerald-700' : 'text-red-700'}`}>
            {exportNote}
          </p>
        )}
        {showBlockers && !exportValidation.valid && (
          <div className="mt-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-bold">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 text-red-700" />
                Export Blocked ({exportValidation.blockers.length} issue{exportValidation.blockers.length > 1 ? 's' : ''})
              </span>
              <button
                type="button"
                onClick={() => setShowBlockers(false)}
                className="text-[11px] font-semibold text-red-700 underline"
              >
                Hide
              </button>
            </div>
            <ul className="space-y-1">
              {exportValidation.blockers.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span><strong>{b.label}:</strong> {b.detail}</span>
                  {b.actionModal && (
                    <button
                      type="button"
                      onClick={() => onOpenModal(b.actionModal!, b.actionTab)}
                      className="rounded-md bg-[#6D1B2A] px-2 py-0.5 text-[10px] font-semibold text-white"
                    >
                      Fix
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* ============ COMPACT / EDIT VIEW ============ */}
      {previewMode === 'edit' ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#1D1819]">
                <PencilLine className="h-4 w-4 text-[#6D1B2A]" /> Cover & Key Details
              </h2>
              <button
                type="button"
                onClick={() => onOpenModal('metadata')}
                className="text-xs font-semibold text-[#6D1B2A] hover:underline"
              >
                Full Metadata →
              </button>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#655B5D]">Exact Research Title</span>
              <textarea
                rows={2}
                value={draft.metadata.exactTitle}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    metadata: { ...prev.metadata, exactTitle: e.target.value },
                    updatedAt: new Date().toISOString(),
                  }))
                }
                placeholder="Enter your 15–20 word research title or choose from Title Bank…"
                className="w-full rounded-xl border border-stone-300 p-2.5 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs text-[#655B5D]">
              <div className="rounded-xl bg-[#FAF8F6] p-2.5">
                <strong className="text-[#1D1819]">Student:</strong> {m.studentName || 'Not set'}
              </div>
              <div className="rounded-xl bg-[#FAF8F6] p-2.5">
                <strong className="text-[#1D1819]">Admission No.:</strong> {m.admissionNumber || 'Not set'}
              </div>
              <div className="rounded-xl bg-[#FAF8F6] p-2.5">
                <strong className="text-[#1D1819]">Department:</strong> {m.department.trim() ? formatDepartmentLabel(m.department) : 'Not set'}
              </div>
              <div className="rounded-xl bg-[#FAF8F6] p-2.5">
                <strong className="text-[#1D1819]">Study Site:</strong> {m.studySite || 'Not set'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#1D1819]">Abstract (Single-Spaced Block)</span>
              <span className={`font-mono text-xs ${abstractWords > 350 ? 'text-red-700 font-bold' : 'text-[#655B5D]'}`}>
                {abstractWords}/350 words
              </span>
            </div>
            <textarea
              rows={5}
              value={draft.abstract}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  abstract: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              placeholder="Write your single unparagraphed abstract (≤350 words)…"
              className="w-full rounded-xl border border-stone-300 p-3 font-serif text-xs leading-relaxed"
            />
            <input
              type="text"
              value={draft.keywords}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  keywords: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              placeholder="Key words (3–8 keywords, comma-separated)"
              className="min-h-[40px] w-full rounded-xl border border-stone-300 px-3 text-xs"
            />
          </div>

          {activeChapters.map((ch) => {
            const chSecs = cleanSections.filter((s) => s.chapter === ch);
            return (
              <div key={ch} className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#6D1B2A]">
                  {getChapterHeading(ch, m.studyType)}
                </h3>
                {chSecs.map((sec) => (
                  <label key={sec.id} className="block">
                    <span className="mb-1 flex items-center justify-between text-xs font-semibold text-[#1D1819]">
                      <span>{sec.number} {sec.heading}</span>
                      <span className="font-mono text-[11px] text-[#655B5D]">
                        {countWords(sec.content)}w
                      </span>
                    </span>
                    <textarea
                      rows={Math.max(2, Math.min(8, Math.ceil(sec.content.length / 180)))}
                      value={sec.content}
                      onChange={(e) => {
                        const val = e.target.value;
                        onUpdateDraft((prev) => ({
                          ...prev,
                          sections: prev.sections.map((s) =>
                            s.id === sec.id ? { ...s, content: val } : s
                          ),
                          updatedAt: new Date().toISOString(),
                        }));
                      }}
                      placeholder={`Enter prose for ${sec.heading}…`}
                      className="w-full rounded-xl border border-stone-200 bg-[#FAF8F6] p-2.5 text-xs leading-relaxed focus:bg-white focus:border-[#6D1B2A] focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            );
          })}

          <div className="rounded-2xl border border-stone-200 bg-white p-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#1D1819]">APA References ({refs.length}/10)</h3>
              <p className="text-xs text-[#655B5D]">Strictly max 10 · single-spaced · A–Z · italics & hanging indent</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenModal('references')}
              className="min-h-[40px] rounded-xl bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white"
            >
              Edit Refs
            </button>
          </div>
        </div>
      ) : (
        /* ============ WPS SHEET VIEW (Continuous A4 Scrolling Sheets) ============ */
        <div className="space-y-6 rounded-2xl bg-[#E8E4DE] p-2.5 sm:p-6">
          {/* Cover Page — Unnumbered, single-spaced, NO KMTC logo */}
          <div className={sheetClass}>
            <div className="flex min-h-[480px] sm:min-h-[680px] flex-col items-center justify-between py-6 text-center leading-snug">
              <h1 className="max-w-lg text-[14pt] font-bold uppercase tracking-wide">
                {renderField(m.exactTitle, 'Add your study title via Title Bank or Edit Details')}
              </h1>
              <div className="space-y-2 text-[12pt]">
                <p className="font-bold uppercase">
                  {renderField(m.studentName, 'Student full name')}
                </p>
                <p className="font-bold">
                  {renderField(m.admissionNumber, 'Admission / registration number')}
                </p>
                <p className="pt-2 font-bold">
                  {m.campus.trim() ? `${KMTC_INSTITUTION} — ${m.campus.trim()}` : KMTC_INSTITUTION}
                </p>
                <p>
                  {m.department.trim()
                    ? formatDepartmentLabel(m.department)
                    : renderField('', 'Department of [Your Department]')}
                </p>
              </div>
              <p className="max-w-md leading-normal text-[12pt]">
                {m.awardLevel.trim() && m.programmeFullName.trim()
                  ? getSubmissionStatement(m)
                  : `A research ${m.studyType.toLowerCase()} submitted to ${KMTC_INSTITUTION} in partial fulfilment of the requirements for the award of your programme.`}
              </p>
              <p className="font-bold text-[12pt]">{displayYear}</p>
            </div>
            <PageFooter label="" />
          </div>

          {/* Declaration (Roman i) */}
          <div className={sheetClass}>
            <h2 className="mb-6 text-center text-[13pt] font-bold uppercase">DECLARATION</h2>
            <p className={`mb-6 leading-[2] ${alignClass}`}>
              {m.awardLevel.trim()
                ? getDeclarationStatement(m)
                : `This ${m.studyType.toLowerCase()} is my original work and has not been presented for an award in any other institution.`}
            </p>
            <div className="space-y-1.5 leading-normal">
              <p>Signature: ___________________________ &nbsp; Date: _____________</p>
              <p className="font-bold">Name: {renderField(m.studentName, 'Student full name')}</p>
              <p>Admission Number: {renderField(m.admissionNumber, 'Admission number')}</p>
            </div>
            <div className="mt-8 space-y-2 leading-normal">
              <p className="font-bold">Supervisors:</p>
              <p>This {m.studyType.toLowerCase()} has been submitted for review with our approval as supervisors.</p>
              <p className="pt-3">1. Signature: _______________________ &nbsp; Date: _____________</p>
              <p className="pl-4 font-bold">{renderField(m.supervisor1Name, 'Lead supervisor name')}</p>
              <p className="pl-4">{renderField(m.supervisor1Dept || m.department, 'Department')}</p>
              <p className="pt-3">2. Signature: _______________________ &nbsp; Date: _____________</p>
              <p className="pl-4 font-bold">{renderField(m.supervisor2Name, 'Second supervisor name')}</p>
              <p className="pl-4">{m.supervisor2Dept.trim() || 'External Affiliation'}</p>
            </div>
            <PageFooter label={toRoman(rPage++)} />
          </div>

          {(!isProposal || draft.dedication.trim()) && (
            <div className={sheetClass}>
              <h2 className="mb-5 text-center text-[13pt] font-bold uppercase">DEDICATION</h2>
              <p className={`leading-[2] ${alignClass}`}>
                {draft.dedication.trim() || (
                  <button
                    type="button"
                    onClick={() => onOpenModal('dissertation-mode')}
                    className="no-print text-xs font-sans text-[#6D1B2A] underline"
                  >
                    Tap to add dedication (max 25 words)
                  </button>
                )}
              </p>
              <PageFooter label={toRoman(rPage++)} />
            </div>
          )}

          {/* Acknowledgement — ONE short paragraph thanking ONLY the college/campus */}
          <div className={sheetClass}>
            <h2 className="mb-5 text-center text-[13pt] font-bold uppercase">ACKNOWLEDGEMENT</h2>
            <p className={`leading-[2] ${alignClass}`}>
              {draft.acknowledgement.trim() || getDefaultAcknowledgement(m)}
            </p>
            <PageFooter label={toRoman(rPage++)} />
          </div>

          {/* Table of Contents */}
          <div className={sheetClass}>
            <h2 className="mb-5 text-center text-[13pt] font-bold uppercase">TABLE OF CONTENTS</h2>
            <table className="w-full border-collapse leading-snug text-[11pt]">
              <tbody>
                {toc.map((entry, idx) => (
                  <tr key={idx} className="border-b border-dotted border-black/30">
                    <td
                      className={`py-1 ${entry.level === 2 ? 'pl-5' : 'font-bold'}`}
                      style={{ color: tocBlue }}
                    >
                      {entry.label}
                    </td>
                    <td
                      className={`w-12 py-1 text-right tabular-nums ${entry.level === 1 ? 'font-bold' : ''}`}
                      style={{ color: tocBlue }}
                    >
                      {settings.showTocPageNumbers ? entry.pageLabel : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PageFooter label={toRoman(rPage++)} />
          </div>

          {/* List of Tables (separate Roman page) */}
          {(!isProposal || draft.chapter4Tables.length > 0) && (
            <div className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">LIST OF TABLES</h2>
              {draft.chapter4Tables.map((t) => (
                <p key={t.id} className="mb-1.5 text-[11pt]" style={{ color: tocBlue }}>
                  <strong>Table {t.number}:</strong> {t.title}
                </p>
              ))}
              {draft.chapter4Tables.length === 0 && (
                <p className="text-xs italic text-stone-500">No tables added yet.</p>
              )}
              <PageFooter label={toRoman(rPage++)} />
            </div>
          )}

          {/* List of Figures (separate Roman page) */}
          {(!isProposal || draft.chapter4Tables.some((t) => t.chartType !== 'none')) && (
            <div className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">LIST OF FIGURES</h2>
              {draft.chapter4Tables
                .filter((t) => t.chartType !== 'none')
                .map((t) => (
                  <p key={t.id + 'f'} className="mb-1.5 text-[11pt]" style={{ color: tocBlue }}>
                    <strong>Figure {t.figureNumber}:</strong> {t.figureCaption}
                  </p>
                ))}
              {!draft.chapter4Tables.some((t) => t.chartType !== 'none') && (
                <p className="text-xs italic text-stone-500">No figures added yet.</p>
              )}
              <PageFooter label={toRoman(rPage++)} />
            </div>
          )}

          {/* Abbreviations, Acronyms and Symbols */}
          {draft.abbreviations.some((a) => a.term.trim()) && (
            <div className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">
                ABBREVIATIONS, ACRONYMS AND SYMBOLS
              </h2>
              <div className="space-y-1.5 text-[11pt]">
                {[...draft.abbreviations]
                  .filter((a) => a.term.trim())
                  .sort((a, b) => a.term.localeCompare(b.term))
                  .map((a) => (
                    <p key={a.id}>
                      <strong>{a.term}</strong> — {a.meaning}
                    </p>
                  ))}
              </div>
              <PageFooter label={toRoman(rPage++)} />
            </div>
          )}

          {/* Definition of Operational Terms */}
          {draft.definitions.some((d) => d.term.trim()) && (
            <div className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">
                DEFINITION OF TERMS
              </h2>
              <div className="space-y-2 text-[11pt] leading-[1.6]">
                {draft.definitions
                  .filter((d) => d.term.trim())
                  .map((d) => (
                    <p key={d.id}>
                      <strong>{d.term}:</strong> {d.definition}
                    </p>
                  ))}
              </div>
              <PageFooter label={toRoman(rPage++)} />
            </div>
          )}

          {/* Abstract — Single-spaced unparagraphed block, <= 350 words */}
          <div className={sheetClass}>
            <h2 className="mb-5 text-center text-[13pt] font-bold uppercase">ABSTRACT</h2>
            <p className={`leading-[1.15] ${alignClass}`}>
              {draft.abstract.replace(/\s*\n+\s*/g, ' ').trim() || (
                <button
                  type="button"
                  onClick={onTogglePreviewMode}
                  className="no-print text-xs font-sans text-[#6D1B2A] underline"
                >
                  Switch to Edit View to add your single-spaced abstract (max 350 words)
                </button>
              )}
            </p>
            <p className="mt-5 leading-[1.15]">
              <strong>Key words:</strong> {renderField(draft.keywords, '3–8 keywords')}
            </p>
            {abstractWords > 350 && (
              <p className="no-print mt-3 text-xs font-sans font-semibold text-red-700">
                Abstract is {abstractWords} words — KMTC guideline maximum is 350 words.
              </p>
            )}
            <PageFooter label={toRoman(rPage++)} />
          </div>

          {/* Main Chapters (Arabic 1, 2, 3...) */}
          {activeChapters.map((ch) => {
            const chSections = cleanSections.filter((s) => s.chapter === ch && s.content.trim());
            return (
              <div key={ch} className={sheetClass}>
                <h2 className="mb-5 text-center text-[13pt] font-bold uppercase">
                  {getChapterHeading(ch, m.studyType)}
                </h2>
                {chSections.length === 0 && !(ch === 4 && draft.chapter4Tables.length > 0) ? (
                  <p className="text-center font-sans text-xs italic text-stone-500">
                    Chapter {ch} has no content yet.{' '}
                    <button
                      type="button"
                      onClick={() => onOpenModal('chapter-builder')}
                      className="no-print font-semibold text-[#6D1B2A] underline"
                    >
                      Open Chapter Builder
                    </button>
                  </p>
                ) : (
                  chSections.map((sec) => (
                    <div key={sec.id} className="mb-5">
                      <h3 className="mb-1.5 text-[12pt] font-bold">{sec.number} {sec.heading}</h3>
                      <p className={`whitespace-pre-wrap leading-[2] ${alignClass}`}>{sec.content}</p>
                    </div>
                  ))
                )}

                {ch === 4 &&
                  draft.chapter4Tables.map((tbl) => {
                    const total = tbl.rows.reduce((s, r) => s + (Number(r.frequency) || 0), 0) || 1;
                    const chartData = tbl.rows.map((r) => ({
                      name: r.category,
                      value: Number(r.frequency) || 0,
                    }));
                    return (
                      <div key={tbl.id} className="my-6">
                        <p className="mb-1.5 font-bold">
                          <span style={{ color: tocBlue }}>Table {tbl.number}:</span> {tbl.title}
                        </p>
                        <table className="w-full border-collapse border border-black text-[10.5pt]">
                          <thead>
                            <tr className="bg-stone-100">
                              <th className="border border-black px-2 py-1 text-left">{tbl.variableLabel}</th>
                              <th className="border border-black px-2 py-1 text-right">Frequency (n)</th>
                              <th className="border border-black px-2 py-1 text-right">%</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tbl.rows.map((r) => (
                              <tr key={r.id}>
                                <td className="border border-black px-2 py-1">{r.category}</td>
                                <td className="border border-black px-2 py-1 text-right tabular-nums">{r.frequency}</td>
                                <td className="border border-black px-2 py-1 text-right tabular-nums">
                                  {(((Number(r.frequency) || 0) / total) * 100).toFixed(1)}%
                                </td>
                              </tr>
                            ))}
                            <tr className="font-bold">
                              <td className="border border-black px-2 py-1">Total</td>
                              <td className="border border-black px-2 py-1 text-right tabular-nums">{total}</td>
                              <td className="border border-black px-2 py-1 text-right tabular-nums">100.0%</td>
                            </tr>
                          </tbody>
                        </table>
                        {tbl.chartType !== 'none' && total > 0 && (
                          <div className="mt-4">
                            <div className="h-44 w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                {tbl.chartType === 'bar' ? (
                                  <BarChart data={chartData}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                                    <YAxis tick={{ fontSize: 10 }} />
                                    <Tooltip />
                                    <Bar dataKey="value">
                                      {chartData.map((_, i) => (
                                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                                      ))}
                                    </Bar>
                                  </BarChart>
                                ) : tbl.chartType === 'pie' ? (
                                  <PieChart>
                                    <Pie data={chartData} dataKey="value" nameKey="name" outerRadius={62}>
                                      {chartData.map((_, i) => (
                                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                                      ))}
                                    </Pie>
                                    <Tooltip />
                                  </PieChart>
                                ) : (
                                  <LineChart data={chartData}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                                    <YAxis tick={{ fontSize: 10 }} />
                                    <Tooltip />
                                    <Line dataKey="value" stroke="#6D1B2A" strokeWidth={2} />
                                  </LineChart>
                                )}
                              </ResponsiveContainer>
                            </div>
                            <p className="mt-1 text-center text-[11pt] italic">
                              <strong style={{ color: tocBlue }}>Figure {tbl.figureNumber}:</strong> {tbl.figureCaption}
                            </p>
                          </div>
                        )}
                        {tbl.narrative && <p className={`mt-2 leading-[2] ${alignClass}`}>{tbl.narrative}</p>}
                      </div>
                    );
                  })}

                <PageFooter label={String(ch)} />
              </div>
            );
          })}

          {/* References — single-spaced, hanging indent */}
          <div className={sheetClass}>
            <h2 className="mb-5 text-center text-[13pt] font-bold uppercase">REFERENCES</h2>
            {refs.length === 0 ? (
              <p className="text-center font-sans text-xs italic text-stone-500">
                No references entered yet.{' '}
                <button
                  type="button"
                  onClick={() => onOpenModal('references')}
                  className="no-print font-semibold text-[#6D1B2A] underline"
                >
                  Add APA References
                </button>
              </p>
            ) : (
              <div className="space-y-2.5 leading-[1.15]">
                {refs.map((ref, idx) => (
                  <p key={idx} className="pl-7 -indent-7">
                    {parseApaReferenceSegments(ref).map((seg, si) =>
                      seg.italics ? <em key={si}>{seg.text}</em> : <React.Fragment key={si}>{seg.text}</React.Fragment>
                    )}
                  </p>
                ))}
              </div>
            )}
            <PageFooter label="Refs" />
          </div>

          {/* Appendix I: Work Plan */}
          <div className={sheetClass}>
            <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">
              {draft.appendices.workPlanTitle}
            </h2>
            <table className="w-full border-collapse border border-black text-[10pt]">
              <thead>
                <tr className="bg-stone-100">
                  <th className="border border-black px-2 py-1 text-left">Activity</th>
                  {draft.appendices.workPlanColumns.map((col, idx) => (
                    <th key={idx} className="border border-black px-1 py-1 text-center">
                      {col.replace('Month ', 'M')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {draft.appendices.workPlanRows.map((row) => (
                  <tr key={row.id}>
                    <td className="border border-black px-2 py-1">{row.activity}</td>
                    {draft.appendices.workPlanColumns.map((_, ci) => (
                      <td key={ci} className="border border-black px-1 py-1 text-center font-bold">
                        {row.months[ci] ? '■' : ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {draft.appendices.workPlanNotes?.trim() && (
              <p className="mt-3 text-[11pt] leading-normal">
                <strong>Timeline Notes:</strong> {draft.appendices.workPlanNotes}
              </p>
            )}
            <PageFooter label="App. I" />
          </div>

          {/* Appendix II: Estimated Budget */}
          {draft.appendices.budgetRows.length > 0 && (
            <div className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">
                {draft.appendices.budgetTitle || 'APPENDIX II: ESTIMATED BUDGET'}
              </h2>
              <table className="w-full border-collapse border border-black text-[10.5pt]">
                <thead>
                  <tr className="bg-stone-100">
                    <th className="border border-black px-2 py-1 text-left">Item</th>
                    <th className="border border-black px-2 py-1 text-right">Unit (KES)</th>
                    <th className="border border-black px-2 py-1 text-right">Qty</th>
                    <th className="border border-black px-2 py-1 text-right">Total (KES)</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.appendices.budgetRows.map((r) => (
                    <tr key={r.id}>
                      <td className="border border-black px-2 py-1">{r.item}</td>
                      <td className="border border-black px-2 py-1 text-right tabular-nums">
                        {(Number(r.unitCost) || 0).toLocaleString()}
                      </td>
                      <td className="border border-black px-2 py-1 text-right tabular-nums">
                        {Number(r.quantity) || 0}
                      </td>
                      <td className="border border-black px-2 py-1 text-right tabular-nums">
                        {((Number(r.unitCost) || 0) * (Number(r.quantity) || 0)).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td colSpan={3} className="border border-black px-2 py-1 text-right">
                      Grand Total (KES)
                    </td>
                    <td className="border border-black px-2 py-1 text-right tabular-nums">
                      {budgetTotal.toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
              <PageFooter label="App. II" />
            </div>
          )}

          {/* Appendix III: Participant Information Sheet */}
          {draft.appendices.participantInfoSheet.trim() && (
            <div className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">
                APPENDIX III: PARTICIPANT INFORMATION SHEET
              </h2>
              <div className={`space-y-2.5 whitespace-pre-wrap leading-[1.8] ${alignClass}`}>
                {draft.appendices.participantInfoSheet.trim()}
              </div>
              <PageFooter label="App. III" />
            </div>
          )}

          {/* Appendix IV: Informed Consent Form */}
          {draft.appendices.consentForm.trim() && (
            <div className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">
                APPENDIX IV: INFORMED CONSENT FORM
              </h2>
              <div className={`space-y-2.5 whitespace-pre-wrap leading-[1.8] ${alignClass}`}>
                {draft.appendices.consentForm.trim()}
              </div>
              <PageFooter label="App. IV" />
            </div>
          )}

          {/* Appendix V: Data Collection Tool (All 20 Questionnaire Items rendered immediately) */}
          {draft.questionnaire && draft.questionnaire.sections.length > 0 && (
            <div className={sheetClass}>
              <h2 className="mb-3 text-center text-[13pt] font-bold uppercase">
                APPENDIX V: DATA COLLECTION TOOL (QUESTIONNAIRE)
              </h2>
              <p className="mb-1 font-bold">{draft.questionnaire.title}</p>
              {draft.metadata.calculatedSampleN.trim() && (
                <p className="mb-2 text-[11pt] italic" style={{ color: tocBlue }}>
                  Locked Target Sample Size: n = {draft.metadata.calculatedSampleN}
                  {draft.metadata.targetPopulationN.trim() ? ` (from N = ${draft.metadata.targetPopulationN})` : ''}
                  {draft.metadata.sampleSizeFormula ? ` — ${draft.metadata.sampleSizeFormula}` : ''}
                </p>
              )}
              {draft.questionnaire.instructions && (
                <p className="mb-3 text-[11pt] italic">{draft.questionnaire.instructions}</p>
              )}
              <div className="space-y-4 text-[11pt]">
                {draft.questionnaire.sections.map((sec, si) => (
                  <div key={`${sec.code}-${si}`}>
                    <h3 className="mb-1.5 font-bold">Section {sec.code}: {sec.title}</h3>
                    <div className="space-y-2">
                      {sec.questions.map((q, qi) => (
                        <div key={q.id}>
                          <p className="font-semibold">{qi + 1}. {q.text}</p>
                          <div className="mt-0.5 pl-4 space-y-0.5">
                            {q.options.map((opt, oi) => (
                              <p key={oi}>[ &nbsp; ] {opt}</p>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <PageFooter label="App. V" />
            </div>
          )}

          {/* Appendix VI: Study Area Maps (bounded <= 15.2 cm, eager rendering) */}
          {draft.appendices.studyAreaMaps.map((mapImg, i) => (
            <div key={`map-${i}`} className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">
                {draft.appendices.studyAreaMaps.length > 1
                  ? `APPENDIX VI (${i + 1}): MAP OF THE STUDY AREA`
                  : 'APPENDIX VI: MAP OF THE STUDY AREA'}
              </h2>
              <img
                src={mapImg.dataUrl}
                alt={mapImg.fileName}
                loading="eager"
                decoding="sync"
                className="mx-auto max-h-[520px] max-w-[15.2cm] w-full object-contain"
              />
              <p className="mt-2 text-center text-[11pt] italic">
                Map of {m.studySite.trim() || 'Study Site'} ({mapImg.fileName})
              </p>
              <PageFooter label="App. VI" />
            </div>
          ))}

          {/* Appendix VII: Approval / Authorization Letters (eager rendering) */}
          {draft.appendices.approvalLetters.map((letter, i) => (
            <div key={`letter-${i}`} className={sheetClass}>
              <h2 className="mb-4 text-center text-[13pt] font-bold uppercase">
                {draft.appendices.approvalLetters.length > 1
                  ? `APPENDIX VII (${i + 1}): APPROVAL / AUTHORIZATION LETTER`
                  : 'APPENDIX VII: APPROVAL / AUTHORIZATION LETTER'}
              </h2>
              <img
                src={letter.dataUrl}
                alt={letter.fileName}
                loading="eager"
                decoding="sync"
                className="mx-auto max-h-[600px] max-w-[15.2cm] w-full object-contain"
              />
              <p className="mt-2 text-center text-[11pt] italic">{letter.fileName}</p>
              <PageFooter label="App. VII" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
