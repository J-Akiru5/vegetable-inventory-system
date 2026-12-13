import type { DocumentStatus, DocumentType, PaperFormat } from "./types";

/** Display labels shared by the list, detail and print screens. */
export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  grn: "Goods received note",
  issue: "Issue slip",
  waste: "Waste / spoilage slip",
  adjust: "Stock adjustment slip",
  return: "Return slip",
};

export const DOCUMENT_TYPE_SHORT: Record<DocumentType, string> = {
  grn: "GRN",
  issue: "Issue",
  waste: "Waste",
  adjust: "Adjust",
  return: "Return",
};

export const INTERNAL_DOCUMENT_DISCLAIMER =
  "Internal record \u2014 not an official invoice. Not valid for claim of input tax.";

export function isPaperFormat(value: string | null | undefined): value is PaperFormat {
  return value === "a4" || value === "80mm";
}

export function parsePaperFormat(
  value: string | null | undefined,
  fallback: PaperFormat = "a4",
): PaperFormat {
  return isPaperFormat(value) ? value : fallback;
}

export function paperLabel(format: PaperFormat): string {
  return format === "a4" ? "A4" : "80 mm";
}

export function documentStatusLabel(status: DocumentStatus): string {
  return status === "void" ? "Void" : "Issued";
}

/**
 * The original print is copy 0 and carries no banner. Every reprint increments
 * the stored count; the number on the paper is that count.
 */
export function copyLabel(copyNumber: number): string | null {
  if (!Number.isSafeInteger(copyNumber) || copyNumber < 1) return null;
  return `REPRINT \u00b7 COPY ${copyNumber}`;
}

/** `GRN-2026-000123` -> `GRN-2026-000123.pdf`; never from a user-supplied name. */
export function documentPdfFilename(number: string): string {
  const safe = number.trim().replace(/[^A-Za-z0-9._-]+/g, "-");
  return `${safe || "document"}.pdf`;
}

export function documentPrintHref(id: string, format: PaperFormat, copy?: number): string {
  const params = new URLSearchParams({ format });
  if (copy !== undefined && Number.isSafeInteger(copy) && copy > 0) {
    params.set("copy", String(copy));
  }
  return `/documents/${encodeURIComponent(id)}/print?${params.toString()}`;
}

export function documentPdfHref(id: string, format: PaperFormat): string {
  return `/api/documents/${encodeURIComponent(id)}/pdf?format=${format}`;
}

export function documentDetailHref(id: string): string {
  return `/documents/${encodeURIComponent(id)}`;
}
