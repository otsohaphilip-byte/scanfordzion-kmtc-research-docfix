import React, { useMemo, useState } from 'react';
import { Check, AlertCircle, Lock } from 'lucide-react';
import { DraftDocument, SampleFormula } from '../types/kmtc';
import { calculateSampleSize } from '../lib/kmtcRules';
import { ModalShell } from './ModalShell';

interface SampleSizeModalProps {
  draft: DraftDocument;
  onSaveToChapter3: (updates: {
    formula: SampleFormula;
    N: string;
    n: string;
    manualOverride: boolean;
    e: string;
    p: string;
    z: string;
    stepsText: string;
  }) => void;
  onClose: () => void;
}

export const SampleSizeModal: React.FC<SampleSizeModalProps> = ({
  draft,
  onSaveToChapter3,
  onClose,
}) => {
  const m = draft.metadata;
  const [formula, setFormula] = useState<SampleFormula>(
    m.manualSampleOverride ? 'Manual' : m.sampleSizeFormula || 'Yamane'
  );
  const [popN, setPopN] = useState(m.targetPopulationN || '');
  const [manualN, setManualN] = useState(m.manualSampleOverride ? m.calculatedSampleN : '');
  const [errorE, setErrorE] = useState(m.marginOfError || '0.05');
  const [propP, setPropP] = useState(m.proportionP || '0.5');
  const [zScore, setZScore] = useState(m.zScore || '1.96');
  const [savedNotice, setSavedNotice] = useState(false);

  const result = useMemo(
    () => calculateSampleSize(formula, popN, errorE, propP, zScore, manualN),
    [formula, popN, errorE, propP, zScore, manualN]
  );

  const numericN = Number(popN);
  const recommendYamane = Number.isFinite(numericN) && numericN > 0 && numericN < 100;

  return (
    <ModalShell
      title="Sample Size Calculator & Lock (Step 1 of 3)"
      subtitle="Strictly n < 100 & n ≤ N · Locked across Chapter 3, 20-item Questionnaire & Chapters 4–5"
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#655B5D]">
            {result.nFinal > 0 ? (
              <>
                Locked sample: <strong className="font-mono text-[#6D1B2A]">n = {result.nFinal}</strong>
                {result.N ? <> from <span className="font-mono">N = {result.N}</span></> : null}
              </>
            ) : (
              'Enter N or a Manual Override n (e.g., 20)'
            )}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium text-[#1D1819]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={result.nFinal <= 0}
              onClick={() => {
                onSaveToChapter3({
                  formula,
                  N: popN.trim(),
                  n: String(result.nFinal),
                  manualOverride: formula === 'Manual',
                  e: errorE,
                  p: propP,
                  z: zScore,
                  stepsText: result.stepsText,
                });
                setSavedNotice(true);
                setTimeout(() => setSavedNotice(false), 2000);
              }}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white hover:bg-[#541420] disabled:opacity-45"
            >
              {savedNotice ? <Check className="h-4 w-4" /> : <Lock className="h-3.5 w-3.5" />}
              {savedNotice ? 'Locked in Ch 3 & Tools' : 'Lock n & Insert into Ch 3'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-stone-100 p-1">
          {(['Yamane', 'Fisher', 'Cochran', 'Manual'] as SampleFormula[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormula(f)}
              className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors sm:text-sm ${
                formula === f
                  ? 'bg-[#6D1B2A] text-white shadow-sm'
                  : 'text-[#655B5D] hover:text-[#1D1819]'
              }`}
            >
              {f === 'Manual' ? 'Manual n' : f}
            </button>
          ))}
        </div>

        <p className="text-xs text-[#655B5D]">
          {formula === 'Yamane' && 'Yamane (1967): n = N / (1 + N × e²). Auto-adjusted to stay strictly n < 100 and n ≤ N.'}
          {formula === 'Fisher' && 'Fisher et al. (1998): n = Z²pq / d², with finite-population correction & strict n < 100, n ≤ N cap.'}
          {formula === 'Cochran' && 'Cochran (1977): n₀ = Z²pq / e², with finite-population modification & strict n < 100, n ≤ N cap.'}
          {formula === 'Manual' && 'Manual Override: lock an exact supervisor-approved sample size strictly below 100 and ≤ N across Chapter 3, 20-item Questionnaire, and Chapters 4–5.'}
        </p>

        {recommendYamane && formula !== 'Yamane' && formula !== 'Manual' && (
          <div className="flex items-start gap-2 rounded-xl border border-[#C5A059]/50 bg-[#FBF6EB] p-3 text-xs text-[#543E14]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#9B7B3C]" />
            <span>
              Your target population N = {numericN} is under 100. Consider switching to{' '}
              <button type="button" onClick={() => setFormula('Yamane')} className="font-semibold underline">
                Yamane’s formula
              </button>{' '}
              or{' '}
              <button type="button" onClick={() => setFormula('Manual')} className="font-semibold underline">
                Manual n
              </button>.
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="col-span-2 block">
            <span className="mb-1 block text-xs font-semibold text-[#1D1819]">
              Target Population (N)
            </span>
            <input
              type="number"
              min={1}
              value={popN}
              onChange={(e) => setPopN(e.target.value)}
              placeholder={formula === 'Manual' ? 'Optional (for reference)' : 'Supports N < 100 or larger'}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm font-mono tabular-nums focus:border-[#6D1B2A] focus:outline-none"
            />
          </label>

          {formula === 'Manual' ? (
            <label className="col-span-2 block">
              <span className="mb-1 block text-xs font-semibold text-[#1D1819]">
                Manual Locked Sample Size (n)
              </span>
              <input
                type="number"
                min={1}
                max={99}
                value={manualN}
                onChange={(e) => setManualN(e.target.value)}
                placeholder="1–99 (e.g., 60)"
                className="min-h-[44px] w-full rounded-xl border border-[#6D1B2A] bg-[#F6ECEE]/40 px-3.5 text-sm font-mono font-bold tabular-nums focus:border-[#6D1B2A] focus:outline-none"
              />
            </label>
          ) : (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#1D1819]">
                Error (e / d)
              </span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max="0.2"
                value={errorE}
                onChange={(e) => setErrorE(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-mono tabular-nums focus:border-[#6D1B2A] focus:outline-none"
              />
            </label>
          )}

          {formula !== 'Yamane' && formula !== 'Manual' && (
            <>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#1D1819]">
                  Confidence (Z)
                </span>
                <select
                  value={zScore}
                  onChange={(e) => setZScore(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-2 text-sm font-mono focus:border-[#6D1B2A] focus:outline-none"
                >
                  <option value="1.645">90% (1.645)</option>
                  <option value="1.96">95% (1.96)</option>
                  <option value="2.576">99% (2.576)</option>
                </select>
              </label>
              <label className="col-span-2 block">
                <span className="mb-1 block text-xs font-semibold text-[#1D1819]">
                  Estimated Proportion (p)
                </span>
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  max="0.95"
                  value={propP}
                  onChange={(e) => setPropP(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm font-mono tabular-nums focus:border-[#6D1B2A] focus:outline-none"
                />
              </label>
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#6D1B2A]/20 bg-[#F6ECEE] p-4">
          <div>
            <div className="text-xs font-medium text-[#6D1B2A]">Locked Sample Size (n)</div>
            <div className="mt-1 font-mono text-3xl font-bold text-[#6D1B2A] tabular-nums">
              {result.nFinal > 0 ? result.nFinal : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-[#655B5D]">Method</div>
            <div className="mt-1 font-mono text-lg font-semibold text-[#1D1819] tabular-nums">
              {formula === 'Manual' ? 'Manual Override' : result.nRaw > 0 ? result.nRaw.toFixed(2) : '—'}
            </div>
            <div className="text-[11px] text-[#655B5D]">
              Syncs to Ch 3, Questionnaire & Ch 4–5
            </div>
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">
            Step-by-step Substitution Preview (for Chapter 3)
          </span>
          <pre className="whitespace-pre-wrap rounded-xl border border-stone-200 bg-[#FAF8F6] p-3.5 font-mono text-xs leading-relaxed text-[#1D1819]">
            {result.stepsText}
          </pre>
          {result.warning && (
            <p className="mt-2 text-xs text-[#9B7B3C]">{result.warning}</p>
          )}
        </div>
      </div>
    </ModalShell>
  );
};
