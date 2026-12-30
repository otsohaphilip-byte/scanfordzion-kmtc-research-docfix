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
import { Plus, Trash2, Loader2, AlertTriangle } from 'lucide-react';
import { Chapter4Table, DraftDocument } from '../types/kmtc';
import { uid } from '../lib/kmtcRules';
import { ModalShell } from './ModalShell';

interface Chapter4ModalProps {
  draft: DraftDocument;
  onSave: (tables: Chapter4Table[], illustrativeMode: boolean) => void;
  onClose: () => void;
}

const CHART_COLORS = ['#6D1B2A', '#C5A059', '#3D5A6C', '#8C4A56', '#6B7B5C', '#9A7B3C'];

function buildIllustrativeTables(sampleN: number): Chapter4Table[] {
  const n = Math.max(sampleN || 60, 12);
  const a1 = Math.round(n * 0.35);
  const a2 = Math.round(n * 0.40);
  const a3 = Math.max(1, n - a1 - a2);

  const b1 = Math.round(n * 0.62);
  const b2 = Math.max(1, n - b1);

  const c1 = Math.round(n * 0.28);
  const c2 = Math.round(n * 0.42);
  const c3 = Math.round(n * 0.18);
  const c4 = Math.max(1, n - c1 - c2 - c3);

  return [
    {
      id: uid('tbl'),
      number: '4.1',
      title: 'Distribution of respondents by age bracket (Illustrative Draft)',
      figureNumber: '4.1',
      figureCaption: 'Age distribution of study participants (Illustrative Draft — replace with field data)',
      chartType: 'bar',
      variableLabel: 'Age group',
      rows: [
        { id: uid('r'), category: '18–29 years', frequency: a1 },
        { id: uid('r'), category: '30–44 years', frequency: a2 },
        { id: uid('r'), category: '45 years & above', frequency: a3 },
      ],
      narrative: `Illustrative draft summary showing n = ${n} simulated responses across age brackets. Replace these counts with actual coded field data before submission.`,
      isIllustrative: true,
    },
    {
      id: uid('tbl'),
      number: '4.2',
      title: 'Primary outcome indicator response summary (Illustrative Draft)',
      figureNumber: '4.2',
      figureCaption: 'Proportion of respondents meeting the benchmark indicator (Illustrative Draft)',
      chartType: 'pie',
      variableLabel: 'Response category',
      rows: [
        { id: uid('r'), category: 'Yes / Adequate', frequency: b1 },
        { id: uid('r'), category: 'No / Inadequate', frequency: b2 },
      ],
      narrative: `Illustrative draft data: ${((b1 / n) * 100).toFixed(1)}% reported adequate outcomes compared to ${((b2 / n) * 100).toFixed(1)}%. Replace with actual field findings.`,
      isIllustrative: true,
    },
    {
      id: uid('tbl'),
      number: '4.3',
      title: 'Reported level of satisfaction across respondents (Illustrative Draft)',
      figureNumber: '4.3',
      figureCaption: 'Satisfaction trend across response categories (Illustrative Draft)',
      chartType: 'line',
      variableLabel: 'Rating level',
      rows: [
        { id: uid('r'), category: 'Low', frequency: c4 },
        { id: uid('r'), category: 'Moderate', frequency: c1 },
        { id: uid('r'), category: 'High', frequency: c2 },
        { id: uid('r'), category: 'Very High', frequency: c3 },
      ],
      narrative: `Illustrative draft distribution summing to 100.0% (n = ${n}). Replace with real survey responses prior to departmental defence.`,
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
    if (next && tables.length === 0) {
      const n = Number(draft.metadata.calculatedSampleN) || 60;
      setTables(buildIllustrativeTables(n));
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
      const res = await fetch('/api/generate-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'chapter4-narrative',
          metadata: draft.metadata,
          context: `Table ${tbl.number}: ${tbl.title}\nTotal N=${total}\n${tableText}`,
          extraInput: 'Write a concise 2–4 sentence past-tense academic interpretation of this table citing the exact frequencies and percentages.',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not draft interpretation.');
      updateTable(tbl.id, { narrative: data.text });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Narrative generation failed.');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <ModalShell
      title="Chapter 4 Maker"
      subtitle="Dynamic tables, bar/pie/line charts reconciling to 100.0%"
      onClose={onClose}
      wide
      footer={
        <div className="flex items-center justify-between gap-2">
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] p-3.5">
          <div className="flex items-start gap-2.5 text-xs text-[#543E14]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9B7B3C]" />
            <div>
              <strong>Simulated / Illustrative Draft Mode</strong>
              <p className="mt-0.5">
                Optional placeholder tables labeled clearly as illustrative draft data to replace with actual field data before submission.
              </p>
            </div>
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
            {illustrativeMode ? 'Illustrative Mode: ON' : 'Load Illustrative Draft'}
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
              Add your real coded survey frequencies below, or optionally load clearly-labeled illustrative draft data.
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
                    Table {tbl.number} {tbl.isIllustrative ? '· Illustrative draft' : ''}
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
                    placeholder="Column label (e.g., Age group)"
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

                {/* Live Rows */}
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

                {/* Dynamic Chart Preview */}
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
                    placeholder="Concise interpretation of findings reconciling with percentages above…"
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
