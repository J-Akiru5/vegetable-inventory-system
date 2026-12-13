"use client";

import { Button } from "@vis/ui";
import { ArrowLeft, FileText, Printer, RotateCcw, ShieldX } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { DocumentStatusBadge, DocumentTypeBadge } from "@/components/documents/document-badges";
import { useAuth } from "@/components/providers/auth-provider";
import { ErrorPanel, PageSkeleton } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { Sheet } from "@/components/ui/sheet";
import { formatDate, formatDateTime, formatMoney, formatQty } from "@/lib/client/format";
import { describeDocumentError, documentsApi } from "@/lib/documents/client";
import { documentPdfHref, documentPrintHref, paperLabel } from "@/lib/documents/format";
import type { DocumentDetail, DocumentEvent } from "@/lib/documents/types";

const EVENT_LABEL: Record<DocumentEvent["type"], string> = {
  issued: "Issued",
  printed: "Printed",
  reprinted: "Reprinted",
  voided: "Voided",
  number_allocated: "Number allocated",
};

function eventDetail(event: DocumentEvent): string {
  const detail = event.detail;
  if (!detail || typeof detail !== "object") return "";
  const record = detail as Record<string, unknown>;
  if (typeof record.reason === "string") return record.reason;
  if (typeof record.copyNumber === "number") return `copy ${record.copyNumber}`;
  if (typeof record.format === "string") return record.format === "80mm" ? "80 mm" : "A4";
  if (typeof record.number === "string") return record.number;
  return "";
}

