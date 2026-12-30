export type StudyType = 'Proposal' | 'Dissertation' | 'Case Study';
export type BodyAlignment = 'left' | 'justified';
export type SampleFormula = 'Yamane' | 'Fisher' | 'Cochran' | 'Manual';
export type DocFontSize = 11 | 12;
export type AppTab = 'home' | 'upload' | 'generate' | 'preview' | 'download';

export type ActiveModal =
  | null
  | 'metadata'
  | 'settings'
  | 'chat'
  | 'checklist'
  | 'title-helper'
  | 'sample-calc'
  | 'questionnaire'
  | 'chapter4'
  | 'chapter5'
  | 'references'
  | 'appendix'
  | 'fix-document'
  | 'chapter-builder'
  | 'proposal-mode'
  | 'dissertation-mode'
  | 'complete-proposal'
  | 'title-bank'
  | 'devices';

export interface MetadataState {
  studentName: string;
  admissionNumber: string;
  campus: string;
  department: string;
  programmeFullName: string;
  awardLevel: string;
  cadreTerm: string;
  studyType: StudyType;
  exactTitle: string;
  studySite: string;
  objectiveCount: number;
  sampleSizeFormula: SampleFormula;
  targetPopulationN: string;
  calculatedSampleN: string;
  manualSampleOverride: boolean;
  marginOfError: string;
  proportionP: string;
  zScore: string;
  bodyAlignment: BodyAlignment;
  submissionDate: string;
  supervisor1Name: string;
  supervisor1Dept: string;
  supervisor2Name: string;
  supervisor2Dept: string;
  year: string;
}

export interface AbbreviationItem {
  id: string;
  term: string;
  meaning: string;
}

export interface DefinitionItem {
  id: string;
  term: string;
  definition: string;
}

export interface DocumentSection {
  id: string;
  chapter: number; // 1..5
  number: string; // e.g. "1.1", "3.2.1"
  heading: string;
  content: string;
}

export interface FrequencyRow {
  id: string;
  category: string;
  frequency: number;
}

export interface Chapter4Table {
  id: string;
  number: string; // e.g. "4.1"
  title: string; // Shown ABOVE table
  figureNumber: string; // e.g. "4.1"
  figureCaption: string; // Shown BELOW chart
  chartType: 'bar' | 'pie' | 'line' | 'none';
  variableLabel: string;
  rows: FrequencyRow[];
  narrative: string;
  isIllustrative?: boolean;
}

export interface QuestionnaireQuestion {
  id: string;
  text: string;
  type: 'single' | 'multi' | 'likert' | 'text';
  options: string[];
  required: boolean;
}

export interface QuestionnaireSection {
  code: string;
  title: string;
  questions: QuestionnaireQuestion[];
}

export interface QuestionnaireData {
  title: string;
  instructions: string;
  lockedSampleNote?: string;
  sections: QuestionnaireSection[];
}

export interface TableGridData {
  headers: string[];
  rows: string[][];
}

export interface GanttRow {
  id: string;
  activity: string;
  months: boolean[]; // length = columns.length
}

export interface BudgetRow {
  id: string;
  item: string;
  unitCost: number;
  quantity: number;
}

export interface UploadedImageAppendix {
  dataUrl: string;
  fileName: string;
  mimeType: string;
}

export interface AppendicesState {
  workPlanTitle: string;
  workPlanColumns: string[];
  workPlanRows: GanttRow[];
  workPlanNotes?: string;
  uploadedWorkPlanTable?: TableGridData;
  budgetTitle: string;
  budgetRows: BudgetRow[];
  uploadedBudgetTable?: TableGridData;
  participantInfoSheet: string;
  consentForm: string;
  approvalLetters: UploadedImageAppendix[];
  studyAreaMaps: UploadedImageAppendix[];
}

export interface SignaturesState {
  studentSigned: boolean;
  supervisor1Signed: boolean;
  supervisor2Signed: boolean;
}

export interface DraftDocument {
  id: string;
  fileName: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  metadata: MetadataState;
  abstract: string;
  keywords: string;
  dedication: string;
  acknowledgement: string;
  broadObjective: string;
  specificObjectives: string[];
  researchQuestions: string[];
  abbreviations: AbbreviationItem[];
  definitions: DefinitionItem[];
  sections: DocumentSection[];
  chapter4Tables: Chapter4Table[];
  isIllustrativeDataMode: boolean;
  references: string[];
  questionnaire: QuestionnaireData | null;
  appendices: AppendicesState;
  signatures: SignaturesState;
  uploadedRawText?: string;
  detectedIssues?: string[];
  completedFixes: string[];
}

export interface HistoryLogEntry {
  id: string;
  action: string;
  timestamp: string;
  studyType: string;
  courseDepartment: string; // Non-PII course/type only; never deleted student names/prose
  exportStatus: 'saved' | 'exported' | 'generated' | 'audited' | 'deleted' | 'locked';
}

export interface ChecklistItem {
  id: string;
  label: string;
  detail: string;
  resolved: boolean;
  actionModal: ActiveModal;
  actionTab?: string;
  severity: 'required' | 'recommended';
}

export interface AppSettings {
  bodyAlignment: BodyAlignment;
  fontSize: DocFontSize;
  defaultFormula: SampleFormula;
  showTocPageNumbers: boolean;
  tocNumberColorHex: string; // Light-blue TOC numbers/figures
  internalDraftTargetPct: number; // e.g., 35% internal review note
  internalHumanizationTargetPct: number; // e.g., 75% internal review note
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface AuditIssue {
  severity: string;
  category: string;
  location: string;
  description: string;
  suggestion: string;
}

export interface ComplianceCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  actual: string;
  rule: string;
}

export interface DocStats {
  prelimPages: number;
  mainPages: number;
  totalPages: number;
  bodyWords: number;
  ch1BackgroundPages: number;
  ch1ProblemPages: number;
  ch2Pages: number;
  abstractWords: number;
  dedicationWords: number;
  acknowledgementWords: number;
  referenceCount: number;
  unverifiedRefCount: number;
  inTextCitationCount: number;
  ch4TableCount: number;
  maxPages: number;
  maxWords: number;
  ch2MinPages: number;
  ch2MaxPages: number;
  overPageCap: boolean;
  overWordCap: boolean;
  problemHasEvidence: boolean;
}
