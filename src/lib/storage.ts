import { AppSettings, DraftDocument, HistoryLogEntry } from '../types/kmtc';

const DRAFTS_KEY = 'kmtc_docfix_drafts_v1';
const ACTIVE_ID_KEY = 'kmtc_docfix_active_id_v1';
const SETTINGS_KEY = 'kmtc_docfix_settings_v1';
const HISTORY_KEY = 'kmtc_docfix_history_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  bodyAlignment: 'justified',
  fontSize: 12,
  defaultFormula: 'Yamane',
  showTocPageNumbers: true,
  tocNumberColorHex: '#2B6CB0', // Clear readable light-blue for TOC numbers & figures
  internalDraftTargetPct: 35,
  internalHumanizationTargetPct: 75,
};

export function loadDrafts(): DraftDocument[] {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDrafts(drafts: DraftDocument[]): void {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch (err) {
    console.error('Could not save drafts locally (storage may be full):', err);
  }
}

export function loadActiveDraftId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveDraftId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_ID_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadHistory(): HistoryLogEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryLogEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 60)));
  } catch {
    // ignore
  }
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}

export function clearUnpinnedDrafts(drafts: DraftDocument[]): DraftDocument[] {
  const remaining = drafts.filter((d) => d.pinned);
  saveDrafts(remaining);
  return remaining;
}
