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
import { Plus, Trash2, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Chapter4Table, DraftDocument } from '../types/kmtc';
import { uid } from '../lib/kmtcRules';
import { safeFetchJson } from '../lib/safeJson';
import { ModalShell } from './ModalShell';

interface Chapter4ModalProps {
  draft: DraftDocument;
  onSave: (tables: Chapter4Table[], illustrativeMode: boolean) => void;
  onClose: () => void;
}

const CHART_COLORS = ['#6D1B2A', '#C5A059', '#3D5A6C', '#8C4A56', '#6B7B5C', '#9A7B3C'];

function buildFiveIllustrativeTables(sampleN: number): Chapter4Table[] {
  const n = Math.max(sampleN || 60, 10);
  const split = (weights: number[]) => {
    const raw = weights.map((w) => Math.floor(w * n));
    let rem = n - raw.reduce((a, b) => a + b, 0);
    for (let i = 0; i < rem; i++) raw[i % raw.length] += 1;
    return raw;
  };

  const s1 = split([0.32, 0.42, 0.26]);
  const s2 = split([0.58, 0.42]);
  const s3 = split([0.18, 0.34, 0.30, 0.18]);
  const s4 = split([0.24, 0.46, 0.20, 0.10]);
  const s5 = split([0.65, 0.22, 0.13]);

  return [
    {
      id: uid('tbl'),
      number: '4.1',
      title: 'Distribution of respondents by age bracket',
      figureNumber: '4.1',
      figureCaption: 'Age distribution of study participants (Illustrative Draft — replace with field data)',
      chartType: 'bar',
      variableLabel: 'Age group',
      rows: [
        { id: uid('r'), category: '18–29 years', frequency: s1[0] },
        { id: uid('r'), category: '30–44 years', frequency: s1[1] },
        { id: uid('r'), category: '45 years & above', frequency: s1[2] },
      ],
      narrative: `Illustrative draft table matching locked sample n = ${n}. Replace with actual coded field data before submission.`,
      isIllustrative: true,
    },
    {
      id: uid('tbl'),
      number: '4.2',
      title: 'Distribution of respondents by sex',
      figureNumber: '4.2',
      figureCaption: 'Proportion of participants by sex (Illustrative Draft — replace with field data)',
      chartType: 'pie',
      variableLabel: 'Sex',
      rows: [
        { id: uid('r'), category: 'Female', frequency: s2[0] },
        { id: uid('r'), category: 'Male', frequency: s2[1] },
      ],
      narrative: `Illustrative draft breakdown reconciling to n = ${n} (100.0%). Replace with actual field counts.`,
      isIllustrative: true,
    },
    {
      id: uid('tbl'),
      number: '4.3',
      title: 'Respondent rating for Objective 1 indicator',
      figureNumber: '4.3',
      figureCaption: 'Trend across Objective 1 response categories (Illustrative Draft)',
      chartType: 'line',
      variableLabel: 'Rating level',
      rows: [
        { id: uid('r'), category: 'Low', frequency: s3[0] },
        { id: uid('r'), category: 'Moderate', frequency: s3[1] },
        { id: uid('r'), category: 'High', frequency: s3[2] },
        { id: uid('r'), category: 'Very High', frequency: s3[3] },
      ],
      narrative: `Illustrative draft distribution aligned to locked n = ${n}. Must align with Abstract, Conclusions, and Recommendations after real data entry.`,
      isIllustrative: true,
    },
    {
      id: uid('tbl'),
      number: '4.4',
      title: 'Frequency of key barrier / factor reported (Objective 2)',
      figureNumber: '4.4',
      figureCaption: 'Key factors identified by respondents (Illustrative Draft)',
      chartType: 'bar',
      variableLabel: 'Reported factor',
      rows: [
        { id: uid('r'), category: 'Resource gap', frequency: s4[0] },
        { id: uid('r'), category: 'Knowledge / awareness', frequency: s4[1] },
        { id: uid('r'), category: 'Access / distance', frequency: s4[2] },
        { id: uid('r'), category: 'Other factors', frequency: s4[3] },
      ],
      narrative: `Illustrative draft findings summing to n = ${n} (100.0%). Replace with actual survey tallies.`,
      isIllustrative: true,
    },
    {
      id: uid('tbl'),
      number: '4.5',
      title: 'Overall outcome status / recommendation level (Objective 3)',
      figureNumber: '4.5',
      figureCaption: 'Overall outcome distribution across respondents (Illustrative Draft)',
      chartType: 'pie',
      variableLabel: 'Outcome level',
      rows: [
        { id: uid('r'), category: 'Met benchmark', frequency: s5[0] },
        { id: uid('r'), category: 'Partially met', frequency: s5[1] },
        { id: uid('r'), category: 'Below benchmark', frequency: s5[2] },
      ],
      narrative: `Illustrative draft summary reconciling to n = ${n} (100.0%). Replace with verified field data before departmental defence.`,
      isIllustrative: true,
    },
  ];
}

