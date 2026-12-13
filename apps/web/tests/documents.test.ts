import {
  DOCUMENT_PREFIX,
  DOCUMENT_TYPE_BY_MOVEMENT,
  DOCUMENT_TYPE_LABEL,
  DOCUMENT_TYPES,
  documentContentHash,
  documentTypeForMovement,
  formatDocumentNumber,
  INTERNAL_DOCUMENT_DISCLAIMER,
  lineTotalCentavos,
} from "@vis/db";
import { describe, expect, it } from "vitest";
import {
  copyLabel,
  documentPdfFilename,
  documentPrintHref,
  parsePaperFormat,
} from "../lib/documents/format";
import { buildDocumentPdf } from "../lib/documents/pdf";
import {
  paginateDocumentLines,
  ROWS_PER_PAGE,
  signatureLabels,
  snapshotQuantity,
} from "../lib/documents/print";
import type { DocumentSnapshot } from "../lib/documents/types";

function sampleSnapshot(): DocumentSnapshot {
  return {
    version: 1,
    kind: "internal_operational_document",
    org: {
      id: "org-jaro",
      name: "Jaro Green Stall",
      displayName: "Jaro Green Stall",
      address: "Jaro, Iloilo City",
    },
    document: {
      type: "grn",
      typeLabel: "Goods received note",
      number: "GRN-2026-000123",
      issuedAt: "2026-12-13T05:55:00.000Z",
      occurredAt: "2026-12-13T05:55:00.000Z",
      status: "issued",
      reason: null,
      note: null,
      reference: "88421",
      createdBy: "Maria",
      disclaimer: INTERNAL_DOCUMENT_DISCLAIMER,
    },
    movement: {
      id: "movement-1",
      type: "receive",
      occurredAt: "2026-12-13T05:55:00.000Z",
      quantityMilli: 2500,
      unitCostCentavos: 4500,
    },
    supplier: { id: "supplier-1", name: "Jaro Vegetable Trading" },
    lines: [
      {
        lineNo: 1,
        movementId: "movement-1",
        productId: "product-1",
        lotId: "lot-1",
        description: "Pechay",
        sku: "VEG-001",
        unit: "kg",
        quantityMilli: 2500,
        unitCostCentavos: 4500,
        lineTotalCentavos: 11250,
        lotCode: "L-0412",
        expiresAt: "2026-12-16T00:00:00.000Z",
        note: null,
      },
    ],
    totals: { quantityMilli: 2500, totalCentavos: 11250, currency: "PHP" },
    template: {
      paperDefault: "a4",
      footerText: null,
      legend: INTERNAL_DOCUMENT_DISCLAIMER,
    },
  };
}

describe("document type mapping", () => {
  it("maps each movement type to its slip and prefix", () => {
    expect(documentTypeForMovement("receive")).toBe("grn");
    expect(documentTypeForMovement("issue")).toBe("issue");
    expect(documentTypeForMovement("waste")).toBe("waste");
    expect(documentTypeForMovement("adjust")).toBe("adjust");
    expect(documentTypeForMovement("return")).toBe("return");

    expect(DOCUMENT_PREFIX).toEqual({
      grn: "GRN",
      issue: "ISS",
      waste: "WST",
      adjust: "ADJ",
      return: "RET",
    });
    expect(DOCUMENT_TYPES).toHaveLength(5);
  });

  it("has a .length-5 movement map and no invoice/receipt labels", () => {
    expect(Object.keys(DOCUMENT_TYPE_BY_MOVEMENT)).toHaveLength(5);
    for (const label of Object.values(DOCUMENT_TYPE_LABEL)) {
      expect(label.toLowerCase()).not.toContain("invoice");
      expect(label.toLowerCase()).not.toContain("official receipt");
      expect(label.toLowerCase()).not.toContain("vat");
    }
  });

  it("rejects an unknown movement type at runtime", () => {
    expect(() => documentTypeForMovement("sale" as never)).toThrow(/no document/i);
  });
});

