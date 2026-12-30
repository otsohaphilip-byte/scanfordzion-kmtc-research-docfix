import React, { useState } from 'react';
import { Loader2, Check, Sparkles, AlertTriangle, FileText } from 'lucide-react';
import {
  AuditIssue,
  DocumentSection,
  DraftDocument,
  StudyType,
} from '../types/kmtc';
import {
  MAX_APA_REFERENCES,
  cleanReferencesList,
  computeComplianceChecks,
  countWords,
  getActiveChapters,
  getBlueprintSections,
  getChapterHeading,
  isUnverifiedReference,
  parseApaReferenceSegments,
  sanitizeAndOrderSections,
  stripForeignHeadingsFromProse,
  uid,
} from '../lib/kmtcRules';
import { generateCompleteChapter4And5 } from '../lib/generators';
import { safeFetchJson } from '../lib/safeJson';
import { ModalShell } from './ModalShell';

/* ============ TITLE HELPER + TITLE-ONLY FULL DRAFT MODE ============ */
export const TitleHelperModal: React.FC<{
  draft: DraftDocument;
  onApplyTitle: (title: string) => void;
  onTitleOnlyGenerate: (title: string, generatedPayload: Record<string, unknown>) => void;
  onInstantTitleProposal?: (title: string) => void;
  onOpenTitleBank?: () => void;
  onClose: () => void;
}> = ({ draft, onApplyTitle, onTitleOnlyGenerate, onInstantTitleProposal, onOpenTitleBank, onClose }) => {
  const [topic, setTopic] = useState(draft.metadata.exactTitle);
  const [loading, setLoading] = useState(false);
  const [fullLoading, setFullLoading] = useState(false);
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
      const res = await safeFetchJson<{
        critique: string;
        wordCount: number;
        suggestions: Array<{ title: string; wordCount: number; rationale: string }>;
      }>(
        '/api/generate-section',
        {
          method: 'POST',
          body: JSON.stringify({
            task: 'title-helper',
            metadata: draft.metadata,
            extraInput: topic,
          }),
        },
        'TitleHelperModal.runHelper'
      );
      if (!res.ok || !res.data) throw new Error(res.error || 'Title analysis failed.');
      setResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyse title.');
    } finally {
      setLoading(false);
    }
  };

  const runTitleOnlyFullDraft = async () => {
    if (!topic.trim()) return;
    setFullLoading(true);
    setError('');
    try {
      const res = await safeFetchJson<Record<string, unknown>>(
        '/api/generate-section',
        {
          method: 'POST',
          body: JSON.stringify({
            task: 'title-only-full-draft',
            metadata: { ...draft.metadata, exactTitle: topic.trim() },
            extraInput: topic.trim(),
          }),
        },
        'TitleHelperModal.runTitleOnlyFullDraft'
      );
      if (!res.ok || !res.data) throw new Error(res.error || 'Title-only full draft failed.');
      onTitleOnlyGenerate(topic.trim(), res.data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate full draft.');
    } finally {
      setFullLoading(false);
    }
  };

  const words = countWords(topic);

  return (
    <ModalShell
      title="Title Helper & Title-Only Draft"
      subtitle="Craft 15–20 word KMTC titles or generate a complete draft directly from a title"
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
              {words} words (target: 15–20)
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
        <div className="flex flex-wrap gap-2">
          {onInstantTitleProposal && (
            <button
              type="button"
              disabled={loading || fullLoading || !topic.trim()}
              onClick={() => {
                onInstantTitleProposal(topic.trim());
                onClose();
              }}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6D1B2A] px-4 text-sm font-bold text-white hover:bg-[#541420] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              Generate Complete Proposal (Instant)
            </button>
          )}
          <button
            type="button"
            disabled={loading || fullLoading || !topic.trim()}
            onClick={runHelper}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#6D1B2A] bg-white px-4 text-sm font-semibold text-[#6D1B2A] hover:bg-[#F6ECEE] disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Suggest 15–20 Word Titles
          </button>
          <button
            type="button"
            disabled={fullLoading || loading || !topic.trim()}
            onClick={runTitleOnlyFullDraft}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#C5A059] bg-[#FBF6EB] px-4 text-sm font-semibold text-[#543E14] disabled:opacity-50"
          >
            {fullLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {fullLoading ? 'Generating AI Draft…' : 'AI Title-Only Polish'}
          </button>
          {onOpenTitleBank && (
            <button
              type="button"
              onClick={onOpenTitleBank}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#6D1B2A]/30 bg-white px-4 text-sm font-semibold text-[#6D1B2A] hover:bg-[#F6ECEE]"
            >
              Browse Title Bank
            </button>
          )}
        </div>
        <p className="text-[11px] text-[#655B5D]">
          <strong>Generate Complete Proposal (Instant)</strong> creates Cover Page, Abstract, Chapters 1–3, strictly <strong>10 APA references (with italics)</strong>, <strong>20 objective-aligned questionnaires</strong>, sample size <span className="font-mono">n &lt; 100</span>, Budget &amp; Gantt chart immediately without waiting on an LLM. Existing student details are preserved (never defaults to Clinical Medicine).
        </p>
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
                    }}
                    className="mt-2.5 inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#F6ECEE] px-3 text-xs font-semibold text-[#6D1B2A] hover:bg-[#6D1B2A] hover:text-white transition-colors"
                  >
                    <Check className="h-3.5 w-3.5" /> Select this title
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

  const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);
  const unverified = lines.filter(isUnverifiedReference);
  const previewRefs = lines.slice(0, MAX_APA_REFERENCES);

  const localClean = () => {
    const { cleaned, removedCount, trimmedOverCap } = cleanReferencesList(rawText);
    setRawText(cleaned.join('\n'));
    const extra =
      trimmedOverCap > 0
        ? ` Kept the ${MAX_APA_REFERENCES} most relevant references (trimmed ${trimmedOverCap} over the strict cap of ${MAX_APA_REFERENCES}).`
        : '';
    setStatus(`Sorted A–Z and cleaned (${removedCount} junk/duplicate line(s) removed).${extra}`);
  };

  const smartClean = async () => {
    setLoading(true);
    setError('');
    setStatus('');
    try {
      const res = await safeFetchJson<{
        cleaned?: string[];
        removedCount?: number;
        notes?: string;
      }>(
        '/api/generate-section',
        {
          method: 'POST',
          body: JSON.stringify({
            task: 'clean-references',
            metadata: draft.metadata,
            extraInput: rawText,
          }),
        },
        'ReferencesModal.smartClean'
      );
      if (!res.ok || !res.data) throw new Error(res.error || 'Reference cleanup failed.');
      const list = Array.isArray(res.data.cleaned) ? res.data.cleaned : [];
      setRawText(list.join('\n'));
      setStatus(`APA A–Z formatted (${res.data.removedCount ?? 0} invalid line(s) removed). ${res.data.notes ?? ''}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clean references.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title="References Manager (Max 10)"
      subtitle="APA 7th · Strictly max 10 references · A–Z · Italics (journals, books & volumes) · Hanging indent"
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`text-xs font-medium tabular-nums ${lines.length > 0 && lines.length <= MAX_APA_REFERENCES && unverified.length === 0 ? 'text-emerald-700' : lines.length > MAX_APA_REFERENCES ? 'text-red-700' : 'text-[#6D1B2A]'}`}>
            {lines.length}/{MAX_APA_REFERENCES} ref(s){lines.length > MAX_APA_REFERENCES ? ` · will keep top ${MAX_APA_REFERENCES}` : ''}{unverified.length > 0 ? ` · ${unverified.length} unverified` : ''}
          </span>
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
          Paste one APA reference per line. Entries lacking a publication year or containing stray placeholder tags are flagged automatically before export.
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
            Deep APA Format & Audit
          </button>
        </div>
        {unverified.length > 0 && (
          <div className="rounded-xl border border-[#C5A059]/45 bg-[#FBF6EB] p-3 text-xs text-[#543E14]">
            <strong>{unverified.length} unverified/incomplete reference(s) detected:</strong> Verify author, year, and source before submission.
          </div>
        )}
        {status && <p className="text-xs font-medium text-emerald-700">{status}</p>}
        {error && <p className="text-xs text-red-700">{error}</p>}
        <textarea
          rows={8}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="World Health Organization. (2023). *Global report on health systems*. WHO Press."
          className="w-full rounded-xl border border-stone-300 p-3 font-serif text-xs leading-relaxed focus:border-[#6D1B2A] focus:outline-none"
        />
        {previewRefs.length > 0 && (
          <div className="rounded-xl border border-stone-200 bg-[#FAF8F6] p-3 space-y-2">
            <div className="text-[11px] font-semibold text-[#1D1819]">
              Formatted APA Italics Preview ({previewRefs.length}/{MAX_APA_REFERENCES})
            </div>
            <div className="space-y-1.5 font-serif text-xs leading-snug text-[#1D1819]">
              {previewRefs.map((ref, i) => (
                <p key={i} className="pl-5 -indent-5">
                  {parseApaReferenceSegments(ref).map((seg, si) =>
                    seg.italics ? <em key={si}>{seg.text}</em> : <React.Fragment key={si}>{seg.text}</React.Fragment>
                  )}
                </p>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* ============ CHAPTER 5 MAKER (STRICT 5.1 – 5.5) ============ */
export const Chapter5Modal: React.FC<{
  draft: DraftDocument;
  onSaveSections: (updates: Array<{ id: string; heading?: string; content: string }>) => void;
  onClose: () => void;
}> = ({ draft, onSaveSections, onClose }) => {
  const existing = (num: string) => draft.sections.find((s) => s.number === num)?.content ?? '';
  const collectSubSections = (prefix: string) =>
    draft.sections
      .filter((s) => s.chapter === 5 && s.number.startsWith(prefix + '.') && s.content.trim())
      .map((s) => `${s.heading}: ${s.content}`)
      .join('\n\n');

  const [intro, setIntro] = useState(existing('5.1'));
  const [discussion, setDiscussion] = useState(() =>
    [existing('5.2'), collectSubSections('5.2')].filter(Boolean).join('\n\n')
  );
  const [conclusions, setConclusions] = useState(() =>
    [existing('5.3'), collectSubSections('5.3')].filter(Boolean).join('\n\n')
  );
  const [recommendations, setRecommendations] = useState(() =>
    [existing('5.4'), collectSubSections('5.4')].filter(Boolean).join('\n\n')
  );
  const [summary, setSummary] = useState(existing('5.5'));
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const buildInstantCh5 = () => {
    setError('');
    const { ch5Sections } = generateCompleteChapter4And5(draft);
    const byNum = (num: string) => ch5Sections.find((s) => s.number === num)?.content ?? '';
    const subJoin = (prefix: string) =>
      ch5Sections
        .filter((s) => s.number.startsWith(prefix + '.'))
        .map((s) => `${s.number} ${s.heading}\n${s.content}`)
        .join('\n\n');

    setIntro(byNum('5.1'));
    setDiscussion([byNum('5.2'), subJoin('5.2')].filter(Boolean).join('\n\n'));
    setConclusions([byNum('5.3'), subJoin('5.3')].filter(Boolean).join('\n\n'));
    setRecommendations([byNum('5.4'), subJoin('5.4')].filter(Boolean).join('\n\n'));
    setSummary(byNum('5.5'));
    setStatus('Built Chapter 5 (5.1–5.5) instantly from your Chapter 4 findings and objectives.');
  };

  const generateCh5 = async () => {
    setLoading(true);
    setError('');
    setStatus('');
    try {
      const ch4Summary = draft.chapter4Tables
        .map((t) => `Table ${t.number}: ${t.title} — ${t.rows.map((r) => `${r.category}: ${r.frequency}`).join(', ')}`)
        .join('\n');
      const res = await safeFetchJson<{
        introduction?: string;
        discussion?: string;
        conclusion?: string;
        recommendations?: string;
        furtherResearch?: string;
        summary?: string;
      }>(
        '/api/generate-section',
        {
          method: 'POST',
          body: JSON.stringify({
            task: 'chapter5',
            metadata: draft.metadata,
            context: `Objectives:\n${draft.specificObjectives.join('\n')}\n\nAbstract:\n${draft.abstract}\n\nChapter 4 findings (n=${draft.metadata.calculatedSampleN || 'unset'}):\n${ch4Summary}`,
            extraInput: notes,
          }),
        },
        'Chapter5Modal.generateCh5'
      );
      if (!res.ok || !res.data) throw new Error(res.error || 'Could not polish Chapter 5.');
      if (res.data.introduction) setIntro(res.data.introduction);
      if (res.data.discussion) setDiscussion(res.data.discussion);
      if (res.data.conclusion) setConclusions(res.data.conclusion);
      setRecommendations(
        `${res.data.recommendations ?? ''}\n\n${res.data.furtherResearch ?? ''}`.trim() || recommendations
      );
      if (res.data.summary) setSummary(res.data.summary);
      setStatus('AI polished Chapter 5 prose.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation error.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title="Chapter 5 Maker"
      subtitle="Strict KMTC order: 5.1 Introduction · 5.2 Discussion · 5.3 Conclusions · 5.4 Recommendations · 5.5 Summary"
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
                { id: '5.1', heading: 'Introduction', content: intro },
                { id: '5.2', heading: 'Discussion', content: discussion },
                { id: '5.3', heading: 'Conclusions', content: conclusions },
                { id: '5.4', heading: 'Recommendations', content: recommendations },
                { id: '5.5', heading: 'Summary', content: summary },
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
        <div className="rounded-xl border border-stone-200 bg-[#FAF8F6] p-3.5 space-y-2.5">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional key findings or policy recommendations to highlight…"
            className="min-h-[42px] w-full rounded-xl border border-stone-300 bg-white px-3 text-xs"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={buildInstantCh5}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-4 text-xs font-semibold text-white hover:bg-[#541420]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Build from Chapter 4 (Instant)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={generateCh5}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#C5A059] bg-[#FBF6EB] px-4 text-xs font-semibold text-[#543E14] disabled:opacity-50"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Optional AI Polish
            </button>
          </div>
          {status && <p className="text-xs font-medium text-emerald-700">{status}</p>}
          {error && <p className="text-xs text-red-700">{error}</p>}
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold">5.1 Introduction</span>
          <textarea rows={3} value={intro} onChange={(e) => setIntro(e.target.value)} className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold">5.2 Discussion</span>
          <textarea rows={5} value={discussion} onChange={(e) => setDiscussion(e.target.value)} className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold">5.3 Conclusions</span>
          <textarea rows={4} value={conclusions} onChange={(e) => setConclusions(e.target.value)} className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold">5.4 Recommendations</span>
          <textarea rows={4} value={recommendations} onChange={(e) => setRecommendations(e.target.value)} className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold">5.5 Summary</span>
          <textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} className="w-full rounded-xl border border-stone-300 p-3 text-xs leading-relaxed" />
        </label>
      </div>
    </ModalShell>
  );
};

/* ============ FIX DOCUMENT (AUDIT + LIVE COMPLIANCE CHECK) ============ */
export const FixDocumentModal: React.FC<{
  draft: DraftDocument;
  internalDraftPct: number;
  internalHumanizationPct: number;
  onApplyAbstract: (abstract: string) => void;
  onClose: () => void;
}> = ({ draft, internalDraftPct, internalHumanizationPct, onApplyAbstract, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [audit, setAudit] = useState<{
    summary: string;
    issues: AuditIssue[];
    fixedAbstract: string;
  } | null>(null);

  const complianceItems = computeComplianceChecks(draft, internalDraftPct, internalHumanizationPct);

  const runAudit = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await safeFetchJson<{
        summary: string;
        issues: AuditIssue[];
        fixedAbstract: string;
      }>(
        '/api/fix-document',
        {
          method: 'POST',
          body: JSON.stringify({
            metadata: draft.metadata,
            sections: draft.sections,
            abstract: draft.abstract,
            references: draft.references,
          }),
        },
        'FixDocumentModal.runAudit'
      );
      if (!res.ok || !res.data) throw new Error(res.error || 'Document audit failed.');
      setAudit(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to audit document.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title="Fix Document & Compliance Check"
      subtitle={`Order, spelling, length caps, citations, plagiarism ceiling & ${draft.metadata.studyType === 'Proposal' ? 'future' : 'past'} tense`}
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
        <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white px-4">
          {complianceItems.map((c) => (
            <div key={c.id} className="flex items-start justify-between gap-3 py-3 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-[#1D1819]">{c.label}</div>
                <div className="mt-0.5 text-[#655B5D]">{c.rule}</div>
              </div>
              <div className="shrink-0 text-right">
                <span
                  className={`font-semibold ${
                    c.status === 'pass'
                      ? 'text-emerald-700'
                      : c.status === 'fail'
                      ? 'text-red-700'
                      : 'text-[#9B7B3C]'
                  }`}
                >
                  {c.status === 'pass' ? '✓ Pass' : c.status === 'fail' ? '✕ Over/Missing' : 'Review'}
                </span>
                <div className="mt-0.5 font-mono text-[11px] text-[#655B5D]">{c.actual}</div>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={runAudit}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#6D1B2A] px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {loading ? 'Auditing prose & rules…' : 'Run Deep Order, Spelling & Citation Audit'}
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
  onLogAction: (action: string, status: 'generated' | 'saved') => void;
  onClose: () => void;
}> = ({ mode, draft, onUpdateDraft, onLogAction, onClose }) => {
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
      const res = await safeFetchJson<{
        sections?: Array<{ id?: string; chapter: number; heading: string; content: string }>;
        summaryNote?: string;
      }>(
        '/api/generate-section',
        {
          method: 'POST',
          body: JSON.stringify({
            task: 'draft-chapter',
            metadata: { ...draft.metadata, studyType: targetType },
            context: `Existing title: ${draft.metadata.exactTitle}\nObjectives: ${draft.specificObjectives.join('; ')}\nSample size: ${draft.metadata.sampleSizeFormula} N=${draft.metadata.targetPopulationN} n=${draft.metadata.calculatedSampleN}\nExisting prose summary: ${draft.sections.filter((s) => s.content.trim()).map((s) => s.number + ' ' + s.heading).join(', ')}`,
            extraInput: chHeading,
          }),
        },
        'GenerateModeModal.generateChapter'
      );
      if (!res.ok || !res.data) throw new Error(res.error || 'Could not draft chapter.');
      const incoming = res.data.sections ?? [];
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
            content: stripForeignHeadingsFromProse(sec.content || '', ch),
          };
          if (existingIdx >= 0) nextSections[existingIdx] = item;
          else nextSections.push(item);
        });
        return {
          ...prev,
          metadata: { ...prev.metadata, studyType: targetType },
          sections: sanitizeAndOrderSections(nextSections, targetType),
          updatedAt: new Date().toISOString(),
        };
      });
      onLogAction(`Drafted Chapter ${ch} (${targetType})`, 'generated');
      setStatus(`${chHeading} drafted cleanly. ${res.data.summaryNote ?? ''}`);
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
                placeholder="Brief dedication (≤25 words)"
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
                placeholder="One short paragraph thanking only your college/campus for academic support (no supervisors or blank dashes)"
                className="w-full rounded-xl border border-stone-300 bg-white p-2 text-xs"
              />
            </label>
          </div>
          <p className="text-[11px] text-[#655B5D]">
            Tip: Add alphabetical abbreviations (e.g., FP, ERC, MCH) only for terms used in your text.
          </p>
          <button
            type="button"
            onClick={() =>
              onUpdateDraft((p) => ({
                ...p,
                abbreviations: [...p.abbreviations, { id: uid('ab'), term: '', meaning: '' }],
              }))
            }
            className="text-xs font-semibold text-[#6D1B2A] hover:underline"
          >
            + Add Abbreviation ({draft.abbreviations.length})
          </button>
          {draft.abbreviations.length > 0 && (
            <div className="space-y-1.5">
              {draft.abbreviations.map((ab) => (
                <div key={ab.id} className="flex gap-2">
                  <input
                    type="text"
                    value={ab.term}
                    onChange={(e) =>
                      onUpdateDraft((p) => ({
                        ...p,
                        abbreviations: p.abbreviations.map((x) =>
                          x.id === ab.id ? { ...x, term: e.target.value } : x
                        ),
                      }))
                    }
                    placeholder="Acronym"
                    className="w-24 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={ab.meaning}
                    onChange={(e) =>
                      onUpdateDraft((p) => ({
                        ...p,
                        abbreviations: p.abbreviations.map((x) =>
                          x.id === ab.id ? { ...x, meaning: e.target.value } : x
                        ),
                      }))
                    }
                    placeholder="Full meaning"
                    className="flex-1 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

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
