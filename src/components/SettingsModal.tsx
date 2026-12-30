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
      title="Formatting Preferences"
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

        <div>
          <span className="mb-2 block text-xs font-semibold text-[#1D1819]">
            Default Sample Size Formula
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1">
            {(['Yamane', 'Fisher', 'Cochran'] as SampleFormula[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setForm((p) => ({ ...p, defaultFormula: f }))}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                  form.defaultFormula === f
                    ? 'bg-[#6D1B2A] text-white'
                    : 'text-[#655B5D] hover:text-[#1D1819]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-[#655B5D]">
            Yamane is recommended for finite populations under N = 100. Fisher applies finite-population correction when N &lt; 10,000.
          </p>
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
                  Works offline on Android and iPhone with instant access from your home screen.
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