export const Chapter4Modal: React.FC<Chapter4ModalProps> = ({
  draft,
  onSave,
  onClose,
}) => {
  const [tables, setTables] = useState<Chapter4Table[]>(draft.chapter4Tables);
  const [illustrativeMode, setIllustrativeMode] = useState(draft.isIllustrativeDataMode);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const lockedN = Number(draft.metadata.calculatedSampleN) || 60;

  const addTable = () => {
    const idx = tables.length + 1;
    setTables((prev) => [
      ...prev,
      {
        id: uid('tbl'),
        number: `4.${idx}`,
        title: `Distribution of findings for variable ${idx}`,
        figureNumber: `4.${idx}`,
        figureCaption: `Chart illustrating findings for variable ${idx}`,
        chartType: idx % 3 === 1 ? 'bar' : idx % 3 === 2 ? 'pie' : 'line',
        variableLabel: 'Category',
        rows: [
          { id: uid('r'), category: 'Category A', frequency: 0 },
          { id: uid('r'), category: 'Category B', frequency: 0 },
        ],
        narrative: '',
        isIllustrative: false,
      },
    ]);
  };

  const toggleIllustrative = () => {
    const next = !illustrativeMode;
    setIllustrativeMode(next);
    if (next && tables.length < 5) {
      setTables(buildFiveIllustrativeTables(lockedN));
    }
  };

  const updateTable = (id: string, patch: Partial<Chapter4Table>) => {
    setTables((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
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
            context: `Table ${tbl.number}: ${tbl.title}\nTotal N=${total}\n${tableText}`,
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

  return (
    <ModalShell
      title="Chapter 4 Maker"
      subtitle={`Minimum 5 varied tables & graphs · Locked sample: n = ${draft.metadata.calculatedSampleN || 'unset'}`}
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
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            meetsMinFive
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-[#C5A059]/50 bg-[#FBF6EB] text-[#543E14]'
          }`}
        >
          {meetsMinFive ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#9B7B3C]" />
          )}
          <span>
            {tables.length} / 5 minimum Chapter 4 tables & graphs. Reconcile totals to 100.0% and align findings with Abstract, Conclusions & Recommendations.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] p-3.5">
          <div className="text-xs text-[#543E14]">
            <strong>Illustrative Draft Mode (Watermarked)</strong>
            <p className="mt-0.5">
              Generates 5 varied dynamic tables & charts locked to <span className="font-mono">n = {lockedN}</span> — clearly watermarked to replace with actual field data before submission.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleIllustrative}
            className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
              illustrativeMode
                ? 'bg-[#9B7B3C] text-white'
                : 'border border-[#9B7B3C] bg-white text-[#543E14]'
            }`}
          >
            {illustrativeMode ? 'Illustrative Mode: ON' : 'Generate 5 Illustrative Tables'}
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        {tables.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 p-8 text-center">
            <p className="text-sm font-medium text-[#1D1819]">No Chapter 4 data tables yet</p>
            <p className="mt-1 text-xs text-[#655B5D]">
              Add at least 5 real data tables below, or generate 5 watermarked illustrative tables matched to locked n = {lockedN}.
            </p>
            <button
              type="button"
              onClick={addTable}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-4 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Create First Table
            </button>
          </div>
        ) : (
          tables.map((tbl) => {
            const total = tbl.rows.reduce((s, r) => s + (Number(r.frequency) || 0), 0);
            const chartData = tbl.rows.map((r) => ({
              name: r.category || 'Item',
              value: Number(r.frequency) || 0,
              pct: total > 0 ? Number((((Number(r.frequency) || 0) / total) * 100).toFixed(1)) : 0,
            }));

            return (
              <div
                key={tbl.id}
                className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-[#6D1B2A]">
                    Table {tbl.number} {tbl.isIllustrative ? '· Illustrative draft watermark' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTables((prev) => prev.filter((x) => x.id !== tbl.id))}
                    aria-label="Delete table"
                    className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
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
                    <tfoot className="bg-[#FAF8F6] font-semibold">
                      <tr>
                        <td className="px-3 py-2">Total</td>
                        <td className="px-3 py-2 font-mono tabular-nums">{total}</td>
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
                            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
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
                              outerRadius={72}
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
                            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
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
                      Draft interpretation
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
