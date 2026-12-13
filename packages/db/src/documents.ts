import { createHash, randomUUID } from "node:crypto";
import { int, nowIso, stableStringify, text, trimmed } from "./core";
import { normalizePageRequest, type PageRequest, type PageResult } from "./pagination";
import { isUniqueViolation, paramList, query, type SqlExecutor, withTransaction } from "./pg";
import { AppError, type MovementType, type Unit } from "./types";

/**
 * Internal operational documents.
 *
 * This module is deliberately separate from sales/BIR invoicing. A document is
 * a frozen snapshot of exactly one movement (one line in this slice); the
 * movements ledger remains the source of truth. Nothing here prints "Invoice",
 * "Official Receipt", VAT, TIN or an authority number.
 *
 * Offline issuance is NOT implemented here. Number blocks are deferred to
 * phase 2, so every document number is allocated online inside the same
 * transaction that issues the document. Do not add a client-side number
 * allocator without the block table and its constraints.
 */

export const DOCUMENT_TYPES = ["grn", "issue", "waste", "adjust", "return"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export type DocumentStatus = "issued" | "void";

export const DOCUMENT_TYPE_BY_MOVEMENT: Record<MovementType, DocumentType> = {
  receive: "grn",
  issue: "issue",
  waste: "waste",
  adjust: "adjust",
  return: "return",
};

export const DOCUMENT_PREFIX: Record<DocumentType, string> = {
  grn: "GRN",
  issue: "ISS",
  waste: "WST",
  adjust: "ADJ",
  return: "RET",
};

export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  grn: "Goods received note",
  issue: "Issue slip",
  waste: "Waste / spoilage slip",
  adjust: "Stock adjustment slip",
  return: "Return slip",
};

/**
 * The only legend an internal document may carry. It is also part of the frozen
 * snapshot and the content hash, so a stored slip can always prove what it said.
 */
export const INTERNAL_DOCUMENT_DISCLAIMER =
  "Internal record \u2014 not an official invoice. Not valid for claim of input tax.";

export const DEFAULT_PAPER = "a4" as const;
export type PaperFormat = "a4" | "80mm";
export const PAPER_FORMATS: PaperFormat[] = ["a4", "80mm"];

export function isDocumentType(value: string): value is DocumentType {
  return (DOCUMENT_TYPES as readonly string[]).includes(value);
}

export function isPaperFormat(value: string): value is PaperFormat {
  return value === "a4" || value === "80mm";
}

export function documentTypeForMovement(type: MovementType): DocumentType {
  const docType = DOCUMENT_TYPE_BY_MOVEMENT[type];
  if (!docType) throw new AppError("invalid_input", "This movement type has no document");
  return docType;
}

/**
 * `GRN-2026-000123`: prefix + Manila business year + zero-padded counter.
 * The year is display only; the counter never resets.
 */
export function formatDocumentNumber(
  prefix: string,
  issuedAt: string,
  sequence: number,
  padWidth = 6,
): string {
  const timestamp = Date.parse(issuedAt);
  if (Number.isNaN(timestamp)) {
    throw new AppError("invalid_input", "issuedAt must be an ISO-8601 timestamp");
  }
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new AppError("invalid_input", "document number must be a positive integer");
  }
  const width = Number.isSafeInteger(padWidth) && padWidth >= 4 && padWidth <= 12 ? padWidth : 6;
  // The Philippines has observed UTC+8 without DST since 1978.
  const year = new Date(timestamp + 8 * 60 * 60 * 1000).getUTCFullYear();
  return `${prefix}-${year}-${String(sequence).padStart(width, "0")}`;
}

/**
 * Line value in integer centavos. Quantities are thousandths, so 2.5 kg at
 * 45.00/kg is 112.50. Rounded half away from zero without float math on the
 * stored integers.
 */
export function lineTotalCentavos(
  quantityMilli: number,
  unitCostCentavos: number | null | undefined,
): number {
  if (unitCostCentavos === null || unitCostCentavos === undefined) return 0;
  if (!Number.isSafeInteger(quantityMilli) || !Number.isSafeInteger(unitCostCentavos)) {
    throw new AppError("invalid_input", "Quantity and unit cost must be integers");
  }
  if (unitCostCentavos < 0) return 0;
  const magnitude = Math.abs(quantityMilli);
  return Math.trunc((magnitude * unitCostCentavos + 500) / 1000);
}

