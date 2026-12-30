import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, Trash2, Loader2, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import { Chapter4Table, DraftDocument } from '../types/kmtc';
import { uid } from '../lib/kmtcRules';
import { allocateToExactN, generateCompleteChapter4And5 } from '../lib/generators';
import { safeFetchJson } from '../lib/safeJson';
import { ModalShell } from './ModalShell';

interface Chapter4ModalProps {
  draft: DraftDocument;
  onSave: (tables: Chapter4Table[], illustrativeMode: boolean) => void;
  onGenerateCompleteCh4And5?: () => void;
  onClose: () => void;
}

const CHART_COLORS = ['#6D1B2A', '#C5A059', '#3D5A6C', '#8C4A56', '#6B7B5C', '#9A7B3C'];

export const Chapter4Modal: React.FC<Chapter4ModalProps> = ({
  draft,
  onSave,
  onGenerateCompleteCh4And5,
  onClose,
}) => {
  const [tables, setTables] = useState<Chapter4Table[]>(draft.chapter4Tables);
  const [illustrativeMode, setIllustrativeMode] = useState(draft.isIllustrativeDataMode);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const lockedN = Math.min(99, Math.max(1, Number(draft.metadata.calculatedSampleN) || 60));
  const questionnaireItemCount =
    draft.questionnaire?.sections.reduce((acc, s) => acc + s.questions.length, 0) ?? 0;

  const addTable = () => {
    const idx = tables.length + 1;
    const split = allocateToExactN(lockedN, [0.55, 0.45]);
    setTables((prev) => [
      ...prev,
      {
        id: uid('tbl'),
        number: `4.${idx}`,
        title: `Distribution of findings for variable ${idx}`,
        figureNumber: `4.${idx}`,
        figureCaption: `Chart illustrating findings for variable ${idx} (n = ${lockedN})`,
        chartType: idx % 3 === 1 ? 'bar' : idx % 3 === 2 ? 'pie' : 'line',
        variableLabel: 'Category',
        rows: [
          { id: uid('r'), category: 'Category A', frequency: split[0] },
          { id: uid('r'), category: 'Category B', frequency: split[1] },
        ],
        narrative: '',
        isIllustrative: false,
      },
    ]);
  };

  const handleGenerateLocalCh4 = () => {
    const generated = generateCompleteChapter4And5(draft);
    setTables(generated.tables);
    setIllustrativeMode(false);
    setNotice(
      `Generated ${generated.tables.length} table(s) & chart(s) derived from ${questionnaireItemCount === 20 ? 'your 20 questionnaire items' : '20 objective-aligned questionnaire items'} and locked n = ${generated.sampleN} (every table sums strictly to ${generated.sampleN} and 100.0%).`
    );
  };

  const updateTable = (id: string, patch: Partial<Chapter4Table>) => {
    setTables((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const reconcileTableToLockedN = (tbl: Chapter4Table) => {
    const weights = tbl.rows.map((r) => Math.max(1, Number(r.frequency) || 1));
    const exact = allocateToExactN(lockedN, weights);
    updateTable(tbl.id, {
      rows: tbl.rows.map((r, i) => ({ ...r, frequency: exact[i] })),
    });
    setNotice(`Reconciled Table ${tbl.number} totals to exact locked sample n = ${lockedN} (100.0%).`);
  };

  const draftNarrative = async (tbl: Chapter4Table) => {
    setLoadingId(tbl.id);
    setError('');
    try {
      const total = tbl.rows.reduce((s, r) => s + (Number(r.frequency) || 0), 0) || 1;
      const tableText = tbl.rows
        .map((r) => `${r.category}: ${r.frequency} (${(((Number(r.frequency) || 0) / total) * 100).toFixed(1)}%)`)
        .join('\n');
      const res = await safeFetchJson<{ text?: string; error?: string }>(
        '/api/generate-section',
        {
          method: 'POST',
          body: JSON.stringify({
            task: 'chapter4-narrative',
            metadata: draft.metadata,
            context: `Table ${tbl.number}: ${tbl.title}\nTotal n=${total}\n${tableText}`,
            extraInput: 'Write a concise 2–4 sentence past-tense academic interpretation citing exact frequencies and percentages.',
          }),
        },
        'Chapter4Modal.draftNarrative'
      );
      if (!res.ok || !res.data?.text) throw new Error(res.error || 'Could not draft interpretation.');
      updateTable(tbl.id, { narrative: res.data.text });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Narrative generation failed.');
    } finally {
      setLoadingId(null);
    }
  };

  const meetsMinFive = tables.length >= 5;
  const mismatchedTables = tables.filter(
    (t) => t.rows.reduce((s, r) => s + (Number(r.frequency) || 0), 0) !== lockedN
  );

  return (
    <ModalShell
      title="Chapter 4 Maker"
      subtitle={`Locked sample: n = ${lockedN} (< 100) · ${questionnaireItemCount}/20 questionnaire items · Totals reconcile to ${lockedN} (100.0%)`}
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={addTable}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#6D1B2A] px-3.5 text-sm font-semibold text-[#6D1B2A] hover:bg-[#F6ECEE]"
          >
            <Plus className="h-4 w-4" /> Add Table
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium text-[#1D1819]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(tables, illustrativeMode);
                onClose();
              }}
              className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white hover:bg-[#541420]"
            >
              Save Chapter 4
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* ONE-CLICK COMPLETE CHAPTER 4 & 5 PIPELINE */}
        <div className="space-y-3 rounded-2xl border border-[#6D1B2A]/25 bg-[#F6ECEE]/55 p-4">
          <div className="text-xs text-[#4A3B3E]">
            <strong className="text-sm text-[#1D1819]">Generate Complete Chapter 4 &amp; 5 (Pipeline Ready)</strong>
            <p className="mt-1 leading-relaxed">
              Pipeline: <strong>1. Sample size n = {lockedN} (&lt; 100)</strong> →{' '}
              <strong>2. 20 Questionnaire Items</strong> →{' '}
              <strong>3. Chapter 4 Tables/Charts &amp; Chapter 5 (5.1–5.5)</strong>. Derives tables, percentages, bar/pie/line charts, and past-tense interpretations strictly from your 20 questionnaire items (every table sums to {lockedN} and 100.0%), then writes Chapter 5 directly from those results. Every figure stays editable.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onGenerateCompleteCh4And5 && (
              <button
                type="button"
                onClick={() => {
                  onGenerateCompleteCh4And5();
                  onClose();
                }}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-4 text-xs font-bold text-white hover:bg-[#541420]"
              >
                <Sparkles className="h-4 w-4" />
                Generate Complete Chapter 4 &amp; 5
              </button>
            )}
            <button
              type="button"
              onClick={handleGenerateLocalCh4}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#6D1B2A] bg-white px-4 text-xs font-semibold text-[#6D1B2A] hover:bg-[#F6ECEE]"
            >
              Build Ch 4 Tables Only (n = {lockedN})
            </button>
          </div>
        </div>

        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            meetsMinFive && mismatchedTables.length === 0
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-stone-300 bg-[#FAF8F6] text-[#1D1819]'
          }`}
        >
          {meetsMinFive && mismatchedTables.length === 0 ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#6D1B2A]" />
          )}
          <span>
            {tables.length} table(s) &amp; graphs
            {mismatchedTables.length > 0
              ? ` · ${mismatchedTables.length} table(s) do not sum to locked n = ${lockedN}`
              : tables.length > 0
              ? ` · All totals reconcile strictly to n = ${lockedN} (100.0%)`
              : ''}
          </span>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        {tables.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 p-8 text-center">
            <p className="text-sm font-medium text-[#1D1819]">No Chapter 4 data tables yet</p>
            <p className="mt-1 text-xs text-[#655B5D]">
              Tap <strong>Generate Complete Chapter 4 & 5</strong> above for an instant dataset locked to n = {lockedN}, or add your real field tables manually below.
            </p>
          </div>
        ) : (
          tables.map((tbl) => {
            const total = tbl.rows.reduce((s, r) => s + (Number(r.frequency) || 0), 0);
            const matchesN = total === lockedN;
            const chartData = tbl.rows.map((r) => ({
              name: r.category || 'Item',
              value: Number(r.frequency) || 0,
            }));

            return (
              <div
                key={tbl.id}
                className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#6D1B2A]">
                    Table {tbl.number}
                  </span>
                  <div className="flex items-center gap-2">
                    {!matchesN && (
                      <button
                        type="button"
                        onClick={() => reconcileTableToLockedN(tbl)}
                        className="rounded-lg border border-[#6D1B2A]/40 bg-[#F6ECEE] px-2.5 py-1 text-[11px] font-semibold text-[#6D1B2A] hover:bg-[#6D1B2A] hover:text-white"
                      >
                        Sync to n={lockedN}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setTables((prev) => prev.filter((x) => x.id !== tbl.id))}
                      aria-label="Delete table"
                      className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={tbl.title}
                    onChange={(e) => updateTable(tbl.id, { title: e.target.value })}
                    placeholder="Table title (placed ABOVE table)"
                    className="min-h-[42px] rounded-xl border border-stone-300 px-3 text-sm sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={tbl.variableLabel}
                    onChange={(e) => updateTable(tbl.id, { variableLabel: e.target.value })}
                    placeholder="Column label"
                    className="min-h-[42px] rounded-xl border border-stone-300 px-3 text-xs"
                  />
                  <select
                    value={tbl.chartType}
                    onChange={(e) =>
                      updateTable(tbl.id, { chartType: e.target.value as Chapter4Table['chartType'] })
                    }
                    className="min-h-[42px] rounded-xl border border-stone-300 px-3 text-xs"
                  >
                    <option value="bar">Bar Chart</option>
                    <option value="pie">Pie Chart</option>
                    <option value="line">Line Chart</option>
                    <option value="none">Table Only (No Chart)</option>
                  </select>
                </div>

                <div className="overflow-x-auto rounded-xl border border-stone-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF8F6] text-[#655B5D]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">{tbl.variableLabel || 'Category'}</th>
                        <th className="w-24 px-3 py-2 font-semibold">Freq (n)</th>
                        <th className="w-20 px-3 py-2 text-right font-semibold">%</th>
                        <th className="w-10 px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {tbl.rows.map((r) => {
                        const pct = total > 0 ? ((Number(r.frequency) || 0) / total) * 100 : 0;
                        return (
                          <tr key={r.id}>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={r.category}
                                onChange={(e) =>
                                  updateTable(tbl.id, {
                                    rows: tbl.rows.map((row) =>
                                      row.id === r.id ? { ...row, category: e.target.value } : row
                                    ),
                                  })
                                }
                                className="w-full rounded-lg border border-stone-200 px-2 py-1.5 text-xs"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="number"
                                min={0}
                                value={r.frequency}
                                onChange={(e) =>
                                  updateTable(tbl.id, {
                                    rows: tbl.rows.map((row) =>
                                      row.id === r.id
                                        ? { ...row, frequency: Math.max(0, Number(e.target.value) || 0) }
                                        : row
                                    ),
                                  })
                                }
                                className="w-full rounded-lg border border-stone-200 px-2 py-1.5 font-mono text-xs tabular-nums"
                              />
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[#1D1819]">
                              {pct.toFixed(1)}%
                            </td>
                            <td className="px-1 py-1.5 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  updateTable(tbl.id, {
                                    rows: tbl.rows.filter((row) => row.id !== r.id),
                                  })
                                }
                                className="rounded p-1 text-stone-400 hover:text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className={`font-semibold ${matchesN ? 'bg-[#FAF8F6]' : 'bg-[#F6ECEE]'}`}>
                      <tr>
                        <td className="px-3 py-2">Total {!matchesN ? `(target n=${lockedN})` : ''}</td>
                        <td className={`px-3 py-2 font-mono tabular-nums ${matchesN ? 'text-emerald-700' : 'text-[#6D1B2A]'}`}>
                          {total}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {total > 0 ? '100.0%' : '0.0%'}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateTable(tbl.id, {
                      rows: [...tbl.rows, { id: uid('r'), category: '', frequency: 0 }],
                    })
                  }
                  className="text-xs font-semibold text-[#6D1B2A] hover:underline"
                >
                  + Add row
                </button>

                {tbl.chartType !== 'none' && total > 0 && (
                  <div className="rounded-xl border border-stone-200 bg-[#FAF8F6] p-3">
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        {tbl.chartType === 'bar' ? (
                          <BarChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD9" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                            <YAxis tick={{ fontSize: 10 }} />
                            <Tooltip />
                            <Bar dataKey="value" name="Frequency" radius={[4, 4, 0, 0]}>
                              {chartData.map((_, i) => (
                                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                              ))}
                            </Bar>
                          </BarChart>
                        ) : tbl.chartType === 'pie' ? (
                          <PieChart>
                            <Pie
                              data={chartData}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              outerRadius={68}
                              label={({ name, percent }) =>
                                `${name} ${((percent ?? 0) * 100).toFixed(1)}%`
                              }
                            >
                              {chartData.map((_, i) => (
                                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                          </PieChart>
                        ) : (
                          <LineChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD9" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                            <YAxis tick={{ fontSize: 10 }} />
                            <Tooltip />
                            <Line
                              type="monotone"
                              dataKey="value"
                              stroke="#6D1B2A"
                              strokeWidth={2.5}
                              dot={{ fill: '#C5A059', stroke: '#6D1B2A', strokeWidth: 2, r: 5 }}
                            />
                          </LineChart>
                        )}
                      </ResponsiveContainer>
                    </div>
                    <input
                      type="text"
                      value={tbl.figureCaption}
                      onChange={(e) => updateTable(tbl.id, { figureCaption: e.target.value })}
                      placeholder="Figure caption (placed BELOW chart)"
                      className="mt-2 min-h-[38px] w-full rounded-lg border border-stone-200 bg-white px-3 text-center text-xs italic"
                    />
                  </div>
                )}

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#1D1819]">Interpretation Text</span>
                    <button
                      type="button"
                      disabled={loadingId === tbl.id || total === 0}
                      onClick={() => draftNarrative(tbl)}
                      className="flex items-center gap-1 text-xs font-semibold text-[#6D1B2A] hover:underline disabled:opacity-45"
                    >
                      {loadingId === tbl.id && <Loader2 className="h-3 w-3 animate-spin" />}
                      AI Polish Interpretation
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={tbl.narrative}
                    onChange={(e) => updateTable(tbl.id, { narrative: e.target.value })}
                    placeholder="Concise interpretation reconciling with percentages above…"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    </ModalShell>
  );
};
