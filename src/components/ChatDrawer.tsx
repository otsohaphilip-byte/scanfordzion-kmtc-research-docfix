import React, { useEffect, useRef, useState } from 'react';
import { Send, Loader2, RotateCcw } from 'lucide-react';
import { ChatMessage, DraftDocument } from '../types/kmtc';
import { ModalShell } from './ModalShell';
import { computeDocStats, uid } from '../lib/kmtcRules';
import { safeFetchJson } from '../lib/safeJson';

interface ChatDrawerProps {
  draft: DraftDocument;
  onClose: () => void;
}

const STARTER_PROMPTS = [
  'Check my title and tense compliance',
  'Which sample size formula fits my N?',
  'List what is missing before submission',
  'How should I structure my Abstract?',
];

export const ChatDrawer: React.FC<ChatDrawerProps> = ({ draft, onClose }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: uid('msg'),
      role: 'assistant',
      content: `Ready to help with your ${draft.metadata.studyType} under KMTC/QP-04/PRD/GUD (May 2024). Ask about structure, tense, sample size, references, or ask me to draft a specific section using your locked metadata.`,
      timestamp: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || loading) return;
    setError('');
    setInput('');

    const userMsg: ChatMessage = {
      id: uid('msg'),
      role: 'user',
      content,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const stats = computeDocStats(draft);
      const summary = [
        `File: ${draft.fileName}`,
        `Study type: ${draft.metadata.studyType}`,
        `Prelim pages (Roman): ${stats.prelimPages}, Main pages (Arabic): ${stats.mainPages}, Body words: ${stats.bodyWords}, References: ${stats.referenceCount}`,
        `Abstract words: ${stats.abstractWords}`,
        `Filled sections: ${draft.sections.filter((s) => s.content.trim()).map((s) => `${s.number} ${s.heading}`).join('; ') || 'None yet'}`,
        `Objectives: ${draft.specificObjectives.join(' | ') || 'None yet'}`,
        `Ch4 tables: ${draft.chapter4Tables.length}`,
      ].join('\n');

      const res = await safeFetchJson<{ reply?: string; error?: string }>(
        '/api/chat',
        {
          method: 'POST',
          body: JSON.stringify({
            messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
            metadata: draft.metadata,
            documentSummary: summary,
          }),
        },
        'ChatDrawer.sendMessage'
      );
      if (!res.ok || !res.data?.reply) {
        throw new Error(res.error || 'Could not reach DocFix assistant.');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: uid('msg'),
          role: 'assistant',
          content: res.data!.reply!,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      title="Talk to DocFix"
      subtitle="Grounded strictly in KMTC/QP-04/PRD/GUD (May 2024) & your locked metadata"
      onClose={onClose}
      wide
      footer={
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-end gap-2"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            rows={1}
            placeholder="Ask about tense, APA references, chapters, or sample size..."
            className="min-h-[44px] max-h-28 flex-1 resize-none rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-[#1D1819] placeholder:text-stone-400 focus:border-[#6D1B2A] focus:outline-none focus:ring-2 focus:ring-[#6D1B2A]/15"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send message"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#6D1B2A] text-white transition-colors hover:bg-[#541420] disabled:opacity-45"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => sendMessage(prompt)}
              disabled={loading}
              className="rounded-lg border border-stone-200 bg-[#FAF8F6] px-3 py-1.5 text-left text-xs font-medium text-[#6D1B2A] transition-colors hover:border-[#C5A059] hover:bg-[#FBF6EB] disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
          {messages.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setMessages([messages[0]])
              }
              className="flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs text-[#655B5D] hover:bg-stone-100"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>

        <div className="space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#6D1B2A] text-white'
                    : 'border border-stone-200 bg-[#FAF8F6] text-[#1D1819]'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-[#FAF8F6] px-4 py-3 text-sm text-[#655B5D]">
                <Loader2 className="h-4 w-4 animate-spin text-[#6D1B2A]" />
                Reviewing KMTC May 2024 guidelines…
              </div>
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>
    </ModalShell>
  );
};