export interface DocumentSnapshotLine {
  lineNo: number;
  movementId: string;
  productId: string | null;
  lotId: string | null;
  description: string;
  sku: string | null;
  unit: Unit;
  quantityMilli: number;
  unitCostCentavos: number | null;
  lineTotalCentavos: number;
  lotCode: string | null;
  expiresAt: string | null;
  note: string | null;
}

export interface DocumentSnapshot {
  version: 1;
  kind: "internal_operational_document";
  org: {
    id: string;
    name: string;
    displayName: string;
    address: string | null;
  };
  document: {
    type: DocumentType;
    typeLabel: string;
    number: string;
    issuedAt: string;
    occurredAt: string;
    status: "issued";
    reason: string | null;
    note: string | null;
    reference: string | null;
    createdBy: string;
    disclaimer: string;
  };
  movement: {
    id: string;
    type: MovementType;
    occurredAt: string;
    quantityMilli: number;
    unitCostCentavos: number | null;
  };
  supplier: { id: string; name: string } | null;
  lines: DocumentSnapshotLine[];
  totals: {
    quantityMilli: number;
    totalCentavos: number;
    currency: string;
  };
  template: {
    paperDefault: PaperFormat;
    footerText: string | null;
    legend: string;
  };
}

/** SHA-256 of the canonical snapshot JSON. Stored and exposed as contentHash. */
export function documentContentHash(snapshot: DocumentSnapshot): string {
  return createHash("sha256").update(stableStringify(snapshot)).digest("hex");
}

export interface DocumentLine {
  id: string;
  lineNo: number;
  movementId: string | null;
  productId: string | null;
  lotId: string | null;
  description: string;
  sku: string | null;
  unit: Unit;
  quantityMilli: number;
  unitCostCentavos: number | null;
  lineTotalCentavos: number;
  lotCode: string | null;
  expiresAt: string | null;
  note: string | null;
}

export interface DocumentEvent {
  id: string;
  type: "issued" | "printed" | "reprinted" | "voided" | "number_allocated";
  actorId: string | null;
  actor: string;
  detail: unknown;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  orgId: string;
  type: DocumentType;
  typeLabel: string;
  number: string;
  status: DocumentStatus;
  issuedAt: string;
  occurredAt: string;
  movementId: string;
  supplierId: string | null;
  supplierName: string | null;
  productName: string;
  sku: string | null;
  unit: Unit | null;
  quantityMilli: number | null;
  totalCentavos: number;
  currency: string;
  reprintCount: number;
  voidedAt: string | null;
  createdBy: string;
}

export interface DocumentDetail extends DocumentSummary {
  seriesId: string;
  documentNumber: number;
  reason: string | null;
  note: string | null;
  reference: string | null;
  snapshot: DocumentSnapshot;
  contentHash: string;
  voidedBy: string | null;
  voidReason: string | null;
  lines: DocumentLine[];
  events: DocumentEvent[];
}

export interface DocumentProfile {
  orgId: string;
  orgName: string;
  displayName: string;
  address: string | null;
  footerText: string | null;
  defaultPaper: PaperFormat;
}

export interface DocumentFilter {
  movementId?: string;
  type?: DocumentType;
  status?: DocumentStatus | "all";
}

export interface IssueDocumentInput {
  movementId: string;
  createdBy: string;
  createdById?: string | null;
}

export interface IssueDocumentResult {
  document: DocumentDetail;
  duplicate: boolean;
}

type Row = Record<string, unknown>;

interface DocumentRow extends Row {
  id: string;
  org_id: string;
  doc_type: string;
  series_id: string;
  document_number: unknown;
  number_text: string;
  status: string;
  issued_at: string;
  occurred_at: string;
  movement_id: string;
  supplier_id: string | null;
  supplier_name?: string | null;
  currency: string;
  total_centavos: unknown;
  reason: string | null;
  note: string | null;
  reference: string | null;
  snapshot_json: string;
  content_hash: string;
  reprint_count: unknown;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  created_by: string;
  first_description?: string | null;
  first_quantity_milli?: unknown;
  first_unit?: string | null;
  first_sku?: string | null;
}

function documentType(value: unknown): DocumentType {
  const raw = String(value ?? "");
  if (!isDocumentType(raw)) throw new AppError("server_error", "Unknown document type", 500);
  return raw;
}

