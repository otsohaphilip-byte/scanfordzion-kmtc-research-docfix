import React, { useMemo, useState } from 'react';
import { Lock, Search, Check } from 'lucide-react';
import { MetadataState, StudyType } from '../types/kmtc';
import { KMTC_AWARD_LEVELS, KMTC_CAMPUSES, KMTC_PROGRAMMES } from '../data/kmtcCourses';
import { KMTC_INSTITUTION, cleanAwardLevel, countWords, stripDepartmentPrefix, stripProgrammePrefix } from '../lib/kmtcRules';
import { ModalShell } from './ModalShell';

interface MetadataModalProps {
  metadata: MetadataState;
  fileName: string;
  onSave: (nextMeta: MetadataState, nextFileName: string) => void;
  onClose: () => void;
}

export const MetadataModal: React.FC<MetadataModalProps> = ({
  metadata,
  fileName,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState<MetadataState>({ ...metadata });
  const [draftName, setDraftName] = useState(fileName);
  const [courseSearch, setCourseSearch] = useState('');
  const [showCourseList, setShowCourseList] = useState(false);

  const filteredProgrammes = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return KMTC_PROGRAMMES;
    return KMTC_PROGRAMMES.filter(
      (p) =>
        p.department.toLowerCase().includes(q) ||
        p.programme.toLowerCase().includes(q) ||
        p.awardLevels.some((a) => a.toLowerCase().includes(q))
    );
  }, [courseSearch]);

  const set = <K extends keyof MetadataState>(key: K, value: MetadataState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const titleWords = countWords(form.exactTitle);

  const inputClass =
    'min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-[#1D1819] placeholder:text-stone-400 focus:border-[#6D1B2A] focus:outline-none focus:ring-2 focus:ring-[#6D1B2A]/15';

  return (
    <ModalShell
      title="Locked Document Metadata"
      subtitle={`Institution locked to ${KMTC_INSTITUTION} · No logo inserted`}
      onClose={onClose}
      wide
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium text-[#1D1819] hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(
                {
                  ...form,
                  department: stripDepartmentPrefix(form.department),
                  awardLevel: cleanAwardLevel(form.awardLevel),
                  programmeFullName: stripProgrammePrefix(form.programmeFullName),
                  supervisor1Dept: stripDepartmentPrefix(form.supervisor1Dept),
                  supervisor2Dept: form.supervisor2Dept.trim(),
                },
                draftName.trim() || fileName
              );
              onClose();
            }}
            className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white hover:bg-[#541420]"
          >
            Save & Sync Metadata
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex items-start gap-2.5 rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] p-3 text-xs text-[#543E14]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9B7B3C]" />
          <span>
            Empty fields are never guessed or defaulted to Clinical Medicine. Complete every required field before exporting your final document.
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Study Type</span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1">
              {(['Proposal', 'Dissertation', 'Case Study'] as StudyType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => set('studyType', t)}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    form.studyType === t
                      ? 'bg-[#6D1B2A] text-white shadow-sm'
                      : 'text-[#655B5D] hover:text-[#1D1819]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#1D1819]">
              <span>Exact Research Title</span>
              <span className={`font-mono text-[11px] font-medium ${titleWords >= 15 && titleWords <= 20 ? 'text-emerald-700' : 'text-[#9B7B3C]'}`}>
                {titleWords} words (target: 15–20)
              </span>
            </span>
            <textarea
              rows={2}
              value={form.exactTitle}
              onChange={(e) => set('exactTitle', e.target.value)}
              placeholder="Enter exact focused study title including topic, population, and study site"
              className={inputClass}
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Draft Filename</span>
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="e.g., My_KMTC_Proposal_Draft"
              className={inputClass}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Student Full Name</span>
            <input
              type="text"
              value={form.studentName}
              onChange={(e) => set('studentName', e.target.value)}
              placeholder="As on college registration form"
              className={inputClass}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Admission / Reg. Number</span>
            <input
              type="text"
              value={form.admissionNumber}
              onChange={(e) => set('admissionNumber', e.target.value)}
              placeholder="e.g., D/XXXX/23001/001"
              className={`${inputClass} font-mono`}
            />
          </label>
        </div>

        {/* Searchable KMTC Department & Programme Selector */}
        <div className="space-y-3 rounded-2xl border border-stone-200 bg-[#FAF8F6] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1D1819]">
              KMTC Department & Programme Selector
            </span>
            <button
              type="button"
              onClick={() => setShowCourseList((v) => !v)}
              className="text-xs font-semibold text-[#6D1B2A] hover:underline"
            >
              {showCourseList ? 'Hide list' : 'Browse all courses'}
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={courseSearch}
              onFocus={() => setShowCourseList(true)}
              onChange={(e) => {
                setCourseSearch(e.target.value);
                setShowCourseList(true);
              }}
              placeholder="Search Nursing, Pharmacy, Med Lab, Ortho, Dental, Nutrition, Public Health…"
              className={`${inputClass} pl-10`}
            />
          </div>

          {showCourseList && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
              {filteredProgrammes.length === 0 ? (
                <p className="p-3 text-xs text-[#655B5D]">
                  No preset match. Type your exact department & programme manually below.
                </p>
              ) : (
                filteredProgrammes.map((opt) => {
                  const selected =
                    form.department === opt.department && form.programmeFullName === opt.programme;
                  return (
                    <button
                      key={`${opt.department}-${opt.programme}`}
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({
                          ...prev,
                          department: opt.department,
                          programmeFullName: opt.programme,
                          awardLevel: prev.awardLevel || opt.awardLevels[0] || '',
                        }));
                        setShowCourseList(false);
                        setCourseSearch('');
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[#F6ECEE]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#1D1819]">{opt.programme}</div>
                        <div className="truncate text-xs text-[#655B5D]">
                          {opt.department} · {opt.awardLevels.join(' / ')}
                        </div>
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0 text-[#6D1B2A]" />}
                    </button>
                  );
                })
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#655B5D]">Department (or custom)</span>
              <input
                type="text"
                value={form.department}
                onChange={(e) => set('department', e.target.value)}
                placeholder="Enter exact KMTC department"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#655B5D]">Full Programme Name (or custom)</span>
              <input
                type="text"
                value={form.programmeFullName}
                onChange={(e) => set('programmeFullName', e.target.value)}
                placeholder="e.g., Kenya Registered Community Health Nursing"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#655B5D]">Award Level</span>
              <select
                value={form.awardLevel}
                onChange={(e) => set('awardLevel', e.target.value)}
                className={inputClass}
              >
                <option value="">Select award level…</option>
                {KMTC_AWARD_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>{lvl}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#655B5D]">Cadre Term</span>
              <input
                type="text"
                value={form.cadreTerm}
                onChange={(e) => set('cadreTerm', e.target.value)}
                placeholder="Your exact cadre term"
                className={inputClass}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">KMTC Campus</span>
            <input
              list="kmtc-campus-list"
              type="text"
              value={form.campus}
              onChange={(e) => set('campus', e.target.value)}
              placeholder="Select or type campus"
              className={inputClass}
            />
            <datalist id="kmtc-campus-list">
              {KMTC_CAMPUSES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Study Site / Facility</span>
            <input
              type="text"
              value={form.studySite}
              onChange={(e) => set('studySite', e.target.value)}
              placeholder="Exact facility or county"
              className={inputClass}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Submission Date</span>
            <input
              type="text"
              value={form.submissionDate}
              onChange={(e) => set('submissionDate', e.target.value)}
              placeholder="e.g., May 2026"
              className={inputClass}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Number of Specific Objectives</span>
            <input
              type="number"
              min={1}
              max={8}
              value={form.objectiveCount}
              onChange={(e) => set('objectiveCount', Math.max(1, Math.min(8, Number(e.target.value) || 3)))}
              className={`${inputClass} tabular-nums`}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Lead Supervisor Name</span>
            <input
              type="text"
              value={form.supervisor1Name}
              onChange={(e) => set('supervisor1Name', e.target.value)}
              placeholder="e.g., Dr. / Mr. / Ms. Full Name"
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Lead Supervisor Department</span>
            <input
              type="text"
              value={form.supervisor1Dept}
              onChange={(e) => set('supervisor1Dept', e.target.value)}
              placeholder="Department name"
              className={inputClass}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Second Supervisor (External)</span>
            <input
              type="text"
              value={form.supervisor2Name}
              onChange={(e) => set('supervisor2Name', e.target.value)}
              placeholder="External supervisor full name"
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#1D1819]">Second Supervisor Affiliation</span>
            <input
              type="text"
              value={form.supervisor2Dept}
              onChange={(e) => set('supervisor2Dept', e.target.value)}
              placeholder="Institution / affiliation"
              className={inputClass}
            />
          </label>
        </div>
      </div>
    </ModalShell>
  );
};
