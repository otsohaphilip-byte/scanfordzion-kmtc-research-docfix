import React, { useMemo, useState } from 'react';
import { BookMarked, Check, MapPin, Search } from 'lucide-react';
import {
  MEDICAL_TITLE_BANK,
  TITLE_BANK_DEPARTMENTS,
  TitleBankItem,
} from '../data/medicalTitleBank';
import { countWords } from '../lib/kmtcRules';
import { ModalShell } from './ModalShell';

interface TitleBankModalProps {
  currentStudySite: string;
  currentDepartment: string;
  onUseTitle: (title: string, department: string, programme: string, studySite: string) => void;
  onClose: () => void;
}

export const TitleBankModal: React.FC<TitleBankModalProps> = ({
  currentStudySite,
  currentDepartment,
  onUseTitle,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('All Departments');
  const [studySiteInput, setStudySiteInput] = useState<string>(currentStudySite);

  const displaySite = studySiteInput.trim() || '[Study Site / Facility]';

  const filteredTitles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MEDICAL_TITLE_BANK.filter((item) => {
      if (selectedDept !== 'All Departments' && item.department !== selectedDept) return false;
      if (!q) return true;
      return (
        item.template.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q) ||
        item.programme.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [search, selectedDept]);

  const materialize = (item: TitleBankItem) =>
    item.template.replace(/\{SITE\}/g, displaySite).replace(/\s+/g, ' ').trim();

  return (
    <ModalShell
      title="Medical Research Title Bank"
      subtitle={`${MEDICAL_TITLE_BANK.length} KMTC-focused titles across ${TITLE_BANK_DEPARTMENTS.length - 1} clinical fields`}
      onClose={onClose}
      wide
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#655B5D]">
            Showing <strong>{filteredTitles.length}</strong> title(s)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-5 text-sm font-medium text-[#1D1819]"
          >
            Close
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#C5A059]/45 bg-[#FBF6EB] p-3.5 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#543E14]">
              <MapPin className="h-3.5 w-3.5 text-[#9B7B3C]" />
              Insert Your Study Site / Hospital
            </span>
            <input
              type="text"
              value={studySiteInput}
              onChange={(e) => setStudySiteInput(e.target.value)}
              placeholder="e.g., Kisumu County Referral Hospital"
              className="min-h-[42px] w-full rounded-xl border border-[#C5A059]/50 bg-white px-3 text-xs text-[#1D1819] focus:border-[#6D1B2A] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#543E14]">
              <Search className="h-3.5 w-3.5 text-[#9B7B3C]" />
              Keyword Search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sepsis, stroke, diabetes, fracture, KMC…"
              className="min-h-[42px] w-full rounded-xl border border-[#C5A059]/50 bg-white px-3 text-xs text-[#1D1819] focus:border-[#6D1B2A] focus:outline-none"
            />
          </label>
        </div>

        {/* Department filter chips */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {TITLE_BANK_DEPARTMENTS.map((dept) => {
            const active = selectedDept === dept;
            return (
              <button
                key={dept}
                type="button"
                onClick={() => setSelectedDept(dept)}
                className={`min-h-[36px] shrink-0 rounded-full px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#6D1B2A] text-white'
                    : 'border border-stone-200 bg-white text-[#655B5D] hover:border-[#C5A059]'
                }`}
              >
                {dept}
              </button>
            );
          })}
        </div>

        {currentDepartment && selectedDept === 'All Departments' && (
          <p className="text-[11px] text-[#655B5D]">
            Tip: Your draft department is <strong>{currentDepartment}</strong>. Use the filter pills above to narrow results.
          </p>
        )}

        <div className="space-y-2.5">
          {filteredTitles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-xs text-[#655B5D]">
              No matching research titles found. Try a broader keyword or switch to All Departments.
            </div>
          ) : (
            filteredTitles.map((item) => {
              const titleText = materialize(item);
              const wc = countWords(titleText);
              const inRange = wc >= 15 && wc <= 20;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 transition-colors hover:border-[#C5A059]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#6D1B2A]">
                      <BookMarked className="h-3.5 w-3.5" />
                      {item.department} · {item.awardHint}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        inRange ? 'text-emerald-700' : 'text-[#9B7B3C]'
                      }`}
                    >
                      {wc} words
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold leading-snug text-[#1D1819]">
                    {titleText}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="truncate text-[11px] text-[#655B5D]">{item.programme}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onUseTitle(
                          titleText,
                          item.department,
                          item.programme,
                          studySiteInput.trim()
                        );
                        onClose();
                      }}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#541420]"
                    >
                      <Check className="h-3.5 w-3.5" /> Use Title
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </ModalShell>
  );
};