export default function DocumentDetailPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const router = useRouter();
  const { can, hasRole, ready } = useAuth();
  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState<"reprint" | "void" | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const response = await documentsApi.get(id);
      setDocument(response.document);
    } catch (caught) {
      setError(describeDocumentError(caught));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (ready && can("view_movements")) void load();
  }, [ready, can, load]);

  async function reprint() {
    setBusy("reprint");
    setActionError("");
    try {
      const result = await documentsApi.reprint(id);
      router.push(documentPrintHref(id, "a4", result.copyNumber));
    } catch (caught) {
      setActionError(describeDocumentError(caught));
    } finally {
      setBusy(null);
    }
  }

  async function voidDocument() {
    if (!reason.trim()) return;
    setBusy("void");
    setActionError("");
    try {
      const result = await documentsApi.void(id, reason.trim());
      setDocument(result.document);
      setVoidOpen(false);
      setReason("");
    } catch (caught) {
      setActionError(describeDocumentError(caught));
    } finally {
      setBusy(null);
    }
  }

  if (!ready) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <PageSkeleton />
      </div>
    );
  }

  if (!can("view_movements")) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10">
        <h1 className="font-display text-2xl">You cannot view this document</h1>
        <p className="mt-2 text-sm text-ink-soft">
          Your role does not include movement history. Ask an owner or manager for access.
        </p>
        <Link href="/" className="mt-4 inline-block text-sm font-semibold underline">
          Back to the ledger
        </Link>
      </main>
    );
  }

  if (loading && !document) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <PageSkeleton />
      </div>
    );
  }

  if (!document) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <ErrorPanel
          title="Document did not load"
          message={error || "Not found."}
          onRetry={() => void load()}
        />
        <Link href="/documents" className="mt-4 inline-block text-sm font-semibold underline">
          Back to documents
        </Link>
      </main>
    );
  }

  const canVoid = can("record_movements") && hasRole("owner", "admin", "manager");
  const canReprint = can("record_movements");
  const unit = document.unit ?? "piece";

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="border-b border-line bg-paper-raised">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/documents"
            className="inline-flex h-9 items-center gap-1.5 rounded border border-line bg-raised px-3 text-[13px] font-semibold text-ink-soft hover:border-ink/30 hover:text-ink"
          >
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            Documents
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <DocumentTypeBadge type={document.type} />
            <span className="truncate font-mono text-[14px] font-semibold">{document.number}</span>
            <DocumentStatusBadge status={document.status} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <PageEnter>
          <p className="border border-line bg-raised px-3 py-2 text-[12.5px] font-semibold leading-relaxed">
            {document.snapshot.document.disclaimer}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link href={documentPrintHref(id, "a4")} className={actionClass}>
              <Printer size={14} strokeWidth={1.8} aria-hidden="true" />
              Print A4
            </Link>
            <Link href={documentPrintHref(id, "80mm")} className={actionClass}>
              <Printer size={14} strokeWidth={1.8} aria-hidden="true" />
              Print 80 mm
            </Link>
            <a href={documentPdfHref(id, "a4")} download className={actionClass}>
              <FileText size={14} strokeWidth={1.8} aria-hidden="true" />
              PDF
            </a>
            {canReprint ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void reprint()}
                disabled={busy !== null}
              >
                <RotateCcw size={14} strokeWidth={1.8} aria-hidden="true" />
                {busy === "reprint" ? "Reprinting…" : "Reprint copy"}
              </Button>
            ) : null}
            {canVoid && document.status === "issued" ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setVoidOpen(true)}
                disabled={busy !== null}
              >
                <ShieldX size={14} strokeWidth={1.8} aria-hidden="true" />
                Void
              </Button>
            ) : null}
          </div>

          {actionError ? (
            <p
              role="alert"
              className="mt-3 border border-beet/25 bg-beet/5 px-3 py-2 text-[12.5px] text-beet"
            >
              {actionError}
            </p>
          ) : null}

          <section className="mt-6 border-t border-line pt-4">
            <h2 className="font-display text-xl tracking-[-0.01em]">{document.typeLabel}</h2>
            <dl className="mt-3 grid gap-x-8 sm:grid-cols-2">
              <Fact label="Number">{document.number}</Fact>
              <Fact label="Status">{document.status === "void" ? "Void" : "Issued"}</Fact>
              <Fact label="Issued">{formatDateTime(document.issuedAt)}</Fact>
              <Fact label="Occurred">{formatDateTime(document.occurredAt)}</Fact>
              <Fact label="Recorded by">{document.createdBy}</Fact>
              <Fact label="Supplier">{document.supplierName ?? "—"}</Fact>
              <Fact label="Total">{formatMoney(document.totalCentavos, document.currency)}</Fact>
              <Fact label="Reprints">{String(document.reprintCount)}</Fact>
              {document.voidReason ? <Fact label="Void reason">{document.voidReason}</Fact> : null}
              {document.voidedBy ? <Fact label="Voided by">{document.voidedBy}</Fact> : null}
              {document.reference ? <Fact label="Reference">{document.reference}</Fact> : null}
            </dl>
            {document.reason ? (
              <p className="mt-3 text-[14px]">
                <span className="font-semibold">Reason: </span>
                {document.reason}
              </p>
            ) : null}
            {document.note ? (
              <p className="mt-1.5 text-[14px] text-ink-soft">
                <span className="font-semibold text-ink">Note: </span>
                {document.note}
              </p>
            ) : null}
          </section>

          <section className="mt-6 border-t border-line pt-4">
            <h2 className="font-display text-xl tracking-[-0.01em]">Lines</h2>
            <ul className="mt-2">
              {document.lines.map((line) => (
                <li key={line.id} className="border-b border-line/70 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium">{line.description}</p>
                      <p className="mt-0.5 flex flex-wrap gap-x-2 text-[12.5px] text-ink-soft">
                        <span className="num">{formatQty(line.quantityMilli, line.unit)}</span>
                        {line.sku ? <span>{line.sku}</span> : null}
                        {line.lotCode ? <span>Lot {line.lotCode}</span> : null}
                        {line.expiresAt ? <span>Exp {formatDate(line.expiresAt)}</span> : null}
                        {line.unitCostCentavos !== null ? (
                          <span className="num">
                            @ {formatMoney(line.unitCostCentavos, document.currency)} / {line.unit}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <p className="num shrink-0 text-[15px] font-medium">
                      {formatMoney(line.lineTotalCentavos, document.currency)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-baseline justify-between gap-3">
              <span className="text-[14px] text-ink-soft">
                Total quantity{" "}
                <span className="num">
                  {formatQty(
                    document.lines.reduce((sum, line) => sum + Math.abs(line.quantityMilli), 0),
                    unit,
                  )}
                </span>
              </span>
              <span className="num text-[17px] font-semibold">
                {formatMoney(document.totalCentavos, document.currency)}
              </span>
            </div>
          </section>

          <section className="mt-6 border-t border-line pt-4">
            <h2 className="font-display text-xl tracking-[-0.01em]">Audit trail</h2>
            <ol className="mt-2">
              {document.events.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line/70 py-2.5"
                >
                  <div className="min-w-0">
                    <span className="text-[14px] font-semibold">{EVENT_LABEL[event.type]}</span>
                    <span className="ml-2 text-[13px] text-ink-soft">{event.actor}</span>
                    {eventDetail(event) ? (
                      <span className="ml-2 text-[12.5px] text-ink-soft">{eventDetail(event)}</span>
                    ) : null}
                  </div>
                  <span className="num text-[12px] text-ink-soft">
                    {formatDateTime(event.createdAt)}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-6 border-t border-line pt-4">
            <h2 className="font-display text-lg tracking-[-0.01em]">Integrity</h2>
            <p className="mt-1 text-[12.5px] text-ink-soft">
              The snapshot is frozen at issue time. This SHA-256 hash covers the canonical snapshot
              JSON and can be recomputed from the exported record.
            </p>
            <p className="mt-2 break-all rounded border border-line bg-raised px-2 py-1.5 font-mono text-[11px]">
              {document.contentHash}
            </p>
            <p className="mt-2 text-[12.5px] text-ink-soft">
              Paper: {paperLabel(document.snapshot.template.paperDefault)} · Template v
              {document.snapshot.version}
            </p>
          </section>
        </PageEnter>
      </main>

      <Sheet
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title="Void this document"
        description="The original number and snapshot are kept. A replacement gets a new number."
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setVoidOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void voidDocument()}
              disabled={!reason.trim() || busy === "void"}
            >
              {busy === "void" ? "Voiding…" : "Void document"}
            </Button>
          </div>
        }
      >
        <label htmlFor="void-reason" className="text-[14px] font-semibold">
          Reason
        </label>
        <textarea
          id="void-reason"
          data-autofocus
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={3}
          maxLength={500}
          placeholder="Wrong quantity, spoiled during handling, duplicate entry…"
          className="mt-1.5 w-full rounded border border-line bg-raised px-3 py-2 text-[15px] outline-none focus:border-leaf"
        />
        <p className="mt-1.5 text-[12.5px] text-ink-soft">
          Voiding is logged with your name and the time. The movements ledger is not changed.
        </p>
        {actionError ? (
          <p role="alert" className="mt-2 text-[12.5px] text-beet">
            {actionError}
          </p>
        ) : null}
      </Sheet>
    </div>
  );
}

const actionClass =
  "inline-flex h-9 items-center gap-1.5 rounded border border-line bg-raised px-3 text-[13px] font-semibold text-ink-soft transition-colors hover:border-ink/30 hover:text-ink";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/60 py-2">
      <dt className="text-[13.5px] text-ink-soft">{label}</dt>
      <dd className="text-right text-[14px] font-medium">{children}</dd>
    </div>
  );
}
