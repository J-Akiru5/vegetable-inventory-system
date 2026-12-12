import { Badge } from "@vis/ui";
import { useI18n } from "@/components/providers/language-provider";
import type { MovementType, StockStatus } from "@/lib/client/types";
import type { MessageKey } from "@/lib/i18n";

const STATUS_KEY: Record<StockStatus, MessageKey> = {
  ok: "status.ok",
  low: "status.low",
  out: "status.out",
};

const STATUS_TONE: Record<StockStatus, "good" | "warn" | "bad"> = {
  ok: "good",
  low: "warn",
  out: "bad",
};

export function StatusBadge({ status }: { status: StockStatus }) {
  const { t } = useI18n();
  return <Badge tone={STATUS_TONE[status]}>{t(STATUS_KEY[status])}</Badge>;
}

const MOVEMENT_KEY: Record<MovementType, MessageKey> = {
  receive: "movements.receive",
  issue: "movements.issue",
  waste: "movements.waste",
  adjust: "movements.adjust",
  return: "movements.return",
};

const MOVEMENT_TONE: Record<MovementType, "good" | "neutral" | "warn" | "bad" | "info"> = {
  receive: "good",
  issue: "neutral",
  waste: "bad",
  adjust: "warn",
  return: "info",
};

export function MovementBadge({ type }: { type: MovementType }) {
  const { t } = useI18n();
  return <Badge tone={MOVEMENT_TONE[type]}>{t(MOVEMENT_KEY[type])}</Badge>;
}
