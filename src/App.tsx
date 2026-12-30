import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  Calculator,
  CheckSquare,
  ClipboardList,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Home,
  Layers,
  Lock,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  ScanSearch,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Type,
  Upload,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  ActiveModal,
  AppSettings,
  AppTab,
  DraftDocument,
  HistoryLogEntry,
  MetadataState,
} from './types/kmtc';
import {
  cleanAwardLevel,
  cleanReferencesList,
  computeDocStats,
  computeMissingChecklist,
  createEmptyDraft,
  formatRelativeTime,
  sanitizeAndOrderSections,
  sanitizeExportFileName,
  stripDepartmentPrefix,
  stripForeignHeadingsFromProse,
  stripProgrammePrefix,
  uid,
  validateDraftForExport,
} from './lib/kmtcRules';
import {
  appendMissingChapter,
  applyGeneratedChapter4And5ToDraft,
  buildCompleteProposalFromTitle,
} from './lib/generators';
import {
  clearHistory,
  clearUnpinnedDrafts,
  loadActiveDraftId,
  loadDrafts,
  loadHistory,
  loadSettings,
  saveActiveDraftId,
  saveDrafts,
  saveHistory,
  saveSettings,
} from './lib/storage';
import { generateKmtcDocx } from './lib/docxExport';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { MetadataModal } from './components/MetadataModal';
import { SettingsModal } from './components/SettingsModal';
import { ChatDrawer } from './components/ChatDrawer';
import { SampleSizeModal } from './components/SampleSizeModal';
import { Chapter4Modal } from './components/Chapter4Modal';
import { AppendixModal } from './components/AppendixModal';
import { QuestionnaireModal } from './components/QuestionnaireModal';
import {
  Chapter5Modal,
  ChapterStudioModal,
  FixDocumentModal,
  ReferencesModal,
  TitleHelperModal,
} from './components/WritingToolsModals';
import { UploadPanel } from './components/UploadPanel';
import { DocumentPreview } from './components/DocumentPreview';
import { DownloadView } from './components/DownloadView';
import { TitleBankModal } from './components/TitleBankModal';
import {
  DeviceManagerModal,
  OwnerAuthGate,
  OwnerSessionInfo,
} from './components/OwnerAuthGate';

interface ActionCardDef {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  solid?: boolean;
  onClick: () => void;
}

