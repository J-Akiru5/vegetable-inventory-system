"use client";

import { Button, cn } from "@vis/ui";
import { ArrowLeft, FileText, Printer } from "lucide-react";
import Link from "next/link";
import { documentsApi } from "@/lib/documents/client";
import {
  documentDetailHref,
  documentPdfHref,
  documentPrintHref,
  paperLabel,
} from "@/lib/documents/format";
import type { PaperFormat } from "@/lib/documents/types";
import styles from "./print.module.css";

const linkClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded border border-line bg-raised px-3 text-[14px] font-semibold text-ink transition-colors hover:border-ink/30 hover:bg-paper";

export function PrintToolbar({
  documentId,
  number,
  format,
  copyNumber,
  canRecord,
}: {
  documentId: string;
  number: string;
  format: PaperFormat;
  copyNumber: number;
  canRecord: boolean;
}) {
  function handlePrint() {
    if (canRecord) {
      // Start the audit write before the blocking print dialog opens.
      void documentsApi.recordPrint(documentId, format).catch(() => {});
    }
    window.print();
  }

  return (
    <div
      className={cn(
        styles.noPrint,
        "sticky top-0 z-20 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur",
      )}
    >
      <div className="mx-auto flex max-w-[900px] flex-wrap items-center gap-2">
        <Link href={documentDetailHref(documentId)} className={linkClass}>
          <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
          Back
        </Link>
        <div className="min-w-0">
          <p className="font-mono text-[13px] font-semibold tracking-[-0.01em]">{number}</p>
          <p className="text-[12px] text-ink-soft">
            {paperLabel(format)} preview
            {copyNumber > 0 ? ` · copy ${copyNumber}` : ""}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <fieldset className="flex rounded border border-line bg-raised p-0.5">
            <legend className="sr-only">Paper format</legend>
            {(["a4", "80mm"] as PaperFormat[]).map((value) => (
              <Link
                key={value}
                href={documentPrintHref(documentId, value, copyNumber)}
                aria-current={value === format ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center rounded-sm px-2.5 text-[13px] font-semibold",
                  value === format
                    ? "bg-leaf text-[color:var(--btn-primary-text)]"
                    : "text-ink-soft",
                )}
              >
                {paperLabel(value)}
              </Link>
            ))}
          </fieldset>
          <Button variant="secondary" size="sm" onClick={handlePrint}>
            <Printer size={15} strokeWidth={1.8} aria-hidden="true" />
            Print
          </Button>
          <a href={documentPdfHref(documentId, format)} className={linkClass} download>
            <FileText size={15} strokeWidth={1.8} aria-hidden="true" />
            Download PDF
          </a>
        </div>
      </div>
    </div>
  );
}
