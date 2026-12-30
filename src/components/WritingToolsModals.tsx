import React, { useState } from 'react';
import { Loader2, Check, Sparkles, AlertTriangle } from 'lucide-react';
import {
  AuditIssue,
  DocumentSection,
  DraftDocument,
  StudyType,
} from '../types/kmtc';
import {
  cleanReferencesList,
  countWords,
  getActiveChapters,
  getChapterHeading,
  getBlueprintSections,
} from '../lib/kmtcRules';
import { ModalShell } from './ModalShell';

/* ============ TITLE HELPER ============ */
export const TitleHelperModal: React.FC<{
  draft: DraftDocument;
  onApplyTitle: (title: string) => void;
  onClose: () => void;
}> = ({ draft, onApplyTitle, onClose }) => {
  const [topic, setTopic] = useState(draft.metadata.exactTitle);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    critique: string;
    wordCount: number;
    suggestions: Array<{ title: string; wordCount: number; rationale: string }>;
  } | null>(null);

  const runHelper = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/generate-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'title-helper',
          metadata: draft.metadata,
          extraInput: topic,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Title analysis failed.');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyse title.');
    } finally {
      setLoading(false);
    }
  };

  const words = countWords(topic);

  return (
    <ModalShell
      title="Title Helper"
      subtitle="Craft focused 15–20 word KMTC titles (check checklist limit of 15 words if required by your dept)"
      onClose={onClose}
      wide
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium">
            Close
          </button>
          <button
            type="button"
            disabled={!topic.trim()}
            onClick={() => {
              onApplyTitle(topic.trim());
              onClose();
            }}
            className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white disabled:opacity-45"
          >
            Save Current Title
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1.5 flex justify-between text-xs font-semibold text-[#1D1819]">
            <span>Your Working Title or Topic Idea</span>
            <span className={`font-mono ${words >= 15 && words <= 20 ? 'text-emerald-700' : 'text-[#9B7B3C]'}`}>
              {words} words
            </span>
          </span>
          <textarea
            rows={3}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Paste your draft title or rough topic here…"
            className="w-full rounded-xl border border-stone-300 p-3 text-sm focus:border-[#6D1B2A] focus:outline-none"
          />
        </label>
        <button
          type="button"
          disabled={loading || !topic.trim()}
          onClick={runHelper}
          className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          Audit & Suggest 15–20 Word Titles
        </button>
        {error && <p className="text-xs text-red-700">{error}</p>}
        {result && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] p-3.5 text-xs text-[#543E14]">
              <strong>Audit ({result.wordCount} words):</strong> {result.critique}
            </div>
            <div className="space-y-2.5">
              {result.suggestions.map((s, idx) => (
                <div key={idx} className="rounded-xl border border-stone-200 bg-white p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-[#1D1819]">{s.title}</p>
                    <span className="shrink-0 font-mono text-xs text-[#655B5D]">{s.wordCount}w</span>
                  </div>
                  <p className="mt-1 text-xs text-[#655B5D]">{s.rationale}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setTopic(s.title);
                      onApplyTitle(s.title);
                      onClose();
                    }}
                    className="mt-2.5 inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#F6ECEE] px-3 text-xs font-semibold text-[#6D1B2A] hover:bg-[#6D1B2A] hover:text-white transition-colors"
                  >
                    <Check className="h-3.5 w-3.5" /> Use this title
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* ============ REFERENCES MANAGER ============ */
export const ReferencesModal: React.FC<{
  draft: DraftDocument;
  onSave: (refs: string[]) => void;
  onClose: () => void;
}> = ({ draft, onSave, onClose }) => {
  const [rawText, setRawText] = useState(draft.references.join('\n'));
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const localClean = () => {
    const { cleaned, removedCount } = cleanReferencesList(rawText);
    setRawText(cleaned.join('\n'));
    setStatus(`Sorted A–Z and cleaned (${removedCount} junk/duplicate line(s) removed).`);
  };

  const smartClean = async () => {
    setLoading(true);
    setError('');
    setStatus('');
    try {
      const res = await fetch('/api/generate-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'clean-references',
          metadata: draft.metadata,
          extraInput: rawText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reference cleanup failed.');
      const list = Array.isArray(data.cleaned) ? data.cleaned : [];
      setRawText(list.join('\n'));
      setStatus(`APA A–Z formatted (${data.removedCount ?? 0} invalid line(s) removed). ${data.notes ?? ''}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clean references.');
    } finally {
      setLoading(false);
    }
  };

  const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);

  return (
    <ModalShell
      title="References Manager"
      subtitle="APA 7th · Alphabetical A–Z · Single-spaced · Hanging indent · Junk stripped"
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#655B5D] tabular-nums">{lines.length} reference(s)</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const { cleaned } = cleanReferencesList(rawText);
                onSave(cleaned);
                onClose();
              }}
              className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white"
            >
              Save A–Z List
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-[#655B5D]">
          Paste one reference per line. Placeholders like <span className="font-mono">[insert ...]</span>, UI labels, and frequency lines are automatically stripped.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={localClean}
            className="min-h-[42px] rounded-xl border border-[#6D1B2A] px-3.5 text-xs font-semibold text-[#6D1B2A] hover:bg-[#F6ECEE]"
          >
            Quick Clean & Sort A–Z
          </button>
          <button
            type="button"
            disabled={loading || !rawText.trim()}
            onClick={smartClean}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Deep APA Format & Clean
          </button>
        </div>
        {status && <p className="text-xs font-medium text-emerald-700">{status}</p>}
        {error && <p className="text-xs text-red-700">{error}</p>}
        <textarea
          rows={11}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="World Health Organization. (2023). Title of report. WHO Press."
          className="w-full rounded-xl border border-stone-300 p-3 font-serif text-xs leading-relaxed focus:border-[#6D1B2A] focus:outline-none"
        />
      </div>
    </ModalShell>
  );
};

/* ============ CHAPTER 5 MAKER ============ */
export const Chapter5Modal: React.FC<{
  draft: DraftDocument;
  onSaveSections: (updates: Array<{ id: string; content: string }>) => void;
  onClose: () => void;
}> = ({ draft, onSaveSections, onClose }) => {
  const existing = (num: string) => draft.sections.find((s) => s.number === num)?.content ?? '';
  const [discussion, setDiscussion] = useState(existing('5.1'));
  const [conclusion, setConclusion] = useState(existing('5.2'));
  const [recommendations, setRecommendations] = useState(existing('5.3'));
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const generateCh5 = async () => {
    setLoading(true);
    setError('');
    try {
      const ch4Summary = draft.chapter4Tables
        .map((t) => `Table ${t.number}: ${t.title} — ${t.rows.map((r) => `${r.category}: ${r.frequency}`).join(', ')}`)
        .join('\n');
      const res = await fetch('/api/generate-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'chapter5',
          metadata: draft.metadata,
          context: `Objectives:\n${draft.specificObjectives.join('\n')}\n\nChapter 4 findings:\n${ch4Summary}`,
          extraInput: notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate Chapter 5.');
      setDiscussion(data.discussion ?? '');
      setConclusion(data.conclusion ?? '');
      setRecommendations(`${data.recommendations ?? ''}\n\n${data.furtherResearch ?? ''}`.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation error.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title="Chapter 5 Maker"
      subtitle="Discussion, Conclusions & Recommendations (past tense, linked to objectives)"
      onClose={onClose}
      wide
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveSections([
                { id: '5.1', content: discussion },
                { id: '5.2', content: conclusion },
                { id: '5.3', content: recommendations },
              ]);
              onClose();
            }}
            className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white"
          >
            Save Chapter 5
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-stone-200 bg-[#FAF8F6] p-3.5">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional key findings or policy recommendations to highlight…"
            className="min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
          />
          <button
            type="button"
            disabled={loading}
            onClick={generateCh5}
            className="mt-2.5 flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-4 text-xs font-semibold text-white disabled:opacity-50"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Generate Draft from Objectives & Chapter 4
          </button>
          {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold">5.1 Discussion</span>
          <textarea rows={5} value={discussion} onChange={(e) => setDiscussion(e.target.value)} className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold">5.2 Conclusion</span>
          <textarea rows={4} value={conclusion} onChange={(e) => setConclusion(e.target.value)} className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold">5.3 Recommendations</span>
          <textarea rows={4} value={recommendations} onChange={(e) => setRecommendations(e.target.value)} className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed" />
        </label>
      </div>
    </ModalShell>
  );
};

/* ============ FIX DOCUMENT (AUDIT) ============ */
export const FixDocumentModal: React.FC<{
  draft: DraftDocument;
  onApplyAbstract: (abstract: string) => void;
  onClose: () => void;
}> = ({ draft, onApplyAbstract, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [audit, setAudit] = useState<{
    summary: string;
    issues: AuditIssue[];
    fixedAbstract: string;
  } | null>(null);

  const runAudit = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/fix-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metadata: draft.metadata,
          sections: draft.sections,
          abstract: draft.abstract,
          references: draft.references,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document audit failed.');
      setAudit(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to audit document.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title="Fix Document & Rule Check"
      subtitle={`Audits heading order, British spelling, ${draft.metadata.studyType === 'Proposal' ? 'future' : 'past'} tense & May 2024 rules`}
      onClose={onClose}
      wide
      footer={
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-5 text-sm font-medium">
            Close
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <button
          type="button"
          disabled={loading}
          onClick={runAudit}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {loading ? 'Auditing against KMTC May 2024…' : 'Run Full Order, Spelling & Rule Check'}
        </button>
        {error && <p className="text-xs text-red-700">{error}</p>}
        {audit && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] p-3.5 text-xs text-[#543E14]">
              {audit.summary}
            </div>
            {audit.fixedAbstract && audit.fixedAbstract.trim() && (
              <div className="rounded-xl border border-stone-200 bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1D1819]">
                    Suggested Abstract Fix ({countWords(audit.fixedAbstract)} words)
                  </span>
                  <button
                    type="button"
                    onClick={() => onApplyAbstract(audit.fixedAbstract)}
                    className="rounded-lg bg-[#6D1B2A] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Apply Fix
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#655B5D]">{audit.fixedAbstract}</p>
              </div>
            )}
            <div className="space-y-2">
              {audit.issues.map((issue, idx) => (
                <div key={idx} className="rounded-xl border border-stone-200 bg-[#FAF8F6] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1819]">
                      <AlertTriangle className="h-3.5 w-3.5 text-[#9B7B3C]" />
                      {issue.category} · {issue.location}
                    </span>
                    <span className="text-[11px] font-medium uppercase text-[#655B5D]">
                      {issue.severity}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#1D1819]">{issue.description}</p>
                  <p className="mt-1 text-xs text-[#6D1B2A]">Fix: {issue.suggestion}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* ============ CHAPTER / PROPOSAL / DISSERTATION STUDIO ============ */
export const ChapterStudioModal: React.FC<{
  mode: 'chapter-builder' | 'proposal-mode' | 'dissertation-mode' | 'complete-proposal';
  draft: DraftDocument;
  onUpdateDraft: (updater: (d: DraftDocument) => DraftDocument) => void;
  onClose: () => void;
}> = ({ mode, draft, onUpdateDraft, onClose }) => {
  const targetType: StudyType =
    mode === 'proposal-mode'
      ? 'Proposal'
      : mode === 'dissertation-mode'
      ? 'Dissertation'
      : draft.metadata.studyType;

  const activeChapters = getActiveChapters(targetType);
  const [selectedCh, setSelectedCh] = useState<number>(
    mode === 'complete-proposal' ? 4 : 1
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const ensureModeSwitch = (st: StudyType) => {
    onUpdateDraft((prev) => {
      const existingById = new Map(prev.sections.map((s) => [s.id, s]));
      const blueprint = getBlueprintSections(st).map((b) => existingById.get(b.id) ?? b);
      return {
        ...prev,
        metadata: { ...prev.metadata, studyType: st },
        sections: blueprint,
      };
    });
  };

  const generateChapter = async (ch: number) => {
    setLoading(true);
    setError('');
    setStatus('');
    try {
      const chHeading = getChapterHeading(ch, targetType);
      const res = await fetch('/api/generate-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'draft-chapter',
          metadata: { ...draft.metadata, studyType: targetType },
          context: `Existing title: ${draft.metadata.exactTitle}\nObjectives: ${draft.specificObjectives.join('; ')}\nSample size: ${draft.metadata.sampleSizeFormula} N=${draft.metadata.targetPopulationN} n=${draft.metadata.calculatedSampleN}\nExisting prose summary: ${draft.sections.filter((s) => s.content.trim()).map((s) => s.number + ' ' + s.heading).join(', ')}`,
          extraInput: chHeading,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not draft chapter.');
      const incoming = (data.sections ?? []) as Array<{ id?: string; chapter: number; heading: string; content: string }>;
      onUpdateDraft((prev) => {
        const nextSections: DocumentSection[] = [...prev.sections];
        incoming.forEach((sec, idx) => {
          const num = `${ch}.${idx + 1}`;
          const existingIdx = nextSections.findIndex((x) => x.id === sec.id || x.number === num);
          const item: DocumentSection = {
            id: sec.id || num,
            chapter: ch,
            number: num,
            heading: sec.heading,
            content: sec.content,
          };
          if (existingIdx >= 0) nextSections[existingIdx] = item;
          else nextSections.push(item);
        });
        return {
          ...prev,
          metadata: { ...prev.metadata, studyType: targetType },
          sections: nextSections,
          updatedAt: new Date().toISOString(),
        };
      });
      setStatus(`${chHeading} drafted cleanly. ${data.summaryNote ?? ''}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Drafting failed.');
    } finally {
      setLoading(false);
    }
  };

  const chSections = draft.sections.filter((s) => s.chapter === selectedCh);

  const modalTitle =
    mode === 'proposal-mode'
      ? 'Proposal Mode (Cover + Ch 1–3)'
      : mode === 'dissertation-mode'
      ? 'Full Project / Dissertation'
      : mode === 'complete-proposal'
      ? 'Complete My Proposal'
      : 'Chapter by Chapter Builder';

  return (
    <ModalShell
      title={modalTitle}
      subtitle={`KMTC May 2024 · ${targetType === 'Proposal' ? 'Future tense · ≤15p / ≤4,500w' : 'Past tense · ≤30p / ≤9,000w'}`}
      onClose={onClose}
      wide
      footer={
        <div className="flex justify-end gap-2">
          {draft.metadata.studyType !== targetType && (
            <button
              type="button"
              onClick={() => ensureModeSwitch(targetType)}
              className="min-h-[44px] rounded-xl border border-[#C5A059] bg-[#FBF6EB] px-4 text-xs font-semibold text-[#543E14]"
            >
              Switch Draft to {targetType}
            </button>
          )}
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white">
            Done
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Preliminary Fields for Dissertation / Abstract */}
        <div className="space-y-3 rounded-2xl border border-stone-200 bg-[#FAF8F6] p-4">
          <label className="block">
            <span className="mb-1 flex justify-between text-xs font-semibold text-[#1D1819]">
              <span>Abstract (single-spaced unparagraphed block)</span>
              <span className={`font-mono ${countWords(draft.abstract) > 350 ? 'text-red-700' : 'text-[#655B5D]'}`}>
                {countWords(draft.abstract)}/350 words
              </span>
            </span>
            <textarea
              rows={3}
              value={draft.abstract}
              onChange={(e) => onUpdateDraft((p) => ({ ...p, abstract: e.target.value }))}
              placeholder="Single block summary covering problem, methods, and key points…"
              className="w-full rounded-xl border border-stone-300 bg-white p-2.5 text-xs"
            />
          </label>
          <input
            type="text"
            value={draft.keywords}
            onChange={(e) => onUpdateDraft((p) => ({ ...p, keywords: e.target.value }))}
            placeholder="Key words (3 to 8 keywords, comma-separated)"
            className="min-h-[40px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
          />
          {targetType !== 'Proposal' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 flex justify-between text-xs font-semibold">
                  <span>Dedication</span>
                  <span className="font-mono text-[#655B5D]">{countWords(draft.dedication)}/25w</span>
                </span>
                <textarea
                  rows={2}
                  value={draft.dedication}
                  onChange={(e) => onUpdateDraft((p) => ({ ...p, dedication: e.target.value }))}
                  className="w-full rounded-xl border border-stone-300 bg-white p-2 text-xs"
                />
              </label>
              <label className="block">
                <span className="mb-1 flex justify-between text-xs font-semibold">
                  <span>Acknowledgement</span>
                  <span className="font-mono text-[#655B5D]">{countWords(draft.acknowledgement)}/200w</span>
                </span>
                <textarea
                  rows={2}
                  value={draft.acknowledgement}
                  onChange={(e) => onUpdateDraft((p) => ({ ...p, acknowledgement: e.target.value }))}
                  className="w-full rounded-xl border border-stone-300 bg-white p-2 text-xs"
                />
              </label>
            </div>
          )}
        </div>

        {/* Chapter Switcher */}
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-stone-100 p-1">
          {activeChapters.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setSelectedCh(ch)}
              className={`min-h-[40px] flex-1 rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                selectedCh === ch ? 'bg-[#6D1B2A] text-white' : 'text-[#655B5D] hover:text-[#1D1819]'
              }`}
            >
              Ch {ch}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#1D1819]">
            {getChapterHeading(selectedCh, targetType)}
          </h3>
          <button
            type="button"
            disabled={loading}
            onClick={() => generateChapter(selectedCh)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Draft Chapter {selectedCh}
          </button>
        </div>

        {status && <p className="text-xs font-medium text-emerald-700">{status}</p>}
        {error && <p className="text-xs text-red-700">{error}</p>}

        <div className="space-y-3">
          {chSections.map((sec) => (
            <div key={sec.id} className="rounded-xl border border-stone-200 bg-white p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1D1819]">
                  {sec.number} {sec.heading}
                </span>
                <span className="font-mono text-[11px] text-[#655B5D]">
                  {countWords(sec.content)} words
                </span>
              </div>
              <textarea
                rows={4}
                value={sec.content}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateDraft((prev) => ({
                    ...prev,
                    sections: prev.sections.map((s) =>
                      s.id === sec.id ? { ...s, content: val } : s
                    ),
                    updatedAt: new Date().toISOString(),
                  }));
                }}
                placeholder={`Write continuous academic prose for ${sec.heading}…`}
                className="w-full rounded-lg border border-stone-200 p-2.5 text-xs leading-relaxed focus:border-[#6D1B2A] focus:outline-none"
              />
            </div>
          ))}
        </div>
      </div>
    </ModalShell>
  );
};