export default function App() {
  const [ownerSession, setOwnerSession] = useState<OwnerSessionInfo | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [drafts, setDrafts] = useState<DraftDocument[]>(() => {
    const saved = loadDrafts();
    if (saved.length > 0) return saved;
    return [
      createEmptyDraft('Proposal', {
        bodyAlignment: loadSettings().bodyAlignment,
        sampleSizeFormula: loadSettings().defaultFormula,
      }),
    ];
  });
  const [activeId, setActiveId] = useState<string>(() => loadActiveDraftId() || '');
  const [history, setHistory] = useState<HistoryLogEntry[]>(() => loadHistory());
  const [tab, setTab] = useState<AppTab>('home');
  const [previewMode, setPreviewMode] = useState<'wps' | 'edit'>('wps');
  const [modal, setModal] = useState<ActiveModal>(null);
  const [modalTab, setModalTab] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<string>('');
  const [quickDownloading, setQuickDownloading] = useState(false);

  const openModalWithTab = (nextModal: ActiveModal, nextTab?: string) => {
    setModalTab(nextTab);
    setModal(nextModal);
  };

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const activeDraft = useMemo(() => {
    return drafts.find((d) => d.id === activeId) ?? drafts[0];
  }, [drafts, activeId]);

  useEffect(() => {
    saveDrafts(drafts);
  }, [drafts]);

  useEffect(() => {
    if (activeDraft?.id) saveActiveDraftId(activeDraft.id);
  }, [activeDraft?.id]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2800);
  };

  // Lightweight anonymized activity log — NEVER stores deleted student names, admission numbers, titles, or prose!
  const logActivity = (
    action: string,
    exportStatus: HistoryLogEntry['exportStatus'],
    overrideType?: string,
    overrideDept?: string
  ) => {
    const entry: HistoryLogEntry = {
      id: uid('log'),
      action,
      timestamp: new Date().toISOString(),
      studyType: overrideType ?? activeDraft.metadata.studyType,
      courseDepartment: overrideDept ?? (activeDraft.metadata.department.trim() || 'Unspecified'),
      exportStatus,
    };
    setHistory((prev) => [entry, ...prev].slice(0, 60));
  };

  const updateActiveDraft = (updater: (prev: DraftDocument) => DraftDocument) => {
    setDrafts((prev) =>
      prev.map((d) => (d.id === activeDraft.id ? updater(d) : d))
    );
  };

  const stats = useMemo(() => computeDocStats(activeDraft), [activeDraft]);
  const checklist = useMemo(() => computeMissingChecklist(activeDraft), [activeDraft]);
  const unresolvedCount = checklist.filter((c) => !c.resolved).length;

  const handleToggleTocNumbers = () => {
    setSettings((prev) => {
      const next = { ...prev, showTocPageNumbers: !prev.showTocPageNumbers };
      showToast(`TOC page numbers turned ${next.showTocPageNumbers ? 'ON' : 'OFF'}`);
      return next;
    });
  };

  const handleQuickDownload = async () => {
    if (quickDownloading) return;
    const validation = validateDraftForExport(activeDraft);
    if (!validation.valid) {
      setTab('download');
      showToast(`Export blocked: fix ${validation.blockers.length} item(s) first`);
      return;
    }
    setQuickDownloading(true);
    try {
      const { blob, fileName } = await generateKmtcDocx(activeDraft, settings);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      logActivity('Exported Word (.docx)', 'exported');
      showToast('Downloaded editable .docx file');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setQuickDownloading(false);
    }
  };

  const handleCreateNewDraft = () => {
    const next = createEmptyDraft('Proposal', {
      bodyAlignment: settings.bodyAlignment,
      sampleSizeFormula: settings.defaultFormula,
    });
    setDrafts((prev) => [next, ...prev]);
    setActiveId(next.id);
    logActivity('Created new blank draft', 'saved', 'Proposal', 'Unspecified');
    setModal('metadata');
    showToast('Created blank KMTC draft');
  };

  const handleTogglePin = (id: string) => {
    setDrafts((prev) =>
      prev.map((d) => (d.id === id ? { ...d, pinned: !d.pinned } : d))
    );
  };

  const handleDeleteDraft = (id: string) => {
    const target = drafts.find((d) => d.id === id);
    setDrafts((prev) => {
      const remaining = prev.filter((d) => d.id !== id);
      if (remaining.length === 0) {
        const blank = createEmptyDraft('Proposal', {
          bodyAlignment: settings.bodyAlignment,
          sampleSizeFormula: settings.defaultFormula,
        });
        setActiveId(blank.id);
        return [blank];
      }
      if (activeId === id) setActiveId(remaining[0].id);
      return remaining;
    });
    logActivity('Deleted draft permanently', 'deleted', target?.metadata.studyType || 'Draft', target?.metadata.department || 'Unspecified');
    showToast('Document permanently removed');
  };

  const handleClearUnpinned = () => {
    const removedCount = drafts.filter((d) => !d.pinned).length;
    const remaining = clearUnpinnedDrafts(drafts);
    if (remaining.length === 0) {
      const blank = createEmptyDraft('Proposal', {
        bodyAlignment: settings.bodyAlignment,
        sampleSizeFormula: settings.defaultFormula,
      });
      setDrafts([blank]);
      setActiveId(blank.id);
    } else {
      setDrafts(remaining);
      if (!remaining.some((d) => d.id === activeDraft.id)) {
        setActiveId(remaining[0].id);
      }
    }
    logActivity(`Cleared ${removedCount} unpinned draft(s)`, 'deleted', 'Batch', 'Unspecified');
    showToast('Cleared all unpinned client records');
  };

  const actionCards: ActionCardDef[] = [
    {
      id: 'upload',
      title: 'Upload',
      subtitle: 'Import .docx / .doc / PDF / images',
      icon: Upload,
      solid: true,
      onClick: () => setTab('upload'),
    },
    {
      id: 'scan',
      title: 'Scan & Complete',
      subtitle: 'Check .docx/.doc & keep original words',
      icon: ScanSearch,
      onClick: () => setTab('upload'),
    },
    {
      id: 'proposal',
      title: 'Proposal Mode',
      subtitle: 'Cover + Ch 1–3 + Refs + Questionnaire',
      icon: FileText,
      onClick: () => setModal('proposal-mode'),
    },
    {
      id: 'chapter',
      title: 'Chapter by Chapter',
      subtitle: 'Cover + Ch 1, continue anytime',
      icon: Layers,
      onClick: () => setModal('chapter-builder'),
    },
    {
      id: 'title',
      title: 'Title Helper',
      subtitle: '15–20 word titles & title-only draft',
      icon: Type,
      onClick: () => openModalWithTab('title-helper'),
    },
    {
      id: 'title-bank',
      title: 'Medical Title Bank',
      subtitle: 'Searchable clinical titles + site insert',
      icon: BookMarked,
      onClick: () => openModalWithTab('title-bank'),
    },
    {
      id: 'dissertation',
      title: 'Full Project / Dissertation',
      subtitle: 'Prelims + Ch 1–5 + Appendix I–VII',
      icon: GraduationCap,
      onClick: () => setModal('dissertation-mode'),
    },
    {
      id: 'complete',
      title: 'Complete My Proposal',
      subtitle: 'Upload Ch 1–3 & add missing chapters',
      icon: FilePlus2,
      onClick: () => setModal('complete-proposal'),
    },
    {
      id: 'fix',
      title: 'Fix Document',
      subtitle: 'Order, spelling, caps & plagiarism check',
      icon: Wrench,
      onClick: () => setModal('fix-document'),
    },
    {
      id: 'sample',
      title: 'Sample Size Calc',
      subtitle: 'Yamane / Fisher / Cochran (strict n < 100)',
      icon: Calculator,
      onClick: () => setModal('sample-calc'),
    },
    {
      id: 'questionnaire',
      title: 'Questionnaire',
      subtitle: '20 objective-aligned items · Word/Kobo',
      icon: ClipboardList,
      onClick: () => setModal('questionnaire'),
    },
    {
      id: 'ch4',
      title: 'Chapter 4 Maker',
      subtitle: 'Tables & charts derived from 20 Qs & n',
      icon: BarChart3,
      onClick: () => setModal('chapter4'),
    },
    {
      id: 'ch5',
      title: 'Chapter 5 Maker',
      subtitle: '5.1–5.5 discussion, conclusion & recs',
      icon: BookOpen,
      onClick: () => setModal('chapter5'),
    },
    {
      id: 'refs',
      title: 'References',
      subtitle: 'Max 10 APA A–Z, italics & hanging',
      icon: CheckSquare,
      onClick: () => setModal('references'),
    },
    {
      id: 'appendix',
      title: 'Appendix Maker',
      subtitle: 'Budget, Gantt chart & bounded maps',
      icon: FileSpreadsheet,
      onClick: () => setModal('appendix'),
    },
  ];

  const sortedDrafts = useMemo(
    () =>
      [...drafts].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [drafts]
  );

  const displayTitle = activeDraft.metadata.exactTitle.trim() || activeDraft.fileName;

  if (!ownerSession) {
    return (
      <OwnerAuthGate
        onAuthenticated={(sess) => {
          setOwnerSession(sess);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F5F2] pb-20 text-[#1D1819]">
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4">
          <button
            type="button"
            onClick={() => setTab('home')}
            className="text-lg font-bold tracking-tight text-[#6D1B2A] whitespace-nowrap shrink-0"
          >
            KMTC DocFix
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-[#C5A059] bg-[#FBF6EB] px-3 text-xs font-semibold text-[#543E14] whitespace-nowrap sm:inline-flex"
              >
                Install App
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (tab === 'preview') {
                  setPreviewMode((m) => (m === 'wps' ? 'edit' : 'wps'));
                } else {
                  setPreviewMode('wps');
                  setTab('preview');
                }
              }}
              aria-label="Toggle WPS Sheet Preview"
              title={tab === 'preview' ? (previewMode === 'wps' ? 'Switch to Compact / Edit View' : 'Switch to WPS Sheet View') : 'Open WPS Sheet Preview'}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                tab === 'preview' && previewMode === 'wps'
                  ? 'border-[#6D1B2A] bg-[#F6ECEE] text-[#6D1B2A]'
                  : 'border-stone-200 bg-white text-[#655B5D] hover:text-[#6D1B2A]'
              }`}
            >
              {tab === 'preview' && previewMode === 'edit' ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => openModalWithTab('devices')}
              aria-label="Owner access and devices"
              title="Owner Access, PIN & Devices"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-[#655B5D] hover:border-[#C5A059] hover:text-[#6D1B2A]"
            >
              <Shield className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setTab('download')}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#6D1B2A] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#541420] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
          </div>
        </div>
      </header>

      {!isOnline && (
        <div className="mx-auto mt-2 max-w-5xl px-4">
          <div className="flex items-center gap-2 rounded-xl border border-[#C5A059]/40 bg-[#FBF6EB] px-3.5 py-2 text-xs text-[#543E14]">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            Offline mode — your drafts and Word (.docx) export continue working locally.
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-xl bg-[#1D1819] px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 pt-4 space-y-5">
        {tab === 'home' && (
          <>
            {/* Active Draft Card */}
            <section className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#9B7B3C]">
                    Active draft · KMTC May 2024 Guidelines
                  </p>
                  <button
                    type="button"
                    onClick={() => setModal('metadata')}
                    className="mt-1 block w-full text-left"
                  >
                    <h1 className="text-lg font-bold leading-snug text-[#1D1819] hover:text-[#6D1B2A] transition-colors sm:text-xl">
                      {displayTitle}
                    </h1>
                  </button>
                  <p className="mt-1.5 text-xs text-[#655B5D] tabular-nums">
                    {activeDraft.metadata.studyType} · {stats.prelimPages} prelim (Roman) ·{' '}
                    {stats.mainPages} main (Arabic) · {stats.referenceCount} refs · Saved{' '}
                    {formatRelativeTime(activeDraft.updatedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModal('settings')}
                  aria-label="Formatting settings"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-stone-200 text-[#655B5D] transition-colors hover:bg-stone-50 hover:text-[#1D1819]"
                >
                  <Settings className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setModal('chat')}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#6D1B2A] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#541420] whitespace-nowrap sm:flex-none"
                >
                  <MessageSquare className="h-4 w-4" />
                  Talk to DocFix
                </button>
                <button
                  type="button"
                  onClick={() => setTab('preview')}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-xs font-semibold text-[#1D1819] transition-colors hover:bg-stone-50 whitespace-nowrap sm:flex-none"
                >
                  <Eye className="h-4 w-4 text-[#6D1B2A]" />
                  Preview Pages
                </button>
                <button
                  type="button"
                  onClick={() => setModal('metadata')}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#C5A059]/60 bg-[#FBF6EB] px-3.5 text-xs font-semibold text-[#543E14] whitespace-nowrap"
                >
                  Edit Details
                </button>
                {unresolvedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('upload')}
                    className="ml-auto hidden text-xs font-medium text-[#6D1B2A] hover:underline sm:inline-block"
                  >
                    {unresolvedCount} checklist items remaining →
                  </button>
                )}
              </div>
            </section>

            {/* 2-Column Action Grid */}
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {actionCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={card.onClick}
                    className={`flex min-h-[104px] flex-col items-start justify-between rounded-2xl p-4 text-left transition-all active:scale-[0.98] ${
                      card.solid
                        ? 'bg-[#6D1B2A] text-white shadow-sm hover:bg-[#541420]'
                        : 'border border-stone-200 bg-white text-[#1D1819] hover:border-[#C5A059]'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                        card.solid
                          ? 'bg-white/15 text-[#FBF6EB]'
                          : 'bg-[#F6ECEE] text-[#6D1B2A]'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="mt-2.5">
                      <div className="text-sm font-bold leading-tight">{card.title}</div>
                      <div
                        className={`mt-1 text-[11px] leading-snug ${
                          card.solid ? 'text-white/85' : 'text-[#655B5D]'
                        }`}
                      >
                        {card.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </section>

            {/* Full-Width Download Final Word (.docx) Card */}
            <section>
              <button
                type="button"
                disabled={quickDownloading}
                onClick={handleQuickDownload}
                className="flex w-full items-center justify-between gap-4 rounded-2xl border border-[#C5A059]/60 bg-white p-5 text-left shadow-sm transition-colors hover:bg-[#FBF6EB] disabled:opacity-60"
              >
                <div className="min-w-0">
                  <div className="text-base font-bold text-[#6D1B2A]">
                    {quickDownloading ? 'Preparing Word (.docx)…' : 'Download Final Word (.docx)'}
                  </div>
                  <p className="mt-1 text-xs text-[#655B5D]">
                    Fully editable in WPS/Word · A4 · L 40mm · Roman i, ii, iii · Arabic 1, 2, 3 · Auto TOC
                  </p>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#6D1B2A] text-white">
                  <Download className="h-5 w-5" />
                </div>
              </button>
            </section>

            {/* Saved Documents Section */}
            <section className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-[#6D1B2A]" />
                  <h2 className="text-base font-bold text-[#1D1819]">Saved Documents</h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCreateNewDraft}
                    className="flex min-h-[38px] items-center gap-1 rounded-lg bg-[#F6ECEE] px-3 text-xs font-semibold text-[#6D1B2A] hover:bg-[#6D1B2A] hover:text-white transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Draft
                  </button>
                  <button
                    type="button"
                    onClick={handleClearUnpinned}
                    className="min-h-[38px] rounded-lg border border-stone-200 px-3 text-xs font-medium text-[#655B5D] hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    Clear Unpinned
                  </button>
                </div>
              </div>

              <div className="mt-3 divide-y divide-stone-100">
                {sortedDrafts.map((doc) => {
                  const isCurrent = doc.id === activeDraft.id;
                  return (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveId(doc.id);
                          showToast(`Opened ${doc.fileName}`);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          {doc.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-[#9B7B3C]" />}
                          <span
                            className={`truncate text-sm font-semibold ${
                              isCurrent ? 'text-[#6D1B2A]' : 'text-[#1D1819]'
                            }`}
                          >
                            {doc.metadata.exactTitle.trim() || doc.fileName}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#655B5D] tabular-nums">
                          {doc.metadata.studyType} · {isCurrent ? 'Active · ' : ''}
                          {formatRelativeTime(doc.updatedAt)}
                        </p>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(doc.id)}
                          aria-label={doc.pinned ? 'Unpin document' : 'Pin document'}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#655B5D] hover:bg-stone-100 hover:text-[#9B7B3C]"
                        >
                          {doc.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDraft(doc.id)}
                          aria-label="Delete document"
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#655B5D] hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-[#655B5D]">
                Deleting or clearing unpinned drafts permanently removes those client details from this device.
              </p>
            </section>

            {/* Lightweight Privacy-Safe History / Activity Log */}
            <section className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#6D1B2A]" />
                  <h2 className="text-base font-bold text-[#1D1819]">History / Activity Log</h2>
                </div>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearHistory();
                      setHistory([]);
                      showToast('Activity log cleared');
                    }}
                    className="text-xs font-medium text-[#655B5D] hover:text-red-700"
                  >
                    Clear Log
                  </button>
                )}
              </div>
              {history.length === 0 ? (
                <p className="mt-2 text-xs text-[#655B5D]">
                  No recorded actions yet. Tracks actions, timestamps, course/type, and export status without storing deleted private drafts.
                </p>
              ) : (
                <div className="mt-3 max-h-56 divide-y divide-stone-100 overflow-y-auto">
                  {history.slice(0, 15).map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-[#1D1819]">{entry.action}</span>
                        <span className="ml-1.5 text-[#655B5D]">
                          · {entry.studyType} · {entry.courseDepartment}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-[#655B5D] tabular-nums">
                        {entry.exportStatus} · {formatRelativeTime(entry.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Applied KMTC Formatting Standards Card with Lock badge */}
            <section className="rounded-2xl border border-[#C5A059]/45 bg-[#FBF6EB] p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#1D1819]">
                  Applied KMTC Formatting Standards (May 2024)
                </h2>
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#6D1B2A] px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap shrink-0">
                  <Lock className="h-3 w-3" /> Locked
                </span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[#543E14]">
                A4 paper · Left 40mm · Top/Right/Bottom 25mm · Times New Roman {settings.fontSize}pt · Double-spaced body ({settings.bodyAlignment}) · Single-spaced hanging-indent APA references · Unnumbered cover (no KMTC logo) · Roman preliminary pages (i, ii, iii) · Arabic main pages (1, 2, 3) · Fixed-layout TOC ({settings.showTocPageNumbers ? 'numbers ON' : 'numbers OFF'}, light-blue figures) · KMTC ≤10% plagiarism ceiling.
              </p>
            </section>
          </>
        )}

        {tab === 'upload' && (
          <UploadPanel
            draft={activeDraft}
            onImportComplete={(updater) => {
              updateActiveDraft(updater);
              logActivity('Uploaded & scanned file', 'saved');
            }}
            onAppendChapter={(ch) => {
              updateActiveDraft((prev) => appendMissingChapter(prev, ch));
              logActivity(`Appended Chapter ${ch}`, 'generated');
              showToast(`Appended Chapter ${ch} without overwriting existing content`);
            }}
            onOpenModal={openModalWithTab}
          />
        )}

        {tab === 'generate' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="text-lg font-bold text-[#1D1819]">Generate & Complete</h2>
              <p className="mt-1 text-xs text-[#655B5D]">
                Pipeline: Sample size (n &lt; 100) → 20 objective-aligned questionnaires → Chapters 4 &amp; 5. Also supports Title-Only complete proposals and strictly max 10 APA references with italics.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {actionCards.slice(2).map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={card.onClick}
                    className="flex min-h-[104px] flex-col items-start justify-between rounded-2xl border border-stone-200 bg-white p-4 text-left hover:border-[#C5A059] active:scale-[0.98]"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6ECEE] text-[#6D1B2A]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="mt-2.5">
                      <div className="text-sm font-bold leading-tight text-[#1D1819]">{card.title}</div>
                      <div className="mt-1 text-[11px] leading-snug text-[#655B5D]">{card.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'preview' && (
          <DocumentPreview
            draft={activeDraft}
            settings={settings}
            previewMode={previewMode}
            onTogglePreviewMode={() => setPreviewMode((m) => (m === 'wps' ? 'edit' : 'wps'))}
            onToggleTocNumbers={handleToggleTocNumbers}
            onUpdateDraft={updateActiveDraft}
            onRenameFile={(name) =>
              updateActiveDraft((prev) => ({
                ...prev,
                fileName: name,
                updatedAt: new Date().toISOString(),
              }))
            }
            onOpenModal={openModalWithTab}
            onExported={(label) => {
              logActivity(label, 'exported');
              showToast(label);
            }}
          />
        )}

        {tab === 'download' && (
          <DownloadView
            draft={activeDraft}
            settings={settings}
            onToggleTocNumbers={handleToggleTocNumbers}
            onRenameFile={(name) =>
              updateActiveDraft((prev) => ({
                ...prev,
                fileName: name,
                updatedAt: new Date().toISOString(),
              }))
            }
            onExported={(label) => logActivity(`Exported ${label}`, 'exported')}
            onOpenModal={(m, nextTab) => openModalWithTab(m, nextTab)}
            onPrintPdf={() => {
              const validation = validateDraftForExport(activeDraft);
              if (!validation.valid) {
                showToast(`PDF blocked: fix ${validation.blockers.length} item(s) first`);
                return;
              }
              const prevTitle = document.title;
              const pdfBaseName = sanitizeExportFileName(
                activeDraft.fileName,
                activeDraft.metadata.exactTitle,
                activeDraft.metadata.studyType,
                'docx'
              ).replace(/\.docx$/i, '');
              setPreviewMode('wps');
              setTab('preview');
              window.setTimeout(() => {
                document.title = pdfBaseName;
                window.print();
                window.setTimeout(() => {
                  document.title = prevTitle;
                }, 600);
              }, 250);
            }}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation Bar — 5 tabs */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-stone-200 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="mx-auto grid h-14 max-w-5xl grid-cols-5 items-center">
          {(
            [
              ['home', 'Home', Home],
              ['upload', 'Upload', Upload],
              ['generate', 'Generate', Sparkles],
              ['preview', 'Preview', FileCheck2],
              ['download', 'Download', Download],
            ] as Array<[AppTab, string, React.ComponentType<{ className?: string }>]>
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#6D1B2A]' : 'text-[#655B5D] hover:text-[#1D1819]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className={`text-[10px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Active Modals / Drawers */}
      {modal === 'metadata' && (
        <MetadataModal
          metadata={activeDraft.metadata}
          fileName={activeDraft.fileName}
          onSave={(nextMeta: MetadataState, nextName: string) => {
            updateActiveDraft((prev) => ({
              ...prev,
              fileName: nextName,
              metadata: nextMeta,
              updatedAt: new Date().toISOString(),
            }));
            logActivity('Updated locked metadata', 'saved', nextMeta.studyType, nextMeta.department || 'Unspecified');
            showToast('Metadata synced across all sections');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          onSave={(next) => {
            setSettings(next);
            updateActiveDraft((prev) => ({
              ...prev,
              metadata: {
                ...prev.metadata,
                bodyAlignment: next.bodyAlignment,
                sampleSizeFormula: next.defaultFormula,
              },
            }));
            showToast('Formatting preferences saved');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'chat' && (
        <ChatDrawer draft={activeDraft} onClose={() => setModal(null)} />
      )}

      {modal === 'title-helper' && (
        <TitleHelperModal
          draft={activeDraft}
          onApplyTitle={(title) => {
            updateActiveDraft((prev) => ({
              ...prev,
              metadata: { ...prev.metadata, exactTitle: title },
              updatedAt: new Date().toISOString(),
            }));
            showToast('Exact title updated');
          }}
          onTitleOnlyGenerate={(title, payload) => {
            updateActiveDraft((prev) => {
              const rawSections = Array.isArray(payload.sections)
                ? (payload.sections as Array<{ id?: string; chapter: number; heading: string; content: string }>)
                : [];
              const mergedSections = [...prev.sections];
              rawSections.forEach((sec, idx) => {
                const ch = Number(sec.chapter) || 1;
                const num = sec.id || `${ch}.${idx + 1}`;
                const found = mergedSections.findIndex((x) => x.id === num || x.number === num);
                const nextItem = {
                  id: num,
                  chapter: ch,
                  number: num,
                  heading: sec.heading,
                  content: stripForeignHeadingsFromProse(sec.content || '', ch),
                };
                if (found >= 0) mergedSections[found] = nextItem;
                else mergedSections.push(nextItem);
              });
              const cleanRefs = Array.isArray(payload.references)
                ? cleanReferencesList(payload.references as string[]).cleaned
                : prev.references;
              return {
                ...prev,
                metadata: {
                  ...prev.metadata,
                  exactTitle: title,
                  department: stripDepartmentPrefix(prev.metadata.department),
                  awardLevel: cleanAwardLevel(prev.metadata.awardLevel),
                  programmeFullName: stripProgrammePrefix(prev.metadata.programmeFullName),
                },
                abstract: typeof payload.abstract === 'string' ? payload.abstract : prev.abstract,
                keywords: typeof payload.keywords === 'string' ? payload.keywords : prev.keywords,
                dedication: typeof payload.dedication === 'string' ? payload.dedication : prev.dedication,
                acknowledgement: typeof payload.acknowledgement === 'string' ? payload.acknowledgement : prev.acknowledgement,
                broadObjective: typeof payload.broadObjective === 'string' ? payload.broadObjective : prev.broadObjective,
                specificObjectives: Array.isArray(payload.specificObjectives)
                  ? (payload.specificObjectives as string[])
                  : prev.specificObjectives,
                abbreviations: Array.isArray(payload.abbreviations)
                  ? (payload.abbreviations as Array<{ term: string; meaning: string }>).map((a) => ({
                      id: uid('ab'),
                      term: a.term,
                      meaning: a.meaning,
                    }))
                  : prev.abbreviations,
                definitions: Array.isArray(payload.definitions)
                  ? (payload.definitions as Array<{ term: string; definition: string }>).map((d) => ({
                      id: uid('df'),
                      term: d.term,
                      definition: d.definition,
                    }))
                  : prev.definitions,
                sections: sanitizeAndOrderSections(mergedSections, prev.metadata.studyType),
                references: cleanRefs,
                updatedAt: new Date().toISOString(),
              };
            });
            logActivity('Generated title-only full draft', 'generated');
            showToast('Title-only full draft generated');
          }}
          onInstantTitleProposal={(title) => {
            updateActiveDraft((prev) => buildCompleteProposalFromTitle(prev, title));
            logActivity('Generated complete proposal from title', 'generated', 'Proposal');
            showToast('Generated Proposal: Ch 1–3, 10 APA refs & 20 questionnaires');
            setTab('preview');
          }}
          onOpenTitleBank={() => openModalWithTab('title-bank')}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'title-bank' && (
        <TitleBankModal
          currentStudySite={activeDraft.metadata.studySite}
          currentDepartment={activeDraft.metadata.department}
          onUseTitle={(title, department, programme, studySite) => {
            updateActiveDraft((prev) => ({
              ...prev,
              metadata: {
                ...prev.metadata,
                exactTitle: title,
                department: prev.metadata.department.trim()
                  ? stripDepartmentPrefix(prev.metadata.department)
                  : stripDepartmentPrefix(department),
                programmeFullName: prev.metadata.programmeFullName.trim() || programme,
                studySite: studySite || prev.metadata.studySite,
              },
              updatedAt: new Date().toISOString(),
            }));
            logActivity('Selected title from Title Bank', 'saved', undefined, stripDepartmentPrefix(department));
            showToast('Title applied to cover page, declaration & preview');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'devices' && (
        <DeviceManagerModal
          session={ownerSession}
          onLock={() => {
            setModal(null);
            setOwnerSession(null);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'sample-calc' && (
        <SampleSizeModal
          draft={activeDraft}
          onSaveToChapter3={({ formula, N, n, manualOverride, e, p, z, stepsText }) => {
            updateActiveDraft((prev) => ({
              ...prev,
              metadata: {
                ...prev.metadata,
                sampleSizeFormula: formula,
                targetPopulationN: N,
                calculatedSampleN: n,
                manualSampleOverride: manualOverride,
                marginOfError: e,
                proportionP: p,
                zScore: z,
              },
              sections: prev.sections.map((s) =>
                s.number === '3.7' ? { ...s, content: stepsText } : s
              ),
              questionnaire: prev.questionnaire
                ? {
                    ...prev.questionnaire,
                    lockedSampleNote: `Locked Target Sample Size: n = ${n}${N ? ` (N = ${N})` : ''} — ${formula}.`,
                  }
                : null,
              updatedAt: new Date().toISOString(),
            }));
            logActivity(`Locked sample size n=${n} (${formula})`, 'locked');
            showToast(`Locked ${formula} (n = ${n}) across Ch 3 & Questionnaire`);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'questionnaire' && (
        <QuestionnaireModal
          draft={activeDraft}
          onSave={(q) => {
            updateActiveDraft((prev) => ({
              ...prev,
              questionnaire: q,
              updatedAt: new Date().toISOString(),
            }));
            logActivity('Saved questionnaire appendix', 'saved');
            showToast('Questionnaire saved to Appendix');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'chapter4' && (
        <Chapter4Modal
          draft={activeDraft}
          onSave={(tables, illustrativeMode) => {
            updateActiveDraft((prev) => ({
              ...prev,
              chapter4Tables: tables,
              isIllustrativeDataMode: illustrativeMode,
              updatedAt: new Date().toISOString(),
            }));
            logActivity(`Saved ${tables.length} Chapter 4 table(s)`, 'saved');
            showToast(`Saved ${tables.length} Chapter 4 table(s) & chart(s)`);
          }}
          onGenerateCompleteCh4And5={() => {
            updateActiveDraft(applyGeneratedChapter4And5ToDraft);
            logActivity('Generated complete Chapter 4 & 5', 'generated', 'Dissertation');
            showToast('Generated Chapter 4 & 5 synced to locked n');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'chapter5' && (
        <Chapter5Modal
          draft={activeDraft}
          onSaveSections={(updates) => {
            updateActiveDraft((prev) => {
              const otherChapters = prev.sections.filter((s) => s.chapter !== 5);
              const nextCh5 = updates.map((u) => ({
                id: u.id,
                chapter: 5,
                number: u.id,
                heading: u.heading || (
                  u.id === '5.1'
                    ? 'Introduction'
                    : u.id === '5.2'
                    ? 'Discussion'
                    : u.id === '5.3'
                    ? 'Conclusions'
                    : u.id === '5.4'
                    ? 'Recommendations'
                    : 'Summary'
                ),
                content: stripForeignHeadingsFromProse(u.content, 5),
              }));
              const nextType = prev.metadata.studyType === 'Proposal' ? 'Dissertation' : prev.metadata.studyType;
              return {
                ...prev,
                metadata: { ...prev.metadata, studyType: nextType },
                sections: sanitizeAndOrderSections([...otherChapters, ...nextCh5], nextType),
                updatedAt: new Date().toISOString(),
              };
            });
            logActivity('Updated Chapter 5 (5.1–5.5)', 'saved');
            showToast('Chapter 5 saved in strict KMTC order');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'references' && (
        <ReferencesModal
          draft={activeDraft}
          onSave={(refs) => {
            updateActiveDraft((prev) => ({
              ...prev,
              references: refs,
              updatedAt: new Date().toISOString(),
            }));
            logActivity(`Cleaned ${refs.length} APA reference(s)`, 'saved');
            showToast(`Saved ${refs.length} sorted APA references`);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'appendix' && (
        <AppendixModal
          draft={activeDraft}
          initialTab={modalTab}
          onSave={(appendices) => {
            updateActiveDraft((prev) => ({
              ...prev,
              appendices,
              updatedAt: new Date().toISOString(),
            }));
            logActivity('Updated appendices', 'saved');
            showToast('Appendices saved');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'fix-document' && (
        <FixDocumentModal
          draft={activeDraft}
          internalDraftPct={settings.internalDraftTargetPct}
          internalHumanizationPct={settings.internalHumanizationTargetPct}
          onApplyAbstract={(abs) => {
            updateActiveDraft((prev) => ({
              ...prev,
              abstract: abs,
              updatedAt: new Date().toISOString(),
            }));
            logActivity('Applied abstract audit fix', 'audited');
            showToast('Abstract updated');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {(modal === 'chapter-builder' ||
        modal === 'proposal-mode' ||
        modal === 'dissertation-mode' ||
        modal === 'complete-proposal') && (
        <ChapterStudioModal
          mode={modal}
          draft={activeDraft}
          onUpdateDraft={updateActiveDraft}
          onLogAction={(action, status) => logActivity(action, status)}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
