import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from "pdf-lib";
import { copyLabel } from "./format";
import type { DocumentSnapshot, DocumentSnapshotLine, DocumentStatus, PaperFormat } from "./types";

/**
 * Server PDF generated from the frozen snapshot. pdf-lib with a standard
 * WinAnsi font, no Chromium/Puppeteer. The peso sign is not in WinAnsi, so the
 * PDF prints "PHP " while the HTML slip keeps ₱.
 *
 * The PDF is a convenience copy. The HTML print view remains the primary path
 * and the only one that works offline.
 */

const BLACK = rgb(0, 0, 0);
const A4 = { width: 595.28, height: 841.89, margin: 45, bottom: 86 };
const A4_COLUMNS = {
  line: 47,
  description: 77,
  lot: 281,
  qtyRight: 419,
  costRight: 479,
  amountRight: 548,
};
const MM80 = { width: 226.77, margin: 11.34, bottom: 24 };

export interface DocumentPdfOptions {
  format: PaperFormat;
  status: DocumentStatus;
  copyNumber: number;
}

export async function buildDocumentPdf(
  snapshot: DocumentSnapshot,
  options: DocumentPdfOptions,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${snapshot.document.number} ${snapshot.document.typeLabel}`);
  pdf.setAuthor(snapshot.org.displayName);
  pdf.setSubject("Internal record - not an official invoice");
  pdf.setCreator("Vegetable Inventory");

  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    mono: await pdf.embedFont(StandardFonts.Courier),
    monoBold: await pdf.embedFont(StandardFonts.CourierBold),
  };

  if (options.format === "80mm") {
    drawReceipt(pdf, snapshot, options, fonts);
  } else {
    drawA4(pdf, snapshot, options, fonts);
  }

  // Page numbers are added after pagination is known. Thermal receipts keep a
  // small centred footer; A4 gets a right-aligned footer.
  const pages = pdf.getPages();
  pages.forEach((page, index) => {
    if (options.format === "80mm") {
      drawCentered(
        page,
        `Page ${index + 1} of ${pages.length}`,
        MM80.width / 2,
        11,
        6.5,
        fonts.mono,
      );
    } else {
      drawRight(
        page,
        `Page ${index + 1} of ${pages.length}`,
        A4.width - A4.margin,
        32,
        8,
        fonts.regular,
      );
      drawText(page, "Internal record - not a tax document", A4.margin, 32, 8, fonts.regular);
    }
  });

  return pdf.save();
}

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
  mono: PDFFont;
  monoBold: PDFFont;
}

// --- Text helpers -----------------------------------------------------------

/** WinAnsi-safe text; unsupported glyphs become "?" instead of throwing. */
function encodeSafe(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\u20b1/g, "PHP ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/[^\u0020-\u007E\u00A0-\u00FF\u2013\u2014\u00B7]/g, "?");
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = encodeSafe(text).replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
      continue;
    }
    let chunk = "";
    for (const char of word) {
      if (chunk && font.widthOfTextAtSize(chunk + char, size) > maxWidth) {
        lines.push(chunk);
        chunk = char;
      } else {
        chunk += char;
      }
    }
    current = chunk;
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function drawText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  size: number,
  font: PDFFont,
): void {
  page.drawText(encodeSafe(text), { x, y, size, font, color: BLACK });
}

function drawRight(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: PDFFont,
): void {
  const clean = encodeSafe(text);
  const width = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: rightX - width, y, size, font, color: BLACK });
}

function drawCentered(
  page: PDFPage,
  text: string,
  centerX: number,
  y: number,
  size: number,
  font: PDFFont,
): void {
  const clean = encodeSafe(text);
  const width = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: centerX - width / 2, y, size, font, color: BLACK });
}

function rule(page: PDFPage, x1: number, y: number, x2: number, thickness = 0.6): void {
  page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color: BLACK });
}

function groupThousands(value: number): string {
  const digits = String(Math.trunc(Math.abs(value)));
  let out = "";
  for (let index = 0; index < digits.length; index += 1) {
    if (index > 0 && (digits.length - index) % 3 === 0) out += ",";
    out += digits[index];
  }
  return `${value < 0 ? "-" : ""}${out}`;
}

function moneyFixed(centavos: number): string {
  const safe = Number.isFinite(centavos) ? Math.round(centavos) : 0;
  const whole = Math.trunc(Math.abs(safe) / 100);
  const cents = Math.abs(safe) % 100;
  return `${safe < 0 ? "-" : ""}${groupThousands(whole)}.${String(cents).padStart(2, "0")}`;
}

function money(centavos: number, currency: string): string {
  return `${currency === "PHP" ? "PHP " : `${currency} `}${moneyFixed(centavos)}`;
}

function qtyFixed(milli: number): string {
  if (!Number.isFinite(milli)) return "0.000";
  const magnitude = Math.abs(Math.round(milli));
  const whole = Math.trunc(magnitude / 1000);
  const frac = magnitude % 1000;
  return `${milli < 0 ? "-" : ""}${whole}.${String(frac).padStart(3, "0")}`;
}

function manilaParts(value: string): { date: string; time: string; short: string } {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: value, time: "", short: value };
  const day = new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
  const time = new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  const short = new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    day: "2-digit",
    month: "short",
  }).format(date);
  return { date: day, time, short };
}

function signatureLabels(type: DocumentSnapshot["document"]["type"]): [string, string] {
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

function lineDescription(line: DocumentSnapshotLine): string {
  return line.sku ? `${line.description} (${line.sku})` : line.description;
}

function lineLot(line: DocumentSnapshotLine): string[] {
  const parts: string[] = [];
  if (line.lotCode) parts.push(`Lot ${line.lotCode}`);
  if (line.expiresAt) parts.push(`Exp ${manilaParts(line.expiresAt).short}`);
  return parts;
}

// --- A4 ---------------------------------------------------------------------

function drawA4Header(
  page: PDFPage,
  snapshot: DocumentSnapshot,
  options: DocumentPdfOptions,
  fonts: Fonts,
): number {
  const left = A4.margin;
  const right = A4.width - A4.margin;
  drawText(page, snapshot.org.displayName, left, A4.height - 52, 16, fonts.bold);
  let y = A4.height - 66;
  if (snapshot.org.address) {
    for (const line of wrapText(snapshot.org.address, fonts.regular, 8.5, 250).slice(0, 2)) {
      drawText(page, line, left, y, 8.5, fonts.regular);
      y -= 10;
    }
  }
  drawRight(page, snapshot.document.typeLabel, right, A4.height - 52, 13, fonts.bold);
  drawRight(page, `No. ${snapshot.document.number}`, right, A4.height - 66, 10, fonts.mono);
  const issued = manilaParts(snapshot.document.issuedAt);
  drawRight(page, `Issued ${issued.date} ${issued.time}`, right, A4.height - 79, 8, fonts.regular);
  const copy = copyLabel(options.copyNumber);
  if (copy) drawRight(page, copy, right, A4.height - 90, 8, fonts.bold);
  if (options.status === "void") {
    drawText(page, "VOID - NOT AN ACTIVE RECORD", left, y - 2, 10, fonts.bold);
    y -= 14;
  }
  rule(page, left, y - 2, right, 1);
  y -= 16;

  const meta: Array<[string, string]> = [
    [
      "Occurred",
      `${manilaParts(snapshot.document.occurredAt).date} ${manilaParts(snapshot.document.occurredAt).time}`,
    ],
    ["Recorded by", snapshot.document.createdBy],
  ];
  if (snapshot.supplier) meta.unshift(["Supplier", snapshot.supplier.name]);
  if (snapshot.document.reference) meta.push(["Reference", snapshot.document.reference]);
  for (const [label, value] of meta) {
    drawText(page, `${label}:`, left, y, 8.5, fonts.bold);
    drawText(page, value, left + 66, y, 8.5, fonts.regular);
    y -= 11;
  }
  if (snapshot.document.reason) {
    drawText(page, "Reason:", left, y, 8.5, fonts.bold);
    const lines = wrapText(snapshot.document.reason, fonts.regular, 8.5, right - left - 66);
    lines.forEach((line, index) => {
      drawText(page, line, left + 66, y - index * 10, 8.5, fonts.regular);
    });
    y -= Math.max(lines.length, 1) * 10;
  }
  if (snapshot.document.note) {
    drawText(page, "Note:", left, y, 8.5, fonts.bold);
    const lines = wrapText(snapshot.document.note, fonts.regular, 8.5, right - left - 66);
    lines.slice(0, 3).forEach((line, index) => {
      drawText(page, line, left + 66, y - index * 10, 8.5, fonts.regular);
    });
    y -= Math.max(Math.min(lines.length, 3), 1) * 10;
  }
  y -= 8;
  return y;
}

function drawA4TableHeader(page: PDFPage, y: number, fonts: Fonts): number {
  drawText(page, "Line", A4_COLUMNS.line, y, 8, fonts.bold);
  drawText(page, "Item", A4_COLUMNS.description, y, 8, fonts.bold);
  drawText(page, "Lot / expiry", A4_COLUMNS.lot, y, 8, fonts.bold);
  drawRight(page, "Qty", A4_COLUMNS.qtyRight, y, 8, fonts.bold);
  drawRight(page, "Unit cost", A4_COLUMNS.costRight, y, 8, fonts.bold);
  drawRight(page, "Amount", A4_COLUMNS.amountRight, y, 8, fonts.bold);
  rule(page, A4_COLUMNS.line, y - 5, A4_COLUMNS.amountRight, 0.8);
  return y - 16;
}

function drawA4Line(page: PDFPage, y: number, line: DocumentSnapshotLine, fonts: Fonts): number {
  const description = wrapText(lineDescription(line), fonts.regular, 9, 196).slice(0, 2);
  const lot = lineLot(line);
  const rows = Math.max(description.length, lot.length, 1);
  const height = rows * 10.5 + 6;
  drawText(page, String(line.lineNo), A4_COLUMNS.line, y, 8.5, fonts.mono);
  description.forEach((text, index) => {
    drawText(page, text, A4_COLUMNS.description, y - index * 10.5, 9, fonts.regular);
  });
  lot.forEach((text, index) => {
    drawText(page, text, A4_COLUMNS.lot, y - index * 9, 7.5, fonts.regular);
  });
  drawRight(
    page,
    `${qtyFixed(line.quantityMilli)} ${line.unit}`,
    A4_COLUMNS.qtyRight,
    y,
    8.5,
    fonts.mono,
  );
  drawRight(
    page,
    line.unitCostCentavos === null ? "-" : moneyFixed(line.unitCostCentavos),
    A4_COLUMNS.costRight,
    y,
    8.5,
    fonts.mono,
  );
  drawRight(page, moneyFixed(line.lineTotalCentavos), A4_COLUMNS.amountRight, y, 8.5, fonts.mono);
  rule(page, A4_COLUMNS.line, y - height + 4, A4_COLUMNS.amountRight, 0.3);
  return y - height;
}

function drawA4Totals(page: PDFPage, snapshot: DocumentSnapshot, y: number, fonts: Fonts): number {
  let cursor = y - 4;
  rule(page, A4_COLUMNS.lot, cursor + 4, A4_COLUMNS.amountRight, 0.8);
  cursor -= 12;
  const totalQty = snapshot.lines.reduce((sum, line) => sum + Math.abs(line.quantityMilli), 0);
  drawText(page, "Total quantity", A4_COLUMNS.lot, cursor, 8.5, fonts.bold);
  drawRight(page, qtyFixed(totalQty), A4_COLUMNS.amountRight, cursor, 8.5, fonts.mono);
  cursor -= 14;
  drawText(page, "TOTAL", A4_COLUMNS.lot, cursor, 9.5, fonts.bold);
  drawRight(
    page,
    money(snapshot.totals.totalCentavos, snapshot.totals.currency),
    A4_COLUMNS.amountRight,
    cursor,
    9.5,
    fonts.monoBold,
  );
  return cursor - 18;
}

function drawA4Signatures(
  page: PDFPage,
  snapshot: DocumentSnapshot,
  y: number,
  fonts: Fonts,
): number {
  const [leftLabel, rightLabel] = signatureLabels(snapshot.document.type);
  const left = A4.margin;
  const right = A4.width - A4.margin;
  let cursor = y - 10;
  rule(page, left, cursor + 10, left + 190, 0.5);
  rule(page, right - 190, cursor + 10, right, 0.5);
  drawText(page, leftLabel, left, cursor - 2, 8, fonts.regular);
  drawText(page, rightLabel, right - 190, cursor - 2, 8, fonts.regular);
  cursor -= 26;
  const disclaimer = wrapText(snapshot.document.disclaimer, fonts.bold, 8.5, right - left);
  for (const line of disclaimer) {
    drawText(page, line, left, cursor, 8.5, fonts.bold);
    cursor -= 10;
  }
  drawText(
    page,
    "This is an internal stock record. It is not an invoice, official receipt or proof of tax.",
    left,
    cursor,
    7.5,
    fonts.regular,
  );
  return cursor - 10;
}

function drawA4(
  pdf: PDFDocument,
  snapshot: DocumentSnapshot,
  options: DocumentPdfOptions,
  fonts: Fonts,
): void {
  let page = pdf.addPage([A4.width, A4.height]);
  let y = drawA4Header(page, snapshot, options, fonts);
  y = drawA4TableHeader(page, y, fonts);

  for (const line of snapshot.lines) {
    const estimated = 3 * 10.5 + 8;
    if (y - estimated < A4.bottom + 120) {
      page = pdf.addPage([A4.width, A4.height]);
      y = drawA4Header(page, snapshot, options, fonts);
      y = drawA4TableHeader(page, y, fonts);
    }
    y = drawA4Line(page, y, line, fonts);
  }

  if (y < A4.bottom + 150) {
    page = pdf.addPage([A4.width, A4.height]);
    y = drawA4Header(page, snapshot, options, fonts);
  }
  y = drawA4Totals(page, snapshot, y, fonts);
  drawA4Signatures(page, snapshot, y, fonts);
}

// --- 80 mm receipt ----------------------------------------------------------

function drawReceiptHeader(
  page: PDFPage,
  snapshot: DocumentSnapshot,
  options: DocumentPdfOptions,
  fonts: Fonts,
  top: number,
): number {
  const center = MM80.width / 2;
  let y = top - 14;
  for (const line of wrapText(snapshot.org.displayName, fonts.monoBold, 9.5, 200).slice(0, 2)) {
    drawCentered(page, line, center, y, 9.5, fonts.monoBold);
    y -= 11;
  }
  if (snapshot.org.address) {
    for (const line of wrapText(snapshot.org.address, fonts.mono, 7, 196).slice(0, 2)) {
      drawCentered(page, line, center, y, 7, fonts.mono);
      y -= 8.5;
    }
  }
  rule(page, MM80.margin, y + 2, MM80.width - MM80.margin, 0.6);
  y -= 10;
  drawCentered(page, snapshot.document.typeLabel.toUpperCase(), center, y, 9, fonts.monoBold);
  y -= 11;
  drawCentered(page, `No. ${snapshot.document.number}`, center, y, 8.5, fonts.mono);
  y -= 10;
  const issued = manilaParts(snapshot.document.issuedAt);
  drawCentered(page, `Date: ${issued.date} ${issued.time}`, center, y, 7.5, fonts.mono);
  y -= 9;
  drawCentered(page, `By: ${snapshot.document.createdBy}`, center, y, 7.5, fonts.mono);
  y -= 9;
  if (snapshot.supplier) {
    for (const line of wrapText(`Supplier: ${snapshot.supplier.name}`, fonts.mono, 7.5, 196).slice(
      0,
      2,
    )) {
      drawCentered(page, line, center, y, 7.5, fonts.mono);
      y -= 9;
    }
  }
  const copy = copyLabel(options.copyNumber);
  if (copy) {
    drawCentered(page, copy, center, y, 8, fonts.monoBold);
    y -= 10;
  }
  if (options.status === "void") {
    drawCentered(page, "*** VOID ***", center, y, 9, fonts.monoBold);
    y -= 11;
  }
  rule(page, MM80.margin, y, MM80.width - MM80.margin, 0.6);
  return y - 12;
}

function drawReceiptLine(
  page: PDFPage,
  y: number,
  line: DocumentSnapshotLine,
  fonts: Fonts,
): number {
  const left = MM80.margin;
  const right = MM80.width - MM80.margin;
  let cursor = y;
  const description = wrapText(lineDescription(line), fonts.mono, 8.5, 196).slice(0, 2);
  description.forEach((text, index) => {
    drawText(page, text, left, cursor - index * 9.5, 8.5, fonts.mono);
  });
  cursor -= description.length * 9.5;
  const lot = lineLot(line);
  if (lot.length > 0) {
    drawText(page, lot.join("  "), left, cursor, 6.5, fonts.mono);
    cursor -= 7.5;
  }
  const amount = moneyFixed(line.lineTotalCentavos);
  const cost = line.unitCostCentavos === null ? "" : ` @ ${moneyFixed(line.unitCostCentavos)}`;
  drawText(
    page,
    `${qtyFixed(Math.abs(line.quantityMilli))} ${line.unit}${cost}`,
    left,
    cursor,
    8,
    fonts.mono,
  );
  drawRight(page, amount, right, cursor, 8, fonts.mono);
  return cursor - 9;
}

function drawReceiptTotals(
  page: PDFPage,
  snapshot: DocumentSnapshot,
  y: number,
  fonts: Fonts,
): number {
  const left = MM80.margin;
  const right = MM80.width - MM80.margin;
  let cursor = y - 2;
  rule(page, left, cursor + 2, right, 0.6);
  cursor -= 11;
  const totalQty = snapshot.lines.reduce((sum, line) => sum + Math.abs(line.quantityMilli), 0);
  drawText(page, "TOTAL QTY", left, cursor, 8, fonts.monoBold);
  drawRight(page, qtyFixed(totalQty), right, cursor, 8, fonts.mono);
  cursor -= 12;
  drawText(page, "TOTAL", left, cursor, 9, fonts.monoBold);
  drawRight(
    page,
    money(snapshot.totals.totalCentavos, snapshot.totals.currency),
    right,
    cursor,
    9,
    fonts.monoBold,
  );
  return cursor - 12;
}

function drawReceiptNotes(
  page: PDFPage,
  snapshot: DocumentSnapshot,
  y: number,
  fonts: Fonts,
): number {
  const left = MM80.margin;
  let cursor = y;
  const notes: Array<[string, string | null]> = [
    ["Reason", snapshot.document.reason],
    ["Note", snapshot.document.note],
    ["Ref", snapshot.document.reference],
  ];
  for (const [label, value] of notes) {
    if (!value) continue;
    const lines = wrapText(`${label}: ${value}`, fonts.mono, 7, 200).slice(0, 3);
    for (const line of lines) {
      drawText(page, line, left, cursor, 7, fonts.mono);
      cursor -= 8.5;
    }
  }
  if (snapshot.template.footerText) {
    const lines = wrapText(snapshot.template.footerText, fonts.mono, 7, 200).slice(0, 2);
    for (const line of lines) {
      drawText(page, line, left, cursor, 7, fonts.mono);
      cursor -= 8.5;
    }
  }
  return cursor - 4;
}

function drawReceiptSignatures(
  page: PDFPage,
  snapshot: DocumentSnapshot,
  y: number,
  fonts: Fonts,
): number {
  const left = MM80.margin;
  const center = MM80.width / 2;
  const [leftLabel, rightLabel] = signatureLabels(snapshot.document.type);
  let cursor = y - 4;
  rule(page, left, cursor, center - 4, 0.5);
  rule(page, center + 4, cursor, MM80.width - MM80.margin, 0.5);
  cursor -= 8;
  drawCentered(page, leftLabel, (left + center - 4) / 2, cursor, 6.5, fonts.mono);
  drawCentered(
    page,
    rightLabel,
    (center + 4 + MM80.width - MM80.margin) / 2,
    cursor,
    6.5,
    fonts.mono,
  );
  cursor -= 12;
  const disclaimer = wrapText(snapshot.document.disclaimer, fonts.monoBold, 7, 200);
  for (const line of disclaimer) {
    drawCentered(page, line, center, cursor, 7, fonts.monoBold);
    cursor -= 8.5;
  }
  return cursor - 6;
}

function drawReceipt(
  pdf: PDFDocument,
  snapshot: DocumentSnapshot,
  options: DocumentPdfOptions,
  fonts: Fonts,
): void {
  const perPage = 4;
  const chunks: DocumentSnapshotLine[][] = [];
  for (let index = 0; index < snapshot.lines.length; index += perPage) {
    chunks.push(snapshot.lines.slice(index, index + perPage));
  }
  if (chunks.length === 0) chunks.push([]);

  chunks.forEach((chunk, index) => {
    const isLast = index === chunks.length - 1;
    const noteLines = [
      snapshot.document.reason,
      snapshot.document.note,
      snapshot.document.reference,
      snapshot.template.footerText,
    ].filter(Boolean).length;
    const height = Math.min(
      1200,
      Math.max(300, 140 + chunk.length * 32 + (isLast ? 150 + noteLines * 9 : 16)),
    );
    const page = pdf.addPage([MM80.width, height]);
    let y = drawReceiptHeader(page, snapshot, options, fonts, height);
    for (const line of chunk) {
      y = drawReceiptLine(page, y, line, fonts);
    }
    if (isLast) {
      y = drawReceiptTotals(page, snapshot, y, fonts);
      y = drawReceiptNotes(page, snapshot, y, fonts);
      drawReceiptSignatures(page, snapshot, y, fonts);
    }
  });
}
