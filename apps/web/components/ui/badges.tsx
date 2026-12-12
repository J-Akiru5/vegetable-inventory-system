import { Badge } from "@vis/ui";
import type { MovementType, StockStatus } from "@/lib/client/types";

const STATUS_LABEL: Record<StockStatus, string> = {
  ok: "In stock",
  low: "Low",
  out: "Out",
};

const STATUS_TONE: Record<StockStatus, "good" | "warn" | "bad"> = {
  ok: "good",
  low: "warn",
  out: "bad",
};

export function StatusBadge({ status }: { status: StockStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

const MOVEMENT_LABEL: Record<MovementType, string> = {
  receive: "Received",
  issue: "Issued",
  waste: "Waste",
  adjust: "Adjusted",
  return: "Returned",
};

const MOVEMENT_TONE: Record<MovementType, "good" | "neutral" | "warn" | "bad" | "info"> = {
  receive: "good",
  issue: "neutral",
  waste: "bad",
  adjust: "warn",
  return: "info",
};

export function MovementBadge({ type }: { type: MovementType }) {
  return <Badge tone={MOVEMENT_TONE[type]}>{MOVEMENT_LABEL[type]}</Badge>;
}
