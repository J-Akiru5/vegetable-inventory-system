import { createHash } from "node:crypto";
import {
  IMPORT_SCHEMA_VERSION,
  type ImportCounts,
  type ImportIssue,
  type ImportJob,
  type ImportKind,
  type ImportPreviewRow,
} from "@vis/db";
import { CsvParseError, parseCsv } from "./csv";

export interface ImportSourceBody {
  kind: ImportKind;
  csv: string;
  fileName?: string;
  mapping?: Record<string, string>;
}

export interface ImportSource {
  kind: ImportKind;
  fileName: string | null;
  sha256: string;
  byteLength: number;
  records: ReturnType<typeof parseCsv>;
  mapping: Record<string, string> | null;
}

/** Hash the file without its BOM so the same upload matches its retry. */
function normalizedCsv(csv: string): string {
  return csv.startsWith("\uFEFF") ? csv.slice(1) : csv;
}

export function buildImportSource(body: ImportSourceBody): ImportSource {
  const csv = normalizedCsv(body.csv);
  return {
    kind: body.kind,
    fileName: body.fileName?.trim() || null,
    sha256: createHash("sha256").update(csv, "utf8").digest("hex"),
    byteLength: new TextEncoder().encode(csv).length,
    records: parseCsv(csv),
    mapping: body.mapping ?? null,
  };
}

export interface ImportPreviewPayload {
  jobId: string;
  kind: ImportKind;
  status: ImportJob["status"];
  schemaVersion: number | null;
  counts: ImportCounts;
  actions: NonNullable<ImportJob["result"]>["actions"];
  preview: ImportPreviewRow[];
  issues: ImportIssue[];
  headerIssues: ImportIssue[];
  issuesTruncated: boolean;
}

export function previewPayload(job: ImportJob): ImportPreviewPayload {
  return {
    jobId: job.id,
    kind: job.kind,
    status: job.status,
    schemaVersion: job.schemaVersion,
    counts: job.counts,
    actions: job.result?.actions ?? { create: 0, update: 0, skip: 0 },
    preview: job.result?.preview ?? [],
    issues: job.issues,
    headerIssues: job.result?.headerIssues ?? [],
    issuesTruncated: job.issuesTruncated,
  };
}

export interface ImportApplyPayload {
  jobId: string;
  kind: ImportKind;
  status: ImportJob["status"];
  replayed: boolean;
  schemaVersion: number | null;
  counts: ImportCounts;
  actions: NonNullable<ImportJob["result"]>["actions"];
  applied: NonNullable<ImportJob["result"]>["applied"];
  issues: ImportIssue[];
  headerIssues: ImportIssue[];
  issuesTruncated: boolean;
}

export function applyPayload(job: ImportJob, replayed: boolean): ImportApplyPayload {
  return {
    jobId: job.id,
    kind: job.kind,
    status: job.status,
    replayed,
    schemaVersion: job.schemaVersion,
    counts: job.counts,
    actions: job.result?.actions ?? { create: 0, update: 0, skip: 0 },
    applied: job.result?.applied ?? null,
    issues: job.issues,
    headerIssues: job.result?.headerIssues ?? [],
    issuesTruncated: job.issuesTruncated,
  };
}

export function importSchemaVersion(): number {
  return IMPORT_SCHEMA_VERSION;
}

export { CsvParseError };
