import { Badge } from "@vis/ui";
import { DOCUMENT_TYPE_SHORT } from "@/lib/documents/format";
import type { DocumentStatus, DocumentType } from "@/lib/documents/types";

const TYPE_TONE: Record<DocumentType, "good" | "neutral" | "warn" | "bad" | "info"> = {
  grn: "good",
  issue: "neutral",
  waste: "bad",
  adjust: "warn",
  return: "info",
};

export function DocumentTypeBadge({ type }: { type: DocumentType }) {
  return <Badge tone={TYPE_TONE[type]}>{DOCUMENT_TYPE_SHORT[type]}</Badge>;
}

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  return <Badge tone={status === "void" ? "bad" : "good"}>{status}</Badge>;
}
