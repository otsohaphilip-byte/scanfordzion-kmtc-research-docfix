import { AppSettings, DraftDocument, HistoryLogEntry } from '../types/kmtc';
import { normalizeDraft } from './kmtcRules';
import { safeJsonParse, safeStorageGet, safeStorageRemove, safeStorageSet } from './safeJson';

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
  const raw = safeStorageGet(DRAFTS_KEY);
  const parsed = safeJsonParse<unknown>(raw, [], `storage.loadDrafts(localStorage:${DRAFTS_KEY})`);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (d): d is DraftDocument =>
        Boolean(d) && typeof d === 'object' && typeof (d as DraftDocument).id === 'string'
    )
    .map((d) => {
      try {
        return normalizeDraft(d);
      } catch (err) {
        console.warn('[KMTC Storage] Could not normalize draft cleanly:', err);
        return d;
      }
    });
}

export function saveDrafts(drafts: DraftDocument[]): void {
  try {
    safeStorageSet(DRAFTS_KEY, JSON.stringify(drafts));
  } catch (err) {
    console.error('Could not save drafts locally (storage may be full):', err);
  }
}

export function loadActiveDraftId(): string | null {
  return safeStorageGet(ACTIVE_ID_KEY);
}

export function saveActiveDraftId(id: string): void {
  safeStorageSet(ACTIVE_ID_KEY, id);
}

export function loadSettings(): AppSettings {
  const raw = safeStorageGet(SETTINGS_KEY);
  const parsed = safeJsonParse<Partial<AppSettings>>(raw, {}, `storage.loadSettings(localStorage:${SETTINGS_KEY})`);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULT_SETTINGS };
  }
  return { ...DEFAULT_SETTINGS, ...parsed };
}

export function saveSettings(settings: AppSettings): void {
  try {
    safeStorageSet(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadHistory(): HistoryLogEntry[] {
  const raw = safeStorageGet(HISTORY_KEY);
  const parsed = safeJsonParse<unknown>(raw, [], `storage.loadHistory(localStorage:${HISTORY_KEY})`);
  return Array.isArray(parsed) ? (parsed as HistoryLogEntry[]) : [];
}

export function saveHistory(entries: HistoryLogEntry[]): void {
  try {
    safeStorageSet(HISTORY_KEY, JSON.stringify(entries.slice(0, 60)));
  } catch {
    // ignore
  }
}

export function clearHistory(): void {
  safeStorageRemove(HISTORY_KEY);
}

export function clearUnpinnedDrafts(drafts: DraftDocument[]): DraftDocument[] {
  const remaining = drafts.filter((d) => d.pinned);
  saveDrafts(remaining);
  return remaining;
}
