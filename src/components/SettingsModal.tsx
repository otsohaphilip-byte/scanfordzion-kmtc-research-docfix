import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { AppSettings, BodyAlignment, DocFontSize, SampleFormula } from '../types/kmtc';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ModalShell } from './ModalShell';

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onSave, onClose }) => {
  const [form, setForm] = useState<AppSettings>({ ...settings });
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOS, setShowIOS] = useState(false);

  return (
    <ModalShell
      title="Formatting & Review Preferences"
      subtitle="Applied to previews and exported Word (.docx) files"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2.5">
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
              onSave(form);
              onClose();
            }}
            className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white hover:bg-[#541420]"
          >
            Save Settings
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div>
          <span className="mb-2 block text-xs font-semibold text-[#1D1819]">Body Text Alignment</span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
            {(['left', 'justified'] as BodyAlignment[]).map((align) => (
              <button
                key={align}
                type="button"
                onClick={() => setForm((p) => ({ ...p, bodyAlignment: align }))}
                className={`min-h-[44px] rounded-lg text-sm font-semibold capitalize transition-colors ${
                  form.bodyAlignment === align
                    ? 'bg-[#6D1B2A] text-white'
                    : 'text-[#655B5D] hover:text-[#1D1819]'
                }`}
              >
                {align === 'left' ? 'Left Aligned' : 'Justified'}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-[#655B5D]">
            Chapter headings always stay centred and uppercase per KMTC May 2024 rules.
          </p>
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold text-[#1D1819]">
            Times New Roman Font Size
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
            {([11, 12] as DocFontSize[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setForm((p) => ({ ...p, fontSize: sz }))}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors tabular-nums ${
                  form.fontSize === sz
                    ? 'bg-[#6D1B2A] text-white'
                    : 'text-[#655B5D] hover:text-[#1D1819]'
                }`}
              >
                {sz} pt
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-[#FAF8F6] p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#1D1819]">
                Table of Contents Page Numbers
              </div>
              <p className="mt-0.5 text-[11px] text-[#655B5D]">
                Right-aligned fixed table layout with light-blue numbers & figures
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({ ...p, showTocPageNumbers: !p.showTocPageNumbers }))
              }
              className={`min-h-[38px] shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                form.showTocPageNumbers
                  ? 'bg-[#2B6CB0] text-white'
                  : 'border border-stone-300 bg-white text-[#655B5D]'
              }`}
            >
              {form.showTocPageNumbers ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold text-[#1D1819]">
            Default Sample Size Formula
          </span>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-stone-100 p-1">
            {(['Yamane', 'Fisher', 'Cochran', 'Manual'] as SampleFormula[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setForm((p) => ({ ...p, defaultFormula: f }))}
                className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
                  form.defaultFormula === f
                    ? 'bg-[#6D1B2A] text-white'
                    : 'text-[#655B5D] hover:text-[#1D1819]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#C5A059]/45 bg-[#FBF6EB] p-3.5">
          <div className="text-xs font-semibold text-[#1D1819]">
            Internal Draft / Humanization Review Targets
          </div>
          <p className="mt-0.5 text-[11px] text-[#543E14]">
            KMTC May 2024 mandates a <strong>≤10% plagiarism similarity ceiling</strong>. The targets below are for internal draft tracking only.
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#543E14]">
                Draft Review Target (%)
              </span>
              <input
                type="number"
                min={0}
                max={100}
                value={form.internalDraftTargetPct}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    internalDraftTargetPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[#C5A059]/60 bg-white px-3 text-xs font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#543E14]">
                Humanization Target (%)
              </span>
              <input
                type="number"
                min={0}
                max={100}
                value={form.internalHumanizationTargetPct}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    internalHumanizationTargetPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[#C5A059]/60 bg-white px-3 text-xs font-mono tabular-nums"
              />
            </label>
          </div>
        </div>

        {!isInstalled && (isInstallable || isIOS) && (
          <div className="rounded-2xl border border-[#C5A059]/40 bg-[#FBF6EB] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#1D1819]">
                  <Smartphone className="h-4 w-4 text-[#6D1B2A]" />
                  Install KMTC DocFix App
                </h3>
                <p className="mt-1 text-xs text-[#655B5D]">
                  Works offline on Android and iPhone with instant home-screen access.
                </p>
              </div>
              {isInstallable ? (
                <button
                  type="button"
                  onClick={install}
                  className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Install
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIOS((v) => !v)}
                  className="min-h-[44px] shrink-0 rounded-xl border border-[#6D1B2A] px-3.5 text-xs font-semibold text-[#6D1B2A]"
                >
                  iOS Steps
                </button>
              )}
            </div>
            {showIOS && (
              <p className="mt-3 text-xs text-[#543E14]">
                1. Tap the <strong>Share</strong> icon in Safari. 2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
