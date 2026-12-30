import React, { useState } from 'react';
import { Plus, Trash2, Upload, MapPin, FileBadge, Loader2 } from 'lucide-react';
import { AppendicesState, DraftDocument, UploadedImageAppendix } from '../types/kmtc';
import { KMTC_INSTITUTION, syncField, uid } from '../lib/kmtcRules';
import { safeFetchJson } from '../lib/safeJson';
import { ModalShell } from './ModalShell';

interface AppendixModalProps {
  draft: DraftDocument;
  initialTab?: string;
  onSave: (appendices: AppendicesState) => void;
  onClose: () => void;
}

type AppendixTab = 'gantt' | 'budget' | 'consent' | 'images';

export const AppendixModal: React.FC<AppendixModalProps> = ({
  draft,
  initialTab,
  onSave,
  onClose,
}) => {
  const validTab = (t?: string): AppendixTab =>
    t === 'budget' || t === 'consent' || t === 'images' ? t : 'gantt';
  const [app, setApp] = useState<AppendicesState>({ ...draft.appendices });
  const [tab, setTab] = useState<AppendixTab>(() => validTab(initialTab));
  const [croppingIndex, setCroppingIndex] = useState<number | null>(null);

  const budgetTotal = app.budgetRows.reduce(
    (sum, r) => sum + (Number(r.unitCost) || 0) * (Number(r.quantity) || 0),
    0
  );

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'studyAreaMaps' | 'approvalLetters'
  ) => {
    const files = Array.from(e.target.files ?? []);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const entry: UploadedImageAppendix = {
          dataUrl: String(reader.result),
          fileName: file.name,
          mimeType: file.type || 'image/png',
        };
        setApp((prev) => ({
          ...prev,
          [target]: [...prev[target], entry],
        }));
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const insertConsentTemplates = () => {
    const site = syncField(draft.metadata.studySite, 'studySite');
    const title = syncField(draft.metadata.exactTitle, 'exactTitle');
    const student = syncField(draft.metadata.studentName, 'studentName');
    setApp((prev) => ({
      ...prev,
      participantInfoSheet:
        prev.participantInfoSheet.trim() ||
        `Study Title: ${title}\nInvestigator: ${student}, ${KMTC_INSTITUTION}\nStudy Site: ${site}\n\nYou are invited to participate in this academic research study. Participation is completely voluntary. You may decline to answer any question or withdraw at any time without penalty. All responses will be handled confidentially in accordance with the Kenya Data Protection Act, 2019. No personal identifiers will appear in the final report.`,
      consentForm:
        prev.consentForm.trim() ||
        `I confirm that I have read and understood the participant information sheet for the study titled "${title}". I have had the opportunity to ask questions and received satisfactory answers. I voluntarily agree to participate in this study.\n\nParticipant Signature / Thumbprint: _______________________    Date: ______________\nResearcher Name: ${student}    Signature: _______________________    Date: ______________`,
    }));
  };

  return (
    <ModalShell
      title="Appendix Maker"
      subtitle="Every Appendix exports on its own separate numbered page"
      onClose={onClose}
      wide
      footer={
        <div className="flex justify-end gap-2">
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
              onSave(app);
              onClose();
            }}
            className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white hover:bg-[#541420]"
          >
            Save Appendices
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-stone-100 p-1">
          {(
            [
              ['gantt', 'Gantt'],
              ['budget', 'Budget'],
              ['consent', 'Consent'],
              ['images', 'Maps & Letters'],
            ] as Array<[AppendixTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === id ? 'bg-[#6D1B2A] text-white' : 'text-[#655B5D] hover:text-[#1D1819]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'gantt' && (
          <div className="space-y-3">
            <p className="text-xs text-[#655B5D]">
              Appendix I: Work Plan / Gantt chart. Tap boxes to toggle scheduled months (exports with crisp <span className="font-mono">■</span> marks).
            </p>
            {app.uploadedWorkPlanTable && (
              <div className="rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] p-3 text-xs text-[#543E14]">
                Preserving uploaded Gantt chart table ({app.uploadedWorkPlanTable.rows.length} rows × {app.uploadedWorkPlanTable.headers.length} columns) on export.
                <button
                  type="button"
                  onClick={() => setApp((p) => ({ ...p, uploadedWorkPlanTable: undefined }))}
                  className="ml-2 font-semibold underline"
                >
                  Use interactive editor instead
                </button>
              </div>
            )}
            <div className="overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F6] text-[#655B5D]">
                  <tr>
                    <th className="min-w-[180px] px-3 py-2 font-semibold">Activity</th>
                    {app.workPlanColumns.map((col, idx) => (
                      <th key={idx} className="px-2 py-2 text-center font-semibold">
                        {col.replace('Month ', 'M')}
                      </th>
                    ))}
                    <th className="w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {app.workPlanRows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={row.activity}
                          onChange={(e) =>
                            setApp((p) => ({
                              ...p,
                              workPlanRows: p.workPlanRows.map((r) =>
                                r.id === row.id ? { ...r, activity: e.target.value } : r
                              ),
                            }))
                          }
                          className="w-full rounded-lg border border-stone-200 px-2 py-1.5 text-xs"
                        />
                      </td>
                      {app.workPlanColumns.map((_, ci) => {
                        const checked = Boolean(row.months[ci]);
                        return (
                          <td key={ci} className="px-1 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setApp((p) => ({
                                  ...p,
                                  workPlanRows: p.workPlanRows.map((r) =>
                                    r.id === row.id
                                      ? {
                                          ...r,
                                          months: app.workPlanColumns.map((__, i) =>
                                            i === ci ? !checked : Boolean(r.months[i])
                                          ),
                                        }
                                      : r
                                  ),
                                }))
                              }
                              aria-label={`Toggle ${row.activity} ${app.workPlanColumns[ci]}`}
                              className={`h-8 w-8 rounded-md border text-xs font-bold transition-colors ${
                                checked
                                  ? 'border-[#6D1B2A] bg-[#6D1B2A] text-white'
                                  : 'border-stone-300 bg-white text-transparent hover:border-[#C5A059]'
                              }`}
                            >
                              ■
                            </button>
                          </td>
                        );
                      })}
                      <td className="px-1 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setApp((p) => ({
                              ...p,
                              workPlanRows: p.workPlanRows.filter((r) => r.id !== row.id),
                            }))
                          }
                          className="p-1 text-stone-400 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              onClick={() =>
                setApp((p) => ({
                  ...p,
                  workPlanRows: [
                    ...p.workPlanRows,
                    { id: uid('wp'), activity: 'New research activity', months: p.workPlanColumns.map(() => false) },
                  ],
                }))
              }
              className="flex items-center gap-1 text-xs font-semibold text-[#6D1B2A] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" /> Add activity row
            </button>
            <label className="block pt-2">
              <span className="mb-1 block text-xs font-semibold text-[#1D1819]">
                Gantt Chart / Work Plan Notes
              </span>
              <textarea
                rows={2}
                value={app.workPlanNotes ?? ''}
                onChange={(e) => setApp((p) => ({ ...p, workPlanNotes: e.target.value }))}
                placeholder="Optional timeline notes (e.g., data collection period, ethics review milestones, departmental defence month)…"
                className="w-full rounded-xl border border-stone-300 bg-white p-2.5 text-xs leading-relaxed"
              />
            </label>
          </div>
        )}

        {tab === 'budget' && (
          <div className="space-y-3">
            <p className="text-xs text-[#655B5D]">
              Appendix II: Estimated Budget. Subtotals and grand total calculate automatically in KES.
            </p>
            {app.uploadedBudgetTable && (
              <div className="rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] p-3 text-xs text-[#543E14]">
                Preserving uploaded Budget table ({app.uploadedBudgetTable.rows.length} rows) on export.
                <button
                  type="button"
                  onClick={() => setApp((p) => ({ ...p, uploadedBudgetTable: undefined }))}
                  className="ml-2 font-semibold underline"
                >
                  Use editable rows
                </button>
              </div>
            )}
            <div className="overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F6] text-[#655B5D]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Item Description</th>
                    <th className="w-24 px-2 py-2 font-semibold">Unit KES</th>
                    <th className="w-16 px-2 py-2 font-semibold">Qty</th>
                    <th className="w-24 px-3 py-2 text-right font-semibold">Total</th>
                    <th className="w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {app.budgetRows.map((row) => {
                    const sub = (Number(row.unitCost) || 0) * (Number(row.quantity) || 0);
                    return (
                      <tr key={row.id}>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={row.item}
                            onChange={(e) =>
                              setApp((p) => ({
                                ...p,
                                budgetRows: p.budgetRows.map((r) =>
                                  r.id === row.id ? { ...r, item: e.target.value } : r
                                ),
                              }))
                            }
                            placeholder="e.g., Printing & binding"
                            className="w-full rounded-lg border border-stone-200 px-2 py-1.5 text-xs"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min={0}
                            value={row.unitCost}
                            onChange={(e) =>
                              setApp((p) => ({
                                ...p,
                                budgetRows: p.budgetRows.map((r) =>
                                  r.id === row.id ? { ...r, unitCost: Math.max(0, Number(e.target.value) || 0) } : r
                                ),
                              }))
                            }
                            className="w-full rounded-lg border border-stone-200 px-2 py-1.5 font-mono text-xs tabular-nums"
                          />
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min={1}
                            value={row.quantity}
                            onChange={(e) =>
                              setApp((p) => ({
                                ...p,
                                budgetRows: p.budgetRows.map((r) =>
                                  r.id === row.id ? { ...r, quantity: Math.max(1, Number(e.target.value) || 1) } : r
                                ),
                              }))
                            }
                            className="w-full rounded-lg border border-stone-200 px-2 py-1.5 font-mono text-xs tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                          {sub.toLocaleString()}
                        </td>
                        <td className="px-1 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setApp((p) => ({
                                ...p,
                                budgetRows: p.budgetRows.filter((r) => r.id !== row.id),
                              }))
                            }
                            className="p-1 text-stone-400 hover:text-red-700"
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
                    <td colSpan={3} className="px-3 py-2 text-right">
                      Grand Total (KES)
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[#6D1B2A] tabular-nums">
                      {budgetTotal.toLocaleString()}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            <button
              type="button"
              onClick={() =>
                setApp((p) => ({
                  ...p,
                  budgetRows: [
                    ...p.budgetRows,
                    { id: uid('bd'), item: '', unitCost: 0, quantity: 1 },
                  ],
                }))
              }
              className="flex items-center gap-1 text-xs font-semibold text-[#6D1B2A] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" /> Add budget item
            </button>
          </div>
        )}

        {tab === 'consent' && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={insertConsentTemplates}
                className="min-h-[40px] rounded-xl border border-[#6D1B2A] px-3.5 text-xs font-semibold text-[#6D1B2A] hover:bg-[#F6ECEE]"
              >
                Insert KMTC Data Protection Template
              </button>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">
                Appendix III: Participant Information Sheet
              </span>
              <textarea
                rows={5}
                value={app.participantInfoSheet}
                onChange={(e) => setApp((p) => ({ ...p, participantInfoSheet: e.target.value }))}
                placeholder="Explain study purpose, voluntariness, confidentiality (Kenya Data Protection Act 2019), and contact details…"
                className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">
                Appendix IV: Informed Consent Form
              </span>
              <textarea
                rows={5}
                value={app.consentForm}
                onChange={(e) => setApp((p) => ({ ...p, consentForm: e.target.value }))}
                placeholder="Participant consent statement and signature lines…"
                className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed"
              />
            </label>
          </div>
        )}

        {tab === 'images' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-stone-200 bg-[#FAF8F6] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#1D1819]">
                    <MapPin className="h-4 w-4 text-[#6D1B2A]" />
                    Map of the Study Area (Appendix VI)
                  </h3>
                  <p className="mt-1 text-xs text-[#655B5D]">
                    Upload and crop your real map screenshot or photo. Placed cleanly on its own titled page (max 15.2 cm wide).
                  </p>
                </div>
                <label className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white">
                  <Upload className="h-3.5 w-3.5" /> Upload Map
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleImageUpload(e, 'studyAreaMaps')}
                  />
                </label>
              </div>

              <StudyMapHelperBox
                studySite={draft.metadata.studySite}
                onAddMap={(entry) =>
                  setApp((prev) => ({
                    ...prev,
                    studyAreaMaps: [...prev.studyAreaMaps, entry],
                  }))
                }
              />

              {app.studyAreaMaps.length > 0 && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {app.studyAreaMaps.map((m, i) => (
                    <div key={i} className="overflow-hidden rounded-xl border border-stone-200 bg-white">
                      <img src={m.dataUrl} alt={m.fileName} className="h-36 w-full object-contain bg-stone-50" />
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px]">
                        <span className="truncate">{m.fileName}</span>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setCroppingIndex(i)}
                            className="font-semibold text-[#6D1B2A] hover:underline"
                          >
                            Crop
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setApp((p) => ({
                                ...p,
                                studyAreaMaps: p.studyAreaMaps.filter((_, idx) => idx !== i),
                              }))
                            }
                            className="text-red-700"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {croppingIndex !== null && app.studyAreaMaps[croppingIndex] && (
                <MapCropperPanel
                  image={app.studyAreaMaps[croppingIndex]}
                  onCancel={() => setCroppingIndex(null)}
                  onApply={(croppedDataUrl) => {
                    const idx = croppingIndex;
                    setApp((p) => ({
                      ...p,
                      studyAreaMaps: p.studyAreaMaps.map((item, i) =>
                        i === idx
                          ? { ...item, dataUrl: croppedDataUrl, mimeType: 'image/png' }
                          : item
                      ),
                    }));
                    setCroppingIndex(null);
                  }}
                />
              )}
            </div>

            <div className="rounded-2xl border border-stone-200 bg-[#FAF8F6] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#1D1819]">
                    <FileBadge className="h-4 w-4 text-[#6D1B2A]" />
                    Approval / Authorization Letter(s) (Appendix VII)
                  </h3>
                  <p className="mt-1 text-xs text-[#655B5D]">
                    Upload scanned NACOSTI, ethics, or facility authorization letters. Each gets its own Appendix VII page.
                  </p>
                </div>
                <label className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white">
                  <Upload className="h-3.5 w-3.5" /> Upload Letter
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleImageUpload(e, 'approvalLetters')}
                  />
                </label>
              </div>
              {app.approvalLetters.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {app.approvalLetters.map((m, i) => (
                    <div key={i} className="relative overflow-hidden rounded-xl border border-stone-200 bg-white">
                      <img src={m.dataUrl} alt={m.fileName} className="h-32 w-full object-cover" />
                      <div className="flex items-center justify-between px-2 py-1.5 text-[11px]">
                        <span className="truncate">{m.fileName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setApp((p) => ({
                              ...p,
                              approvalLetters: p.approvalLetters.filter((_, idx) => idx !== i),
                            }))
                          }
                          className="text-red-700"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* ============ SERVER-SIDE GEOCODER + STATIC MAPS PROXY WITH MANUAL FALLBACK ============ */
interface StaticMapResponse {
  ok?: boolean;
  formattedAddress?: string;
  lat?: number;
  lng?: number;
  mimeType?: string;
  dataUrl?: string;
  fileName?: string;
  reason?: 'no_key' | 'rate_limited' | 'not_found' | 'static_map_error' | 'network_error';
  message?: string;
  error?: string;
}

const StudyMapHelperBox: React.FC<{
  studySite: string;
  onAddMap: (entry: UploadedImageAppendix) => void;
}> = ({ studySite, onAddMap }) => {
  const [queryInput, setQueryInput] = useState(studySite.trim());
  const [zoom, setZoom] = useState(14);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusKind, setStatusKind] = useState<'idle' | 'ok' | 'warn'>('idle');

  const fetchRealMap = async () => {
    const q = (queryInput || studySite).trim();
    if (!q) {
      setStatusKind('warn');
      setStatusMsg('Enter a study site or facility name first (or upload a map screenshot above).');
      return;
    }
    setLoading(true);
    setStatusMsg('');
    setStatusKind('idle');
    try {
      const res = await safeFetchJson<StaticMapResponse>(
        '/api/static-map',
        {
          method: 'POST',
          body: JSON.stringify({ query: q, zoom }),
        },
        'AppendixModal.fetchRealMap'
      );

      if (res.ok && res.data?.ok && res.data.dataUrl) {
        onAddMap({
          dataUrl: res.data.dataUrl,
          fileName: res.data.fileName || `${q.replace(/[^a-z0-9]+/gi, '_')}_map.png`,
          mimeType: res.data.mimeType || 'image/png',
        });
        setStatusKind('ok');
        setStatusMsg(
          `Attached real map snapshot for ${res.data.formattedAddress || q}${
            typeof res.data.lat === 'number' && typeof res.data.lng === 'number'
              ? ` (${res.data.lat.toFixed(4)}, ${res.data.lng.toFixed(4)})`
              : ''
          }. Use Crop below to adjust framing if needed.`
        );
      } else {
        setStatusKind('warn');
        const msg =
          res.data?.message ||
          res.data?.error ||
          res.error ||
          'Static map lookup is unavailable right now. Upload a screenshot of your study site above and use the Crop tool.';
        setStatusMsg(msg);
      }
    } catch {
      setStatusKind('warn');
      setStatusMsg(
        'Could not reach the map service (offline or unavailable). Upload a screenshot of your study site above and use the Crop tool.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3.5">
      <div className="text-xs font-semibold text-[#1D1819]">
        Auto-Fetch Study Area Map (Geocoder + Static Map Snapshot)
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          placeholder="e.g., Kenyatta National Hospital, Nairobi"
          className="min-h-[40px] min-w-[180px] flex-1 rounded-lg border border-stone-300 bg-[#FAF8F6] px-3 text-xs focus:border-[#6D1B2A] focus:bg-white focus:outline-none"
        />
        <select
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          aria-label="Map zoom level"
          className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-2.5 text-xs"
        >
          <option value={12}>County / Town</option>
          <option value={14}>District / Area</option>
          <option value={16}>Facility Zoom</option>
        </select>
        <button
          type="button"
          disabled={loading}
          onClick={fetchRealMap}
          className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white hover:bg-[#541420] disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
          {loading ? 'Fetching…' : 'Fetch Real Map Snapshot'}
        </button>
      </div>
      {statusMsg ? (
        <p
          className={`rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${
            statusKind === 'ok'
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border border-stone-200 bg-[#FAF8F6] text-[#543E14]'
          }`}
        >
          {statusMsg}
        </p>
      ) : (
        <p className="text-[11px] text-[#655B5D] leading-relaxed">
          Fetches a print-ready PNG map snapshot directly via the server geocoder proxy and attaches it to Appendix VI. If no Maps API key is configured on this deployment, rate-limited, or offline, simply use <strong>Upload Map</strong> and <strong>Crop</strong> above.
        </p>
      )}
    </div>
  );
};

/* ============ BUILT-IN CLIENT-SIDE CANVAS MAP CROPPER ============ */
const MapCropperPanel: React.FC<{
  image: UploadedImageAppendix;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
}> = ({ image, onCancel, onApply }) => {
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0); // -50..50
  const [panY, setPanY] = useState(0); // -50..50
  const [aspect, setAspect] = useState<'16:10' | '4:3' | '1:1'>('4:3');

  const handleApplyCrop = () => {
    const img = new Image();
    img.onload = () => {
      const targetW = aspect === '1:1' ? 800 : 960;
      const targetH = aspect === '1:1' ? 800 : aspect === '16:10' ? 600 : 720;
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);

      // Compute visible crop window in source coordinates
      const natW = img.naturalWidth || 800;
      const natH = img.naturalHeight || 600;
      const targetRatio = targetW / targetH;
      let baseW = natW;
      let baseH = natW / targetRatio;
      if (baseH > natH) {
        baseH = natH;
        baseW = natH * targetRatio;
      }

      const cropW = baseW / zoom;
      const cropH = baseH / zoom;
      const maxShiftX = (natW - cropW) / 2;
      const maxShiftY = (natH - cropH) / 2;
      const sx = Math.max(0, Math.min(natW - cropW, (natW - cropW) / 2 + (panX / 50) * maxShiftX));
      const sy = Math.max(0, Math.min(natH - cropH, (natH - cropH) / 2 + (panY / 50) * maxShiftY));

      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, targetW, targetH);
      onApply(canvas.toDataURL('image/png'));
    };
    img.src = image.dataUrl;
  };

  const previewAspectClass =
    aspect === '16:10' ? 'aspect-[16/10]' : aspect === '1:1' ? 'aspect-square max-w-[260px]' : 'aspect-[4/3]';

  return (
    <div className="space-y-3 rounded-2xl border border-[#6D1B2A]/30 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#6D1B2A]">Crop Map: {image.fileName}</span>
        <div className="flex gap-1">
          {(['4:3', '16:10', '1:1'] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setAspect(a)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                aspect === a ? 'bg-[#6D1B2A] text-white' : 'bg-stone-100 text-[#655B5D]'
              }`}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      <div className={`relative mx-auto w-full overflow-hidden rounded-lg border border-stone-300 bg-stone-100 ${previewAspectClass}`}>
        <img
          src={image.dataUrl}
          alt="Crop preview"
          className="h-full w-full object-cover"
          style={{
            transform: `scale(${zoom}) translate(${-panX * 0.4}%, ${-panY * 0.4}%)`,
            transformOrigin: 'center center',
          }}
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[11px]">
        <label className="block">
          <span className="font-semibold text-[#1D1819]">Zoom ({zoom.toFixed(1)}×)</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.1}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-full accent-[#6D1B2A]"
          />
        </label>
        <label className="block">
          <span className="font-semibold text-[#1D1819]">Left / Right</span>
          <input
            type="range"
            min={-50}
            max={50}
            step={2}
            value={panX}
            onChange={(e) => setPanX(Number(e.target.value))}
            className="w-full accent-[#6D1B2A]"
          />
        </label>
        <label className="block">
          <span className="font-semibold text-[#1D1819]">Up / Down</span>
          <input
            type="range"
            min={-50}
            max={50}
            step={2}
            value={panY}
            onChange={(e) => setPanY(Number(e.target.value))}
            className="w-full accent-[#6D1B2A]"
          />
        </label>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[38px] rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleApplyCrop}
          className="min-h-[38px] rounded-lg bg-[#6D1B2A] px-4 text-xs font-semibold text-white"
        >
          Apply Crop
        </button>
      </div>
    </div>
  );
};