function documentStatus(value: unknown): DocumentStatus {
  return String(value) === "void" ? "void" : "issued";
}

function mapSummary(row: DocumentRow): DocumentSummary {
  const type = documentType(row.doc_type);
  return {
    id: String(row.id),
    orgId: String(row.org_id),
    type,
    typeLabel: DOCUMENT_TYPE_LABEL[type],
    number: String(row.number_text),
    status: documentStatus(row.status),
    issuedAt: String(row.issued_at),
    occurredAt: String(row.occurred_at),
    movementId: String(row.movement_id),
    supplierId: text(row.supplier_id),
    supplierName: text(row.supplier_name),
    productName: text(row.first_description) ?? "",
    sku: text(row.first_sku),
    unit: (text(row.first_unit) as Unit | null) ?? null,
    quantityMilli:
      row.first_quantity_milli === null || row.first_quantity_milli === undefined
        ? null
        : int(row.first_quantity_milli),
    totalCentavos: int(row.total_centavos),
    currency: String(row.currency ?? "PHP"),
    reprintCount: int(row.reprint_count),
    voidedAt: text(row.voided_at),
    createdBy: String(row.created_by),
  };
}

function mapLine(row: Row): DocumentLine {
  return {
    id: String(row.id),
    lineNo: int(row.line_no),
    movementId: text(row.movement_id),
    productId: text(row.product_id),
    lotId: text(row.lot_id),
    description: String(row.description),
    sku: text(row.sku),
    unit: String(row.unit) as Unit,
    quantityMilli: int(row.quantity_milli),
    unitCostCentavos:
      row.unit_cost_centavos === null || row.unit_cost_centavos === undefined
        ? null
        : int(row.unit_cost_centavos),
    lineTotalCentavos: int(row.line_total_centavos),
    lotCode: text(row.lot_code),
    expiresAt: text(row.expires_at),
    note: text(row.note),
  };
}

function mapEvent(row: Row): DocumentEvent {
  return {
    id: String(row.id),
    type: String(row.event_type) as DocumentEvent["type"],
    actorId: text(row.actor_id),
    actor: String(row.actor),
    detail: row.detail_json ? safeJson(String(row.detail_json)) : null,
    createdAt: String(row.created_at),
  };
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function parseSnapshot(value: string): DocumentSnapshot {
  const parsed = safeJson(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppError("server_error", "Document snapshot is unreadable", 500);
  }
  return parsed as DocumentSnapshot;
}

const DOCUMENT_SELECT = `SELECT d.*, s.name AS supplier_name,
  l.description AS first_description,
  l.quantity_milli AS first_quantity_milli,
  l.unit AS first_unit,
  l.sku AS first_sku
  FROM public.documents d
  LEFT JOIN public.suppliers s ON s.id = d.supplier_id AND s.org_id = d.org_id
  LEFT JOIN LATERAL (
    SELECT description, quantity_milli, unit, sku
    FROM public.document_lines
    WHERE document_id = d.id
    ORDER BY line_no
    LIMIT 1
  ) l ON true`;

export async function getDocumentProfile(orgId: string): Promise<DocumentProfile> {
  const rows = await query<{
    org_id: string;
    org_name: string;
    display_name: string | null;
    address: string | null;
    footer_text: string | null;
    default_paper: string | null;
  }>(
    `SELECT o.id AS org_id, o.name AS org_name, p.display_name, p.address, p.footer_text,
            p.default_paper
     FROM public.organizations o
     LEFT JOIN public.org_document_profiles p ON p.org_id = o.id
     WHERE o.id = $1`,
    [orgId],
  );
  const row = rows[0];
  if (!row) throw new AppError("not_found", "Organization not found", 404);
  return {
    orgId: row.org_id,
    orgName: row.org_name,
    displayName: text(row.display_name) ?? row.org_name,
    address: text(row.address),
    footerText: text(row.footer_text),
    defaultPaper: isPaperFormat(String(row.default_paper))
      ? (row.default_paper as PaperFormat)
      : "a4",
  };
}

export async function listDocumentsPage(
  orgId: string,
  filter: DocumentFilter = {},
  pageRequest: PageRequest = {},
): Promise<PageResult<DocumentSummary>> {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest);
  const params = paramList();
  const clauses: string[] = [`d.org_id = ${params.add(orgId)}`];
  if (filter.movementId) {
    clauses.push(`d.movement_id = ${params.add(filter.movementId)}`);
  }
  if (filter.type) {
    if (!isDocumentType(filter.type)) {
      throw new AppError("invalid_input", "Unknown document type");
    }
    clauses.push(`d.doc_type = ${params.add(filter.type)}`);
  }
  if (filter.status && filter.status !== "all") {
    if (filter.status !== "issued" && filter.status !== "void") {
      throw new AppError("invalid_input", "status must be issued, void or all");
    }
    clauses.push(`d.status = ${params.add(filter.status)}`);
  }
  const where = clauses.join(" AND ");
  const [totalRows, rows] = await Promise.all([
    query<{ total: unknown }>(
      `SELECT COUNT(*) AS total FROM public.documents d WHERE ${where}`,
      params.values,
    ),
    query<DocumentRow>(
      `${DOCUMENT_SELECT}
       WHERE ${where}
       ORDER BY d.issued_at DESC, d.id DESC
       LIMIT $${params.values.length + 1} OFFSET $${params.values.length + 2}`,
      [...params.values, limit, offset],
    ),
  ]);
  return {
    items: rows.map(mapSummary),
    total: int(totalRows[0]?.total),
    page,
    pageSize,
  };
}