describe("document number formatting", () => {
  it("pads to six digits and keeps one continuous counter", () => {
    expect(formatDocumentNumber("GRN", "2026-12-13T08:42:00.000Z", 1)).toBe("GRN-2026-000001");
    expect(formatDocumentNumber("GRN", "2026-12-13T08:42:00.000Z", 123)).toBe("GRN-2026-000123");
    expect(formatDocumentNumber("ISS", "2026-06-01T00:00:00.000Z", 4567)).toBe("ISS-2026-004567");
  });

  it("uses the Manila year at the UTC boundary, not the UTC year", () => {
    // 31 Dec 2026 16:30Z is 1 Jan 2027 00:30 in Asia/Manila.
    expect(formatDocumentNumber("WST", "2026-12-31T16:30:00.000Z", 7)).toBe("WST-2027-000007");
    expect(formatDocumentNumber("WST", "2026-12-31T15:30:00.000Z", 7)).toBe("WST-2026-000007");
  });

  it("honours a different pad width and grows past it", () => {
    expect(formatDocumentNumber("ADJ", "2026-01-01T00:00:00.000Z", 12, 4)).toBe("ADJ-2026-0012");
    expect(formatDocumentNumber("ADJ", "2026-01-01T00:00:00.000Z", 1_000_000)).toBe(
      "ADJ-2026-1000000",
    );
  });

  it("rejects a zero sequence or an invalid date", () => {
    expect(() => formatDocumentNumber("GRN", "2026-01-01T00:00:00.000Z", 0)).toThrow();
    expect(() => formatDocumentNumber("GRN", "not-a-date", 1)).toThrow(/ISO-8601/);
  });
});

describe("line totals", () => {
  it("computes integer centavos from thousandths and centavos", () => {
    expect(lineTotalCentavos(2500, 4500)).toBe(11250); // 2.500 kg @ 45.00
    expect(lineTotalCentavos(1000, 6000)).toBe(6000);
    expect(lineTotalCentavos(750, 4500)).toBe(3375); // waste: 0.750 kg
  });

  it("uses the magnitude so issue/waste stay positive line values", () => {
    expect(lineTotalCentavos(-2500, 4500)).toBe(11250);
    expect(lineTotalCentavos(-750, 4500)).toBe(3375);
  });

  it("rounds half away from zero without float storage", () => {
    expect(lineTotalCentavos(500, 1)).toBe(1);
    expect(lineTotalCentavos(499, 1)).toBe(0);
    expect(lineTotalCentavos(1500, 3)).toBe(5); // 4.5 rounds to 5
  });

  it("returns zero when no cost exists and rejects non-integers", () => {
    expect(lineTotalCentavos(2500, null)).toBe(0);
    expect(lineTotalCentavos(2500, undefined)).toBe(0);
    expect(() => lineTotalCentavos(2.5, 4500)).toThrow(/integers/);
    expect(() => lineTotalCentavos(2500, 45.5)).toThrow(/integers/);
  });
});

describe("snapshot and content hash", () => {
  it("hashes canonical JSON so key order does not change the hash", () => {
    const snapshot = sampleSnapshot();
    const reordered: DocumentSnapshot = {
      template: snapshot.template,
      totals: snapshot.totals,
      lines: snapshot.lines,
      supplier: snapshot.supplier,
      movement: snapshot.movement,
      document: snapshot.document,
      org: snapshot.org,
      kind: snapshot.kind,
      version: snapshot.version,
    };
    const hash = documentContentHash(snapshot);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(documentContentHash(reordered)).toBe(hash);
  });

  it("changes the hash when a frozen value changes", () => {
    const snapshot = sampleSnapshot();
    const changed: DocumentSnapshot = {
      ...snapshot,
      totals: { ...snapshot.totals, totalCentavos: 11251 },
    };
    expect(documentContentHash(changed)).not.toBe(documentContentHash(snapshot));
  });

  it("carries the full printable payload and the internal-only legend", () => {
    const snapshot = sampleSnapshot();
    expect(snapshot.document.disclaimer).toBe(INTERNAL_DOCUMENT_DISCLAIMER);
    expect(INTERNAL_DOCUMENT_DISCLAIMER).toBe(
      "Internal record — not an official invoice. Not valid for claim of input tax.",
    );
    expect(snapshot.document.number).toBe("GRN-2026-000123");
    expect(snapshot.org.displayName).toBe("Jaro Green Stall");
    expect(snapshot.lines[0]?.lotCode).toBe("L-0412");
    expect(snapshot.lines[0]?.sku).toBe("VEG-001");
    expect(snapshot.lines[0]?.unit).toBe("kg");
    expect(snapshot.totals.totalCentavos).toBe(11250);

    const json = JSON.stringify(snapshot).toUpperCase();
    for (const forbidden of ['"VAT"', '"TIN"', '"ATP"', '"PTU"', '"BIR"', '"TIN_TYPE"']) {
      expect(json).not.toContain(forbidden);
    }
  });
});

