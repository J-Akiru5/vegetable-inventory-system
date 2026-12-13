export type ImportKind = "products" | "suppliers" | "opening_stock" | "movements";

export type ImportStatus = "pending" | "preview_ready" | "preview_failed" | "applied" | "failed";

export interface ImportIssue {
  row: number;
  column: string | null;
  code: string;
  severity: "error" | "warning";
  message: string;
  rawValue: string | null;
  suggestion: string | null;
}

export interface ImportCounts {
  rows: number;
  valid: number;
  warnings: number;
  errors: number;
}

export interface ImportActions {
  create: number;
  update: number;
  skip: number;
}

export interface ImportPreviewRow {
  row: number;
  action: "create" | "update" | "skip" | "error";
  summary: string;
}

export interface ImportPreviewResponse {
  jobId: string;
  kind: ImportKind;
  status: ImportStatus;
  schemaVersion: number | null;
  counts: ImportCounts;
  actions: ImportActions;
  preview: ImportPreviewRow[];
  issues: ImportIssue[];
  headerIssues: ImportIssue[];
  issuesTruncated: boolean;
}

export interface ImportApplied {
  rows: number;
  created: number;
  updated: number;
  skipped: number;
  products: number;
  suppliers: number;
  lots: number;
  movements: number;
}

export interface ImportApplyResponse extends Omit<ImportPreviewResponse, "preview"> {
  replayed: boolean;
  applied: ImportApplied | null;
}

export type ExportEntity = "products" | "suppliers" | "movements" | "inventory";
export type ExportFormat = "csv" | "xlsx";
