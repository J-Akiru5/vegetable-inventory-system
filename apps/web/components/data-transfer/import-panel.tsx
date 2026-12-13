"use client";

import { Badge, Button, Label, Select } from "@vis/ui";
import { CircleAlert, CloudUpload, Download, FileUp, ShieldAlert } from "lucide-react";
import { useId, useRef, useState } from "react";
import { applyImport, DataTransferError, previewImport } from "@/lib/data-transfer/client";
import type {
  ImportApplyResponse,
  ImportKind,
  ImportPreviewResponse,
} from "@/lib/data-transfer/types";
import { useSync } from "@/lib/offline/sync";
import { ImportIssueList } from "./import-issue-list";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

const KIND_ORDER: ImportKind[] = ["products", "suppliers", "opening_stock", "movements"];

const KIND_META: Record<ImportKind, { label: string; description: string }> = {
  products: {
    label: "Products",
    description:
      "Catalog rows. A row with an existing SKU updates that product instead of creating a duplicate.",
  },
  suppliers: {
    label: "Suppliers",
    description: "Supplier rows. An existing supplier name updates the contact details in place.",
  },
  opening_stock: {
    label: "Opening stock",
    description:
      "One lot per row. Each row becomes a receive movement with reason “Opening balance” and the lot’s received date.",
  },
  movements: {
    label: "Movements",
    description:
      "Signed quantities against existing lots. Receive and return are positive; issue and waste are negative.",
  },
};