export async function getDocument(orgId: string, id: string): Promise<DocumentDetail> {
  const documentRows = await query<DocumentRow>(
    `${DOCUMENT_SELECT} WHERE d.id = $1 AND d.org_id = $2`,
    [id, orgId],
  );
  const row = documentRows[0];
  if (!row) throw new AppError("not_found", "Document not found", 404);

  const [lineRows, eventRows] = await Promise.all([
    query<Row>(
      `SELECT * FROM public.document_lines
       WHERE document_id = $1 AND org_id = $2
       ORDER BY line_no`,
      [id, orgId],
    ),
    query<Row>(
      `SELECT * FROM public.document_events
       WHERE document_id = $1 AND org_id = $2
       ORDER BY created_at,
         CASE event_type
           WHEN 'number_allocated' THEN 0
           WHEN 'issued' THEN 1
           WHEN 'printed' THEN 2
           WHEN 'reprinted' THEN 3
           WHEN 'voided' THEN 4
           ELSE 5
         END,
         id`,
      [id, orgId],
    ),
  ]);

  return {
    ...mapSummary(row),
    seriesId: String(row.series_id),
    documentNumber: int(row.document_number),
    reason: text(row.reason),
    note: text(row.note),
    reference: text(row.reference),
    snapshot: parseSnapshot(String(row.snapshot_json)),
    contentHash: String(row.content_hash),
    voidedBy: text(row.voided_by),
    voidReason: text(row.void_reason),
    lines: lineRows.map(mapLine),
    events: eventRows.map(mapEvent),
  };
}

interface IssueMovementRow extends Row {
  id: string;
  type: string;
  quantity_milli: unknown;
  unit_cost_centavos: unknown;
  reason: string | null;
  note: string | null;
  reference: string | null;
  occurred_at: string;
  product_id: string;
  product_name: string;
  product_sku: string;
  product_unit: string;
  product_default_cost_centavos: unknown;
  lot_id: string | null;
  lot_code: string | null;
  lot_expires_at: string | null;
  lot_unit_cost_centavos: unknown;
  lot_supplier_id: string | null;
  supplier_name: string | null;
}

interface SeriesRow extends Row {
  id: string;
  prefix: string;
  pad_width: unknown;
  next_number: unknown;
  is_active: unknown;
}

function nullInt(value: unknown): number | null {
  return value === null || value === undefined ? null : int(value);
}

async function insertEvent(
  db: SqlExecutor,
  input: {
    orgId: string;
    documentId: string;
    type: DocumentEvent["type"];
    actor: string;
    actorId?: string | null;
    detail?: unknown;
    at: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO public.document_events
       (id, org_id, document_id, event_type, actor_id, actor, detail_json, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      randomUUID(),
      input.orgId,
      input.documentId,
      input.type,
      input.actorId ?? null,
      input.actor,
      input.detail === undefined ? null : JSON.stringify(input.detail),
      input.at,
    ],
  );
}

