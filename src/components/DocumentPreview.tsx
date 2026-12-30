import React from 'react';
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
import { AppSettings, DraftDocument } from '../types/kmtc';
import {
  KMTC_INSTITUTION,
  buildDynamicTOC,
  cleanReferencesList,
  getActiveChapters,
  getChapterHeading,
  getDeclarationStatement,
  getSubmissionStatement,
  syncField,
  toRoman,
} from '../lib/kmtcRules';

const COLORS = ['#6D1B2A', '#C5A059', '#3D5A6C', '#8C4A56', '#6B7B5C', '#9A7B3C'];

interface DocumentPreviewProps {
  draft: DraftDocument;
  settings: AppSettings;
  onToggleTocNumbers: () => void;
}

export const DocumentPreview: React.FC<DocumentPreviewProps> = ({
  draft,
  settings,
  onToggleTocNumbers,
}) => {
  const m = draft.metadata;
  const isProposal = m.studyType === 'Proposal';
  const alignClass = settings.bodyAlignment === 'left' ? 'text-left' : 'text-justify';
  const textSizeClass = settings.fontSize === 11 ? 'text-[11px]' : 'text-[12px]';
  const toc = buildDynamicTOC(draft);
  const { cleaned: refs } = cleanReferencesList(draft.references);
  const activeChapters = getActiveChapters(m.studyType);
  const tocBlue = settings.tocNumberColorHex || '#2B6CB0';

  let rPage = 1;
  const PageFooter = ({ label }: { label?: string }) => (
    <div className="mt-8 border-t border-stone-100 pt-2 text-center text-[11px] text-black">
      {label ?? ''}
    </div>
  );

  const pageClass = `doc-preview-page mx-auto w-full max-w-[720px] rounded-sm border border-stone-200 px-6 py-8 sm:pl-[14%] sm:pr-[9%] sm:py-10 ${textSizeClass}`;
  const displayYear = m.submissionDate.trim() || m.year || String(new Date().getFullYear());

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] px-4 py-3 text-xs text-[#543E14]">
        <span>
          A4 · L 40mm · T/R/B 25mm · TNR {settings.fontSize}pt ·{' '}
          {settings.bodyAlignment === 'left' ? 'Left' : 'Justified'} · Cover unnumbered, Prelims Roman, Main Arabic.
        </span>
        <button
          type="button"
          onClick={onToggleTocNumbers}
          className={`min-h-[34px] rounded-lg px-3 text-[11px] font-semibold transition-colors whitespace-nowrap ${
            settings.showTocPageNumbers
              ? 'bg-[#2B6CB0] text-white'
              : 'border border-stone-300 bg-white text-[#655B5D]'
          }`}
        >
          TOC Numbers: {settings.showTocPageNumbers ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Cover Page — Unnumbered, single-spaced, NO KMTC logo */}
      <div className={pageClass}>
        <div className="flex min-h-[540px] flex-col items-center justify-between py-8 text-center leading-snug">
          <h1 className="max-w-md text-[15px] font-bold uppercase tracking-wide">
            {syncField(m.exactTitle, 'exactTitle')}
          </h1>
          <div className="space-y-1.5">
            <p className="font-bold uppercase">{syncField(m.studentName, 'studentName')}</p>
            <p className="font-bold">{syncField(m.admissionNumber, 'admissionNumber')}</p>
            <p className="font-bold">
              {m.campus.trim() ? `${KMTC_INSTITUTION} — ${m.campus.trim()}` : KMTC_INSTITUTION}
            </p>
            <p>Department of {syncField(m.department, 'department')}</p>
          </div>
          <p className="max-w-md leading-relaxed">{getSubmissionStatement(m)}</p>
          <p className="font-bold">{displayYear}</p>
        </div>
        <PageFooter label="" />
      </div>

      {/* Declaration (Roman i) */}
      <div className={pageClass}>
        <h2 className="mb-6 text-center text-[13px] font-bold uppercase">DECLARATION</h2>
        <p className={`mb-6 leading-loose ${alignClass}`}>{getDeclarationStatement(m)}</p>
        <div className="space-y-1.5 leading-normal">
          <p>Signature: ____________________________ &nbsp; Date: ______________</p>
          <p className="font-bold">Name: {syncField(m.studentName, 'studentName')}</p>
          <p>Admission Number: {syncField(m.admissionNumber, 'admissionNumber')}</p>
        </div>
        <div className="mt-8 space-y-2 leading-normal">
          <p className="font-bold">Supervisors:</p>
          <p>This {m.studyType.toLowerCase()} has been submitted for review with our approval as supervisors.</p>
          <p className="pt-3">1. Signature: _________________________ &nbsp; Date: ______________</p>
          <p className="pl-4 font-bold">{syncField(m.supervisor1Name, 'supervisor1Name')}</p>
          <p className="pl-4">{syncField(m.supervisor1Dept || m.department, 'supervisor1Dept')}</p>
          <p className="pt-3">2. Signature: _________________________ &nbsp; Date: ______________</p>
          <p className="pl-4 font-bold">{syncField(m.supervisor2Name, 'supervisor2Name')}</p>
          <p className="pl-4">{syncField(m.supervisor2Dept || 'External Affiliation', 'supervisor2Dept')}</p>
        </div>
        <p className="mt-10 text-center italic">
          © Copyright, {m.year || new Date().getFullYear()}. {syncField(m.studentName, 'studentName')}. All rights reserved.
        </p>
        <PageFooter label={toRoman(rPage++)} />
      </div>

      {(!isProposal || draft.dedication.trim()) && (
        <div className={pageClass}>
          <h2 className="mb-5 text-center text-[13px] font-bold uppercase">DEDICATION</h2>
          <p className={`leading-loose ${alignClass}`}>
            {draft.dedication.trim() || '[VERIFY: dedication — max 25 words]'}
          </p>
          <PageFooter label={toRoman(rPage++)} />
        </div>
      )}

      {(!isProposal || draft.acknowledgement.trim()) && (
        <div className={pageClass}>
          <h2 className="mb-5 text-center text-[13px] font-bold uppercase">ACKNOWLEDGEMENT</h2>
          <p className={`leading-loose ${alignClass}`}>
            {draft.acknowledgement.trim() || '[VERIFY: acknowledgement — max 200 words]'}
          </p>
          <PageFooter label={toRoman(rPage++)} />
        </div>
      )}

      {/* Dynamic Table of Contents — fixed right alignment + light-blue numbers/figures */}
      <div className={pageClass}>
        <h2 className="mb-5 text-center text-[13px] font-bold uppercase">TABLE OF CONTENTS</h2>
        <table className="w-full border-collapse leading-snug">
          <tbody>
            {toc.map((entry, idx) => (
              <tr key={idx} className="border-b border-dotted border-black/25">
                <td
                  className={`py-1 ${entry.level === 2 ? 'pl-5' : 'font-bold'}`}
                  style={{ color: entry.isFigureOrTable ? tocBlue : '#000000' }}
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

      {!isProposal && (
        <div className={pageClass}>
          <h2 className="mb-4 text-center text-[13px] font-bold uppercase">LIST OF TABLES & FIGURES</h2>
          {draft.chapter4Tables.map((t) => (
            <p key={t.id} className="mb-1">
              <strong style={{ color: tocBlue }}>Table {t.number}:</strong> {t.title}
            </p>
          ))}
          {draft.chapter4Tables.filter((t) => t.chartType !== 'none').map((t) => (
            <p key={t.id + 'f'} className="mb-1">
              <strong style={{ color: tocBlue }}>Figure {t.figureNumber}:</strong> {t.figureCaption}
            </p>
          ))}
          {draft.chapter4Tables.length === 0 && <p>No tables or figures added yet.</p>}
          <PageFooter label={`${toRoman(rPage++)}–${toRoman(rPage++)}`} />
        </div>
      )}

      {/* Abstract */}
      <div className={pageClass}>
        <h2 className="mb-5 text-center text-[13px] font-bold uppercase">ABSTRACT</h2>
        <p className={`leading-normal ${alignClass}`}>
          {draft.abstract.replace(/\s*\n+\s*/g, ' ').trim() ||
            `[VERIFY: abstract — single-spaced unparagraphed block, max 350 words, ${isProposal ? 'future' : 'past'} tense]`}
        </p>
        <p className="mt-4 leading-normal">
          <strong>Key words:</strong> {draft.keywords.trim() || '[VERIFY: 3–8 keywords]'}
        </p>
        <PageFooter label={toRoman(rPage++)} />
      </div>

      {/* Main Chapters (Arabic 1, 2, 3...) */}
      {activeChapters.map((ch) => {
        const chSections = draft.sections.filter((s) => s.chapter === ch && s.content.trim());
        return (
          <div key={ch} className={pageClass}>
            <h2 className="mb-5 text-center text-[13px] font-bold uppercase">
              {getChapterHeading(ch, m.studyType)}
            </h2>
            {chSections.length === 0 && !(ch === 4 && draft.chapter4Tables.length > 0) ? (
              <p className="italic text-stone-500">
                [VERIFY: Chapter {ch} prose has not yet been entered.]
              </p>
            ) : (
              chSections.map((sec) => (
                <div key={sec.id} className="mb-5">
                  <h3 className="mb-1.5 font-bold">{sec.number} {sec.heading}</h3>
                  <p className={`whitespace-pre-wrap leading-loose ${alignClass}`}>{sec.content}</p>
                </div>
              ))
            )}

            {ch === 4 && draft.isIllustrativeDataMode && (
              <div className="mb-4 rounded-md border border-[#C5A059] bg-[#FBF6EB] px-3 py-2 text-center text-[11px] font-bold italic text-[#9B7B3C]">
                WATERMARK — ILLUSTRATIVE DRAFT DATA ONLY (REPLACE BEFORE SUBMISSION)
              </div>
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
                    <table className="w-full border-collapse border border-black text-[11px]">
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
                        <p className="mt-1 text-center italic">
                          <strong style={{ color: tocBlue }}>Figure {tbl.figureNumber}:</strong> {tbl.figureCaption}
                        </p>
                      </div>
                    )}
                    {tbl.narrative && <p className={`mt-2 leading-loose ${alignClass}`}>{tbl.narrative}</p>}
                  </div>
                );
              })}

            <PageFooter label={String(ch)} />
          </div>
        );
      })}

      {/* References */}
      <div className={pageClass}>
        <h2 className="mb-5 text-center text-[13px] font-bold uppercase">REFERENCES</h2>
        {refs.length === 0 ? (
          <p>[VERIFY: Add at least 10 verifiable alphabetical APA references.]</p>
        ) : (
          <div className="space-y-2.5 leading-snug">
            {refs.map((ref, idx) => (
              <p key={idx} className="pl-7 -indent-7">{ref}</p>
            ))}
          </div>
        )}
        <PageFooter label="Refs" />
      </div>

      {/* Map Appendix Pages (bounded max width <= ~15.2 cm) */}
      {draft.appendices.studyAreaMaps.map((mapImg, i) => (
        <div key={i} className={pageClass}>
          <h2 className="mb-4 text-center text-[13px] font-bold uppercase">
            APPENDIX {i === 0 ? 'V' : i + 5}: MAP OF THE STUDY AREA
          </h2>
          <img
            src={mapImg.dataUrl}
            alt={mapImg.fileName}
            className="mx-auto max-h-[520px] max-w-[15.2cm] w-full object-contain"
          />
          <p className="mt-2 text-center italic">
            Map of {syncField(m.studySite, 'studySite')} ({mapImg.fileName})
          </p>
          <PageFooter label="App." />
        </div>
      ))}
    </div>
  );
};
