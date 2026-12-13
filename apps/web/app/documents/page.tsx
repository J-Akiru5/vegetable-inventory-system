"use client";

import { EmptyState } from "@vis/ui";
import { ArrowLeft, FileText, Printer, ScrollText } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DocumentStatusBadge, DocumentTypeBadge } from "@/components/documents/document-badges";
import { useAuth } from "@/components/providers/auth-provider";
import { ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PaginationControl } from "@/components/ui/pagination";
import { formatDateTime, formatMoney, formatQty } from "@/lib/client/format";
import { describeDocumentError, documentsApi } from "@/lib/documents/client";
import {
  documentDetailHref,
  documentPdfHref,
  documentPrintHref,
  INTERNAL_DOCUMENT_DISCLAIMER,
} from "@/lib/documents/format";
import type { DocumentsListResponse } from "@/lib/documents/types";

/**
 * Operational document index. Deliberately outside the app shell so the print
 * routes can share the same segment; navigation integration is a separate task.
 */
export default function DocumentsPage() {
  const { can, ready } = useAuth();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState<DocumentsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await documentsApi.list({ page, pageSize }));
    } catch (caught) {
      setError(describeDocumentError(caught));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    if (ready && can("view_movements")) void load();
  }, [ready, can, load]);

  const allowed = can("view_movements");

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="border-b border-line bg-paper-raised">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-soft">
              Records
            </p>
            <h1 className="font-display text-[24px] leading-tight tracking-[-0.01em]">Documents</h1>
          </div>
          <Link
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded border border-line bg-raised px-3 text-[13px] font-semibold text-ink-soft transition-colors hover:border-ink/30 hover:text-ink"
          >
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            Ledger
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 sm:px-6">
        <p className="border border-line bg-raised px-3 py-2 text-[12.5px] font-semibold leading-relaxed">
          {INTERNAL_DOCUMENT_DISCLAIMER}
        </p>

        {!ready ? (
          <RowsSkeleton rows={6} className="mt-5" />
        ) : !allowed ? (
          <div className="mt-5">
            <ErrorPanel
              title="You cannot view documents"
              message="Your role does not include movement history. Ask an owner or manager for access."
            />
          </div>
        ) : error && !data ? (
          <div className="mt-5">
            <ErrorPanel
              title="Documents did not load"
              message={error}
              onRetry={() => void load()}
            />
          </div>
        ) : loading && !data ? (
          <RowsSkeleton rows={6} className="mt-5" />
        ) : (data?.documents.length ?? 0) === 0 ? (
          <div className="mt-5">
            <EmptyState
              icon={ScrollText}
              title="No slips yet"
              description="Issue a print slip from a receive, issue, waste, adjust or return movement. The slip appears here with its number and frozen snapshot."
              action={
                <Link
                  href="/movements"
                  className="inline-flex h-9 items-center rounded border border-line bg-raised px-3 text-[13px] font-semibold text-ink-soft hover:border-ink/30 hover:text-ink"
                >
                  Open movements
                </Link>
              }
            />
          </div>
        ) : (
          <>
            {error ? (
              <p
                role="alert"
                className="mt-3 border border-beet/25 bg-beet/5 px-3 py-2 text-[12px] text-beet"
              >
                {error}
              </p>
            ) : null}
            <ol className="mt-4">
              {data?.documents.map((document) => (
                <li key={document.id} className="border-b border-line/80 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <DocumentTypeBadge type={document.type} />
                        <Link
                          href={documentDetailHref(document.id)}
                          className="font-mono text-[14.5px] font-semibold underline-offset-2 hover:underline"
                        >
                          {document.number}
                        </Link>
                        <DocumentStatusBadge status={document.status} />
                      </div>
                      <p className="mt-1 truncate text-[15px] font-medium">
                        {document.productName || "Unknown product"}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-soft">
                        <span className="num">{formatDateTime(document.issuedAt)}</span>
                        {document.quantityMilli !== null ? (
                          <span className="num">
                            {formatQty(Math.abs(document.quantityMilli), document.unit ?? "piece")}
                          </span>
                        ) : null}
                        {document.supplierName ? <span>{document.supplierName}</span> : null}
                        <span>By {document.createdBy}</span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="num text-[15.5px] font-semibold">
                        {formatMoney(document.totalCentavos, document.currency)}
                      </p>
                      <div className="mt-2 flex flex-wrap justify-end gap-2">
                        <Link
                          href={documentPrintHref(document.id, "a4")}
                          className="inline-flex h-8 items-center gap-1 rounded border border-line bg-raised px-2 text-[12px] font-semibold text-ink-soft hover:border-ink/30 hover:text-ink"
                        >
                          <Printer size={13} strokeWidth={1.8} aria-hidden="true" />
                          Print
                        </Link>
                        <a
                          href={documentPdfHref(document.id, "a4")}
                          download
                          className="inline-flex h-8 items-center gap-1 rounded border border-line bg-raised px-2 text-[12px] font-semibold text-ink-soft hover:border-ink/30 hover:text-ink"
                        >
                          <FileText size={13} strokeWidth={1.8} aria-hidden="true" />
                          PDF
                        </a>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            {data ? (
              <PaginationControl
                pagination={data.pagination}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                disabled={loading}
                label="Document pages"
              />
            ) : null}
            <p className="mt-4 text-[12.5px] leading-relaxed text-ink-soft">
              Numbers are issued online from one continuous series per organization and slip type. A
              void keeps the original number and record.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