/**
 * Issue a document for one movement. The series counter, document, line and
 * audit events all commit together. Replaying the same movement returns the
 * existing active document instead of allocating a second number.
 */
export async function issueDocument(
  orgId: string,
  input: IssueDocumentInput,
): Promise<IssueDocumentResult> {
  const movementId = trimmed(input.movementId);
  if (!movementId) throw new AppError("invalid_input", "movementId is required");
  const createdBy = trimmed(input.createdBy) || "Admin";

  try {
    const result = await withTransaction(async (db) => {
      // Serialise issuance for this movement so two taps cannot mint two numbers.
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `document:${orgId}:${movementId}`,
      ]);

      const existing = (
        await db.query<{ id: string }>(
          `SELECT id FROM public.documents
           WHERE org_id = $1 AND movement_id = $2 AND status = 'issued'`,
          [orgId, movementId],
        )
      )[0];
      if (existing) return { id: existing.id, duplicate: true };

      const movementRows = await db.query<IssueMovementRow>(
        `SELECT m.id, m.type, m.quantity_milli, m.unit_cost_centavos, m.reason, m.note,
                m.reference, m.occurred_at, m.product_id,
                p.name AS product_name, p.sku AS product_sku, p.unit AS product_unit,
                p.default_cost_centavos AS product_default_cost_centavos,
                l.id AS lot_id, l.lot_code, l.expires_at AS lot_expires_at,
                l.unit_cost_centavos AS lot_unit_cost_centavos,
                l.supplier_id AS lot_supplier_id, s.name AS supplier_name
         FROM public.movements m
         JOIN public.products p ON p.id = m.product_id AND p.org_id = m.org_id
         LEFT JOIN public.lots l ON l.id = m.lot_id AND l.org_id = m.org_id
         LEFT JOIN public.suppliers s ON s.id = l.supplier_id AND s.org_id = m.org_id
         WHERE m.id = $1 AND m.org_id = $2`,
        [movementId, orgId],
      );
      const movement = movementRows[0];
      if (!movement) throw new AppError("not_found", "Movement not found", 404);

      const docType = documentTypeForMovement(movement.type as MovementType);
      const issuedAt = nowIso();

      const orgRows = await db.query<{
        org_name: string;
        display_name: string | null;
        address: string | null;
        footer_text: string | null;
        default_paper: string | null;
        store_name: string | null;
        currency: string | null;
      }>(
        `SELECT o.name AS org_name, p.display_name, p.address, p.footer_text, p.default_paper,
                (SELECT value FROM public.settings WHERE org_id = o.id AND key = 'storeName') AS store_name,
                (SELECT value FROM public.settings WHERE org_id = o.id AND key = 'currency') AS currency
         FROM public.organizations o
         LEFT JOIN public.org_document_profiles p ON p.org_id = o.id
         WHERE o.id = $1`,
        [orgId],
      );
      const org = orgRows[0];
      if (!org) throw new AppError("not_found", "Organization not found", 404);

      const displayName = text(org.display_name) ?? text(org.store_name) ?? org.org_name;
      const paperDefault: PaperFormat = isPaperFormat(String(org.default_paper))
        ? (org.default_paper as PaperFormat)
        : "a4";
      const currency = (text(org.currency) ?? "PHP").toUpperCase();

      // Lazy profile: the first issued slip seeds a minimal internal profile.
      // Display name and footer remain editable through the profile table later.
      await db.query(
        `INSERT INTO public.org_document_profiles
           (org_id, display_name, address, footer_text, default_paper, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6)
         ON CONFLICT (org_id) DO NOTHING`,
        [orgId, displayName, text(org.address), text(org.footer_text), paperDefault, issuedAt],
      );

      const prefix = DOCUMENT_PREFIX[docType];
      await db.query(
        `INSERT INTO public.document_series
           (id, org_id, doc_type, prefix, pad_width, next_number, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 6, 1, 1, $5, $5)
         ON CONFLICT (org_id, doc_type) DO NOTHING`,
        [randomUUID(), orgId, docType, prefix, issuedAt],
      );
      const seriesRows = await db.query<SeriesRow>(
        `SELECT * FROM public.document_series
         WHERE org_id = $1 AND doc_type = $2
         FOR UPDATE`,
        [orgId, docType],
      );
      const series = seriesRows[0];
      if (!series) throw new AppError("server_error", "Document series was not created", 500);
      if (int(series.is_active) !== 1) {
        throw new AppError("conflict", "This document series is inactive", 409);
      }

      const sequence = int(series.next_number);
      if (sequence < 1) throw new AppError("server_error", "Invalid series counter", 500);
      await db.query(
        `UPDATE public.document_series
         SET next_number = next_number + 1, updated_at = $1
         WHERE id = $2`,
        [issuedAt, series.id],
      );

      const numberText = formatDocumentNumber(
        String(series.prefix),
        issuedAt,
        sequence,
        int(series.pad_width),
      );

      const quantityMilli = int(movement.quantity_milli);
      const unitCostCentavos =
        nullInt(movement.unit_cost_centavos) ??
        nullInt(movement.lot_unit_cost_centavos) ??
        nullInt(movement.product_default_cost_centavos);
      const totalCentavos = lineTotalCentavos(quantityMilli, unitCostCentavos);
      const unit = String(movement.product_unit) as Unit;
      const movementType = movement.type as MovementType;

      const snapshot: DocumentSnapshot = {
        version: 1,
        kind: "internal_operational_document",
        org: {
          id: orgId,
          name: org.org_name,
          displayName,
          address: text(org.address),
        },
        document: {
          type: docType,
          typeLabel: DOCUMENT_TYPE_LABEL[docType],
          number: numberText,
          issuedAt,
          occurredAt: movement.occurred_at,
          status: "issued",
          reason: text(movement.reason),
          note: text(movement.note),
          reference: text(movement.reference),
          createdBy,
          disclaimer: INTERNAL_DOCUMENT_DISCLAIMER,
        },
        movement: {
          id: movement.id,
          type: movementType,
          occurredAt: movement.occurred_at,
          quantityMilli,
          unitCostCentavos,
        },
        supplier:
          text(movement.lot_supplier_id) && text(movement.supplier_name)
            ? {
                id: String(movement.lot_supplier_id),
                name: String(movement.supplier_name),
              }
            : null,
        lines: [
          {
            lineNo: 1,
            movementId: movement.id,
            productId: String(movement.product_id),
            lotId: text(movement.lot_id),
            description: movement.product_name,
            sku: text(movement.product_sku),
            unit,
            quantityMilli,
            unitCostCentavos,
            lineTotalCentavos: totalCentavos,
            lotCode: text(movement.lot_code),
            expiresAt: text(movement.lot_expires_at),
            note: text(movement.note),
          },
        ],
        totals: {
          quantityMilli,
          totalCentavos,
          currency,
        },
        template: {
          paperDefault,
          footerText: text(org.footer_text),
          legend: INTERNAL_DOCUMENT_DISCLAIMER,
        },
      };
      const contentHash = documentContentHash(snapshot);

      const documentId = randomUUID();
      await db.query(
        `INSERT INTO public.documents
           (id, org_id, doc_type, series_id, document_number, number_text, status,
            issued_at, occurred_at, movement_id, supplier_id, currency, total_centavos,
            reason, note, reference, template_version, snapshot_json, content_hash,
            reprint_count, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'issued', $7, $8, $9, $10, $11, $12,
                 $13, $14, $15, 1, $16, $17, 0, $18, $19, $19)`,
        [
          documentId,
          orgId,
          docType,
          series.id,
          sequence,
          numberText,
          issuedAt,
          movement.occurred_at,
          movement.id,
          text(movement.lot_supplier_id),
          currency,
          totalCentavos,
          text(movement.reason),
          text(movement.note),
          text(movement.reference),
          JSON.stringify(snapshot),
          contentHash,
          createdBy,
          issuedAt,
        ],
      );

      await db.query(
        `INSERT INTO public.document_lines
           (id, org_id, document_id, line_no, movement_id, product_id, lot_id,
            description, sku, unit, quantity_milli, unit_cost_centavos, line_total_centavos,
            lot_code, expires_at, note)
         VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          randomUUID(),
          orgId,
          documentId,
          movement.id,
          movement.product_id,
          text(movement.lot_id),
          movement.product_name,
          text(movement.product_sku),
          unit,
          quantityMilli,
          unitCostCentavos,
          totalCentavos,
          text(movement.lot_code),
          text(movement.lot_expires_at),
          text(movement.note),
        ],
      );

      await insertEvent(db, {
        orgId,
        documentId,
        type: "number_allocated",
        actor: createdBy,
        actorId: input.createdById ?? null,
        detail: { seriesId: series.id, docType, sequence, number: numberText },
        at: issuedAt,
      });
      await insertEvent(db, {
        orgId,
        documentId,
        type: "issued",
        actor: createdBy,
        actorId: input.createdById ?? null,
        detail: { movementId: movement.id, totalCentavos, currency },
        at: issuedAt,
      });

      return { id: documentId, duplicate: false };
    });

    return {
      document: await getDocument(orgId, result.id),
      duplicate: result.duplicate,
    };
  } catch (error) {
    if (isUniqueViolation(error, "ux_documents_movement_active")) {
      const existing = (
        await query<{ id: string }>(
          `SELECT id FROM public.documents
           WHERE org_id = $1 AND movement_id = $2 AND status = 'issued'`,
          [orgId, movementId],
        )
      )[0];
      if (existing) {
        return { document: await getDocument(orgId, existing.id), duplicate: true };
      }
    }
    if (isUniqueViolation(error, "ux_documents_series_number")) {
      throw new AppError("conflict", "That document number was already used", 409);
    }
    throw error;
  }
}

export async function voidDocument(
  orgId: string,
  id: string,
  reason: string,
  actor: string,
): Promise<DocumentDetail> {
  const voidReason = trimmed(reason);
  if (!voidReason) throw new AppError("invalid_input", "A void reason is required");
  const actorName = trimmed(actor) || "Admin";

  await withTransaction(async (db) => {
    const current = (
      await db.query<{ id: string; status: string }>(
        `SELECT id, status FROM public.documents WHERE id = $1 AND org_id = $2 FOR UPDATE`,
        [id, orgId],
      )
    )[0];
    if (!current) throw new AppError("not_found", "Document not found", 404);
    if (current.status === "void") {
      throw new AppError("conflict", "This document is already void", 409);
    }
    const at = nowIso();
    await db.query(
      `UPDATE public.documents
       SET status = 'void', voided_at = $1, voided_by = $2, void_reason = $3, updated_at = $1
       WHERE id = $4 AND org_id = $5 AND status = 'issued'`,
      [at, actorName, voidReason, id, orgId],
    );
    await insertEvent(db, {
      orgId,
      documentId: id,
      type: "voided",
      actor: actorName,
      detail: { reason: voidReason },
      at,
    });
  });

  return getDocument(orgId, id);
}

export interface ReprintResult {
  document: DocumentDetail;
  /** The copy number printed on the reprint; the original is copy 0. */
  copyNumber: number;
}

export async function reprintDocument(
  orgId: string,
  id: string,
  actor: string,
): Promise<ReprintResult> {
  const actorName = trimmed(actor) || "Admin";
  const copyNumber = await withTransaction(async (db) => {
    const current = (
      await db.query<{ id: string; reprint_count: unknown }>(
        `SELECT id, reprint_count FROM public.documents
         WHERE id = $1 AND org_id = $2 FOR UPDATE`,
        [id, orgId],
      )
    )[0];
    if (!current) throw new AppError("not_found", "Document not found", 404);
    const next = int(current.reprint_count) + 1;
    const at = nowIso();
    await db.query(
      `UPDATE public.documents SET reprint_count = $1, updated_at = $2
       WHERE id = $3 AND org_id = $4`,
      [next, at, id, orgId],
    );
    await insertEvent(db, {
      orgId,
      documentId: id,
      type: "reprinted",
      actor: actorName,
      detail: { copyNumber: next },
      at,
    });
    return next;
  });

  return { document: await getDocument(orgId, id), copyNumber };
}

export async function recordDocumentPrinted(
  orgId: string,
  id: string,
  actor: string,
  format: PaperFormat,
): Promise<void> {
  const actorName = trimmed(actor) || "Admin";
  const exists = (
    await query<{ id: string }>("SELECT id FROM public.documents WHERE id = $1 AND org_id = $2", [
      id,
      orgId,
    ])
  )[0];
  if (!exists) throw new AppError("not_found", "Document not found", 404);
  const at = nowIso();
  await withTransaction(async (db) => {
    await insertEvent(db, {
      orgId,
      documentId: id,
      type: "printed",
      actor: actorName,
      detail: { format },
      at,
    });
  });
}
