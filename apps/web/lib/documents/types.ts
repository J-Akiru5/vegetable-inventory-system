import type { Pagination, Unit } from "@/lib/client/types";

/**
 * Client-safe document payload types.
 *
 * These mirror the JSON returned by `/api/documents`. They intentionally live
 * outside `@vis/db` so a client component never pulls the Postgres repository
 * (or `node:crypto`) into the browser bundle.
 */

export type DocumentType = "grn" | "issue" | "waste" | "adjust" | "return";
export type DocumentStatus = "issued" | "void";
export type PaperFormat = "a4" | "80mm";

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
    type: "receive" | "issue" | "waste" | "adjust" | "return";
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

export type DocumentEventType = "issued" | "printed" | "reprinted" | "voided" | "number_allocated";

export interface DocumentEvent {
  id: string;
  type: DocumentEventType;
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

export interface DocumentsListResponse {
  documents: DocumentSummary[];
  pagination: Pagination;
}

export interface DocumentResponse {
  document: DocumentDetail;
}

export interface IssueDocumentResponse {
  document: DocumentDetail;
  duplicate?: boolean;
}

export interface ReprintResponse {
  document: DocumentDetail;
  copyNumber: number;
}
