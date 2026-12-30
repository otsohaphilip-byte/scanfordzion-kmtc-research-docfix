import React, { useState } from 'react';
import { Loader2, Copy, Download, Check, Plus, Trash2, Zap, Sparkles } from 'lucide-react';
import { DraftDocument, QuestionnaireData } from '../types/kmtc';
import { exportQuestionnaireCSV, exportQuestionnaireGoogleFormsText, uid } from '../lib/kmtcRules';
import { buildFastQuestionnaire } from '../lib/generators';
import { safeFetchJson } from '../lib/safeJson';
import { ModalShell } from './ModalShell';

interface QuestionnaireModalProps {
  draft: DraftDocument;
  onSave: (q: QuestionnaireData) => void;
  onClose: () => void;
}

export const QuestionnaireModal: React.FC<QuestionnaireModalProps> = ({
  draft,
  onSave,
  onClose,
}) => {
  const [questionnaire, setQuestionnaire] = useState<QuestionnaireData | null>(draft.questionnaire);
  const [instructions, setInstructions] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const totalQs = questionnaire
    ? questionnaire.sections.reduce((acc, s) => acc + s.questions.length, 0)
    : 0;

  const generateFast = () => {
    setError('');
    const built = buildFastQuestionnaire(draft, instructions);
    setQuestionnaire(built);
    const builtCount = built.sections.reduce((acc, s) => acc + s.questions.length, 0);
    setStatus(
      `Generated EXACTLY ${builtCount} objective-aligned structured items across ${built.sections.length} sections — ready for Chapter 4 & 5.`
    );
  };

  const polishWithAi = async () => {
    setLoading(true);
    setError('');
    setStatus('');
    try {
      const res = await safeFetchJson<QuestionnaireData & { error?: string }>(
        '/api/generate-section',
        {
          method: 'POST',
          body: JSON.stringify({
            task: 'questionnaire',
            metadata: draft.metadata,
            context:
              draft.specificObjectives.join('\n') ||
              draft.sections.find((s) => s.number === '1.5.2' || s.number === '1.5')?.content ||
              '',
            extraInput: instructions,
          }),
        },
        'QuestionnaireModal.polishWithAi'
      );
      if (!res.ok || !res.data || !Array.isArray(res.data.sections)) {
        throw new Error(res.error || 'AI polish unavailable. You can use the fast template above.');
      }
      setQuestionnaire(res.data);
      setStatus('Questionnaire polished with AI.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation error.');
    } finally {
      setLoading(false);
    }
  };

  const downloadKoboCSV = () => {
    if (!questionnaire) return;
    const csv = exportQuestionnaireCSV(questionnaire);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'KMTC_Questionnaire_KoboToolbox.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyGoogleForms = async () => {
    if (!questionnaire) return;
    await navigator.clipboard.writeText(exportQuestionnaireGoogleFormsText(questionnaire));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <ModalShell
      title="Questionnaire Builder (Step 2 of 3)"
      subtitle="Generates EXACTLY 20 objective-aligned structured items before Chapter 4 & 5 · Word, Google Forms & Kobo CSV"
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            {questionnaire && (
              <>
                <button
                  type="button"
                  onClick={copyGoogleForms}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-[#1D1819]"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Google Forms'}
                </button>
                <button
                  type="button"
                  onClick={downloadKoboCSV}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-[#1D1819]"
                >
                  <Download className="h-3.5 w-3.5" /> Kobo CSV
                </button>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium text-[#1D1819]"
            >
              Close
            </button>
            {questionnaire && (
              <button
                type="button"
                onClick={() => {
                  onSave(questionnaire);
                  onClose();
                }}
                className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white"
              >
                Save to Appendix
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2B6CB0]/30 bg-[#EFF6FF] px-3.5 py-2.5 text-xs text-[#1E3A8A]">
          <span>
            {draft.metadata.calculatedSampleN.trim() ? (
              <>
                Locked sample size: <strong className="font-mono">n = {draft.metadata.calculatedSampleN}</strong>
                {draft.metadata.targetPopulationN.trim() ? (
                  <> (from <span className="font-mono">N = {draft.metadata.targetPopulationN}</span>)</>
                ) : null}{' '}
                · {draft.metadata.sampleSizeFormula}
              </>
            ) : (
              <>Step 1: Lock your Chapter 3 sample size (n &lt; 100) before generating Chapters 4 &amp; 5.</>
            )}
          </span>
          <span
            className={`shrink-0 font-mono font-bold ${
              totalQs === 20 ? 'text-emerald-700' : 'text-[#6D1B2A]'
            }`}
          >
            {totalQs} / 20 items
          </span>
        </div>
        <div className="space-y-2.5 rounded-2xl border border-stone-200 bg-[#FAF8F6] p-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#1D1819]">
              Questionnaire Focus / Extra Instructions (Optional)
            </span>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Optional: specify variables, Likert scales, or facility-specific items…"
              className="w-full rounded-xl border border-stone-300 bg-white p-2.5 text-xs"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={generateFast}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-4 text-sm font-semibold text-white hover:bg-[#541420]"
            >
              <Zap className="h-4 w-4" />
              {questionnaire ? 'Rebuild 20-Item Template' : 'Generate 20 Questions (Instant)'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={polishWithAi}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#C5A059] bg-[#FBF6EB] px-4 text-xs font-semibold text-[#543E14] disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {loading ? 'Polishing…' : 'Optional AI Polish'}
            </button>
            {!questionnaire && (
              <button
                type="button"
                onClick={() =>
                  setQuestionnaire({
                    title: draft.metadata.exactTitle || 'Structured Research Questionnaire',
                    instructions: 'Tick the appropriate option or write your response in the space provided.',
                    lockedSampleNote: draft.metadata.calculatedSampleN.trim()
                      ? `Locked sample size: n = ${draft.metadata.calculatedSampleN} (${draft.metadata.sampleSizeFormula})`
                      : undefined,
                    sections: [
                      {
                        code: 'A',
                        title: 'Socio-Demographic Characteristics',
                        questions: [
                          {
                            id: uid('q'),
                            text: 'Age bracket of respondent',
                            type: 'single',
                            options: ['18–29 years', '30–44 years', '45 years and above'],
                            required: true,
                          },
                        ],
                      },
                    ],
                  })
                }
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 text-xs font-semibold text-[#1D1819]"
              >
                <Plus className="h-4 w-4" /> Start Blank
              </button>
            )}
          </div>
          {status && <p className="text-xs font-medium text-emerald-700">{status}</p>}
          {error && <p className="text-xs text-red-700">{error}</p>}
        </div>

        {questionnaire && (
          <div className="space-y-4">
            <input
              type="text"
              value={questionnaire.title}
              onChange={(e) => setQuestionnaire({ ...questionnaire, title: e.target.value })}
              className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 text-sm font-semibold"
            />
            {questionnaire.sections.map((sec, si) => (
              <div key={sec.code + si} className="space-y-2.5 rounded-2xl border border-stone-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#6D1B2A]">
                    Section {sec.code}: {sec.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = questionnaire.sections.map((s, idx) =>
                        idx === si
                          ? {
                              ...s,
                              questions: [
                                ...s.questions,
                                {
                                  id: uid('q'),
                                  text: 'New question item',
                                  type: 'single' as const,
                                  options: ['Yes', 'No'],
                                  required: true,
                                },
                              ],
                            }
                          : s
                      );
                      setQuestionnaire({ ...questionnaire, sections: next });
                    }}
                    className="text-xs font-semibold text-[#6D1B2A] hover:underline"
                  >
                    + Add Question
                  </button>
                </div>
                {sec.questions.map((q, qi) => (
                  <div key={q.id} className="space-y-1.5 rounded-xl bg-[#FAF8F6] p-3">
                    <div className="flex items-start gap-2">
                      <span className="mt-2 font-mono text-xs font-semibold text-[#655B5D]">
                        {qi + 1}.
                      </span>
                      <input
                        type="text"
                        value={q.text}
                        onChange={(e) => {
                          const next = questionnaire.sections.map((s, sIdx) =>
                            sIdx === si
                              ? {
                                  ...s,
                                  questions: s.questions.map((item, qIdx) =>
                                    qIdx === qi ? { ...item, text: e.target.value } : item
                                  ),
                                }
                              : s
                          );
                          setQuestionnaire({ ...questionnaire, sections: next });
                        }}
                        className="min-h-[38px] flex-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = questionnaire.sections.map((s, sIdx) =>
                            sIdx === si
                              ? { ...s, questions: s.questions.filter((_, qIdx) => qIdx !== qi) }
                              : s
                          );
                          setQuestionnaire({ ...questionnaire, sections: next });
                        }}
                        className="p-2 text-stone-400 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {q.options.length > 0 && (
                      <div className="pl-5 text-[11px] text-[#655B5D]">
                        Options: {q.options.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