describe("print pagination and copy labels", () => {
  it("keeps a line row on one page and repeats the header per page", () => {
    const lines = Array.from({ length: 19 }, (_, index) => ({ lineNo: index + 1 }));
    const pages = paginateDocumentLines(lines, "a4");
    expect(pages).toHaveLength(2);
    expect(pages[0]?.lines).toHaveLength(ROWS_PER_PAGE.a4);
    expect(pages[1]?.lines).toHaveLength(19 - ROWS_PER_PAGE.a4);
    expect(pages.every((page) => page.totalPages === 2)).toBe(true);
  });

  it("returns one empty page for a document with no lines", () => {
    const pages = paginateDocumentLines([], "80mm");
    expect(pages).toEqual([{ pageNumber: 1, totalPages: 1, lines: [] }]);
  });

  it("paginates 80 mm at the safe row count", () => {
    const pages = paginateDocumentLines(
      Array.from({ length: ROWS_PER_PAGE["80mm"] + 1 }, () => ({})),
      "80mm",
    );
    expect(pages).toHaveLength(2);
    expect(pages[0]?.lines).toHaveLength(ROWS_PER_PAGE["80mm"]);
  });

  it("sums absolute quantities for the printed total", () => {
    const snapshot = sampleSnapshot();
    expect(snapshotQuantity(snapshot.lines)).toBe(2500);
    expect(
      snapshotQuantity([
        ...snapshot.lines,
        { ...snapshot.lines[0], lineNo: 2, quantityMilli: -500 },
      ]),
    ).toBe(3000);
  });

  it("labels only reprints with COPY and a copy number", () => {
    expect(copyLabel(0)).toBeNull();
    expect(copyLabel(1)).toBe("REPRINT · COPY 1");
    expect(copyLabel(3)).toBe("REPRINT · COPY 3");
    expect(copyLabel(-1)).toBeNull();
    expect(copyLabel(1.5)).toBeNull();
  });

  it("gives each slip type custody labels", () => {
    expect(signatureLabels("grn")).toEqual(["Received by", "Checked by"]);
    expect(signatureLabels("issue")).toEqual(["Received by", "Released by"]);
    expect(signatureLabels("waste")).toEqual(["Witness", "Recorded by"]);
    expect(signatureLabels("adjust")).toEqual(["Counted by", "Checked by"]);
  });
});

describe("paper formats and URLs", () => {
  it("defaults an unknown format to A4", () => {
    expect(parsePaperFormat("80mm")).toBe("80mm");
    expect(parsePaperFormat("a4")).toBe("a4");
    expect(parsePaperFormat("A5")).toBe("a4");
    expect(parsePaperFormat(null, "80mm")).toBe("80mm");
  });

  it("puts the exact document number in the PDF filename", () => {
    expect(documentPdfFilename("GRN-2026-000123")).toBe("GRN-2026-000123.pdf");
    expect(documentPdfFilename("ISS/2026 000124")).toBe("ISS-2026-000124.pdf");
  });

  it("builds print and PDF links without losing the copy number", () => {
    expect(documentPrintHref("doc-1", "80mm", 2)).toBe("/documents/doc-1/print?format=80mm&copy=2");
    expect(documentPrintHref("doc-1", "a4")).toBe("/documents/doc-1/print?format=a4");
  });
});

describe("PDF generation", () => {
  it("builds a valid PDF from the snapshot with a standard font", async () => {
    const bytes = await buildDocumentPdf(sampleSnapshot(), {
      format: "80mm",
      status: "issued",
      copyNumber: 0,
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it("builds an A4 copy that can carry a void mark and copy label", async () => {
    const bytes = await buildDocumentPdf(sampleSnapshot(), {
      format: "a4",
      status: "void",
      copyNumber: 2,
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(1000);
  });
});
