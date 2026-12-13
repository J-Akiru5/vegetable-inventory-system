import type { DocumentSnapshotLine, DocumentType, PaperFormat } from "./types";

/**
 * Deterministic print pagination.
 *
 * Browser pagination depends on the printer driver, so the print view splits
 * rows itself and repeats the header on every page. A4 keeps the totals and
 * signatures on the last page; 80 mm lets the receipt flow continuously.
 */
export const ROWS_PER_PAGE: Record<PaperFormat, number> = {
  a4: 18,
  // A 72 mm receipt line can take three printed rows (description, lot, qty).
  // Four items plus header/totals/signature/legend stay inside one 150 mm page;
  // longer documents paginate with a repeated header instead of clipping.
  "80mm": 4,
};

export interface PrintPage<T> {
  pageNumber: number;
  totalPages: number;
  lines: T[];
}

export function paginateDocumentLines<T>(lines: T[], format: PaperFormat): PrintPage<T>[] {
  const perPage = ROWS_PER_PAGE[format] ?? ROWS_PER_PAGE.a4;
  const pageCount = Math.max(1, Math.ceil(lines.length / perPage));
  const pages: PrintPage<T>[] = [];
  for (let index = 0; index < pageCount; index += 1) {
    pages.push({
      pageNumber: index + 1,
      totalPages: pageCount,
      lines: lines.slice(index * perPage, (index + 1) * perPage),
    });
  }
  return pages;
}

/** Absolute quantity text for a slip: signs belong in the movement type badge. */
export function snapshotQuantity(lines: DocumentSnapshotLine[]): number {
  return lines.reduce((total, line) => total + Math.abs(line.quantityMilli), 0);
}

/** Custody labels differ by document type; both pages and the PDF use these. */
export function signatureLabels(type: DocumentType): [string, string] {
  switch (type) {
    case "grn":
      return ["Received by", "Checked by"];
    case "issue":
    case "return":
      return ["Received by", "Released by"];
    case "waste":
      return ["Witness", "Recorded by"];
    case "adjust":
      return ["Counted by", "Checked by"];
    default:
      return ["Received by", "Checked by"];
  }
}