const ACTION_LABEL: Record<ImportPreviewResponse["preview"][number]["action"], string> = {
  create: "Create",
  update: "Update",
  skip: "Skip",
  error: "Error",
};

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `import-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "The request failed. Check the connection and try again.";
}

function actionTone(action: ImportPreviewResponse["preview"][number]["action"]) {
  if (action === "create") return "good" as const;
  if (action === "update") return "info" as const;
  if (action === "skip") return "warn" as const;
  return "bad" as const;
}

/** Error details are only a preview payload for a 422, not for a 400 parse error. */
function previewDetails(value: unknown): ImportPreviewResponse | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<ImportPreviewResponse>;
  return candidate.jobId && candidate.counts ? (candidate as ImportPreviewResponse) : null;
}

export function ImportPanel() {
  const sync = useSync();
  const kindId = useId();
  const fileId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<ImportKind>("products");
  const [file, setFile] = useState<{ name: string; size: number; text: string } | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [result, setResult] = useState<ImportApplyResponse | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [busy, setBusy] = useState<"preview" | "apply" | null>(null);
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");

  const meta = KIND_META[kind];

  function resetPreview() {
    setPreview(null);
    setResult(null);
    setError("");
    setIdempotencyKey("");
  }

  function changeKind(next: ImportKind) {
    setKind(next);
    resetPreview();
  }

  async function chooseFile(next: File | undefined) {
    setFileError("");
    resetPreview();
    if (!next) return;
    if (next.size > MAX_FILE_BYTES) {
      setFile(null);
      setFileError(
        `That file is ${formatBytes(next.size)}. The limit is 10 MB; split it into smaller files.`,
      );
      return;
    }
    try {
      const buffer = await next.arrayBuffer();
      const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      setFile({ name: next.name, size: next.size, text });
    } catch {
      setFile(null);
      setFileError(
        "That file is not valid UTF-8. Save it as UTF-8 CSV (Excel: “CSV UTF-8”) and try again.",
      );
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function runPreview() {
    if (!file) return;
    setBusy("preview");
    setError("");
    setResult(null);
    try {
      const response = await previewImport({
        kind,
        csv: file.text,
        fileName: file.name,
      });
      setPreview(response);
      if (!idempotencyKey) setIdempotencyKey(newIdempotencyKey());
    } catch (caught) {
      const details = caught instanceof DataTransferError ? previewDetails(caught.details) : null;
      if (details) setPreview(details);
      setError(describeError(caught));
    } finally {
      setBusy(null);
    }
  }

  async function runApply() {
    if (!file || !preview) return;
    const key = idempotencyKey || newIdempotencyKey();
    if (!idempotencyKey) setIdempotencyKey(key);
    setBusy("apply");
    setError("");
    try {
      const response = await applyImport({
        kind,
        csv: file.text,
        fileName: file.name,
        idempotencyKey: key,
      });
      setResult(response);
      setPreview((current) =>
        current
          ? {
              ...current,
              status: response.status,
              counts: response.counts,
              issues: response.issues,
            }
          : current,
      );
      sync.notifyDataChanged();
      void sync.refreshCatalog();
    } catch (caught) {
      const details = caught instanceof DataTransferError ? previewDetails(caught.details) : null;
      if (details) setPreview(details);
      setError(describeError(caught));
    } finally {
      setBusy(null);
    }
  }

  const applyBlockedReason = !sync.online
    ? "Reconnect to apply the import."
    : !preview
      ? "Preview the file first."
      : preview.counts.errors > 0
        ? "Fix every error row before applying."
        : preview.counts.valid === 0
          ? "There are no valid rows to apply."
          : result
            ? "This file was applied. Choose another file to import again."
            : "";
  const applyDisabled = Boolean(applyBlockedReason) || busy !== null;

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <Label htmlFor={kindId} hint="One kind per file">
            Import kind
          </Label>
          <Select
            id={kindId}
            value={kind}
            disabled={busy !== null}
            className="h-12"
            onChange={(event) => changeKind(event.target.value as ImportKind)}
          >
            {KIND_ORDER.map((value) => (
              <option key={value} value={value}>
                {KIND_META[value].label}
              </option>
            ))}
          </Select>
        </div>
        <a
          href={`/api/imports/templates/${kind}`}
          download
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded border border-line bg-raised px-4 text-sm font-semibold text-ink transition-colors hover:border-ink/30 hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf lg:min-h-10"
        >
          <Download size={15} />
          Download CSV template
        </a>
      </div>

      <p className="mt-2 max-w-[68ch] text-[14px] leading-relaxed text-ink-soft">
        {meta.description} The file must use UTF-8, have a header row, and carry{" "}
        <span className="font-mono text-[13px]">schema_version</span> = 1 in every row.
      </p>

      <div className="mt-4 border-t border-line/70 pt-4">
        <Label htmlFor={fileId} hint="CSV · 10 MB · 20,000 rows">
          CSV file
        </Label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label
            htmlFor={fileId}
            className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded border border-line bg-raised px-4 text-sm font-semibold text-ink transition-colors hover:border-ink/30 hover:bg-paper focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-leaf lg:min-h-10 ${busy ? "opacity-50" : ""}`}
          >
            <FileUp size={15} />
            Choose CSV
          </label>
          <input
            ref={inputRef}
            id={fileId}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={busy !== null}
            onChange={(event) => void chooseFile(event.target.files?.[0])}
          />
          <p className="min-w-0 break-words text-[14px] text-ink-soft">
            {file ? (
              <>
                <span className="font-mono text-[13px] text-ink">{file.name}</span> ·{" "}
                {formatBytes(file.size)}
              </>
            ) : (
              "No file chosen."
            )}
          </p>
        </div>
        {fileError ? (
          <p role="alert" className="mt-2 flex items-start gap-2 text-[14px] text-beet">
            <CircleAlert size={14} className="mt-0.5 shrink-0" />
            {fileError}
          </p>
        ) : null}
        {!sync.online ? (
          <p className="mt-2 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[14px] text-ink-soft">
            You are offline. Imports need the server; the file stays on this device until you
            reconnect.
          </p>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          size="lg"
          className="lg:h-10"
          onClick={() => void runPreview()}
          disabled={!file || busy !== null || !sync.online}
        >
          <CloudUpload size={15} />
          {busy === "preview" ? "Checking…" : "Preview and check"}
        </Button>
        <span className="text-[13px] text-ink-soft">
          No rows are written until you press Apply.
        </span>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 border border-beet/30 bg-beet/5 px-3 py-2.5 text-[14.5px] text-beet"
        >
          <CircleAlert size={14} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {preview ? (
        <div className="mt-5 border-t border-line/70 pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-lg tracking-[-0.01em]">Preview</h3>
            <span className="font-mono text-[12px] uppercase tracking-[0.12em] text-muted">
              {preview.status === "preview_ready" ? "Ready to apply" : "Not ready"}
            </span>
          </div>
          <dl
            className="mt-3 grid grid-cols-2 gap-px overflow-hidden border border-line bg-line sm:grid-cols-4"
            aria-live="polite"
          >
            {[
              ["Rows", preview.counts.rows],
              ["Valid", preview.counts.valid],
              ["Warnings", preview.counts.warnings],
              ["Errors", preview.counts.errors],
            ].map(([label, value]) => (
              <div key={String(label)} className="bg-raised px-3 py-2.5">
                <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                  {label}
                </dt>
                <dd className="num mt-0.5 text-xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
            {preview.counts.valid} of {preview.counts.rows} rows can be applied. A warning is
            allowed; an error blocks the whole file.
          </p>

          {preview.preview.length > 0 ? (
            <div className="mt-4">
              <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-muted">
                First rows
              </p>
              <ul className="mt-1 divide-y divide-line/70">
                {preview.preview.slice(0, 8).map((row) => (
                  <li
                    key={row.row}
                    className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                  >
                    <span className="min-w-0 text-[14.5px]">
                      <span className="font-mono text-[12px] text-muted">Row {row.row}</span>{" "}
                      {row.summary}
                    </span>
                    <Badge tone={actionTone(row.action)}>{ACTION_LABEL[row.action]}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-4">
            <ImportIssueList issues={preview.issues} />
          </div>

          <div className="mt-5 border-t border-line/70 pt-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                size="lg"
                className="lg:h-10"
                onClick={() => void runApply()}
                disabled={applyDisabled}
              >
                <ShieldAlert size={15} />
                {busy === "apply" ? "Applying…" : "Apply import"}
              </Button>
              {applyBlockedReason ? (
                <p className="text-[13.5px] text-ink-soft">{applyBlockedReason}</p>
              ) : null}
            </div>
            <p className="mt-2 max-w-[68ch] text-[13px] leading-relaxed text-ink-soft">
              Apply writes the rows in one transaction. If any row fails, nothing is written.
              Retrying the same file with the same key returns the stored result instead of
              duplicating it.
            </p>
          </div>

          {result ? (
            <div
              role="status"
              className="mt-4 border border-leaf/30 bg-leaf/5 px-3 py-3 text-[14.5px]"
            >
              <p className="font-semibold text-leaf">
                {result.replayed
                  ? "Already applied — the stored result is shown."
                  : `Import applied · ${result.applied?.created ?? 0} created, ${
                      result.applied?.updated ?? 0
                    } updated, ${result.applied?.skipped ?? 0} skipped`}
              </p>
              <p className="mt-1 text-ink-soft">
                {result.applied
                  ? `${result.applied.products} products, ${result.applied.suppliers} suppliers, ${result.applied.lots} lots and ${result.applied.movements} movements were written.`
                  : "No rows were written."}
              </p>
              <p className="mt-1 font-mono text-[12px] text-muted">Job {result.jobId}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
