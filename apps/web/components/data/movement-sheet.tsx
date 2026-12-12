"use client";

import { Button, cn, Input, Label, Select } from "@vis/ui";
import { CircleAlert, CircleCheck, CloudOff, Scale, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { ApiError, availableFromDetails, describeError } from "@/lib/client/api";
import { expiryLabel, formatQty, parseDecimalToMilli, unitLabel } from "@/lib/client/format";
import type { Lot, MovementInput, Product } from "@/lib/client/types";
import { useSync } from "@/lib/offline/sync";

export type MovementMode = "issue" | "waste" | "adjust";

const MODE_LABEL: Record<MovementMode, string> = {
  issue: "Issue",
  waste: "Waste",
  adjust: "Adjust",
};

const DONE_LABEL: Record<MovementMode, string> = {
  issue: "issued",
  waste: "recorded as waste",
  adjust: "adjusted",
};

const REASONS: Record<MovementMode, string[]> = {
  issue: ["Sold", "Wholesale", "Staff use"],
  waste: ["Spoiled", "Trimmed", "Damaged", "Expired"],
  adjust: ["Count correction", "Input error", "Theft"],
};

function fiefoLots(lots: Lot[]): Lot[] {
  return [...lots]
    .filter((lot) => lot.stockMilli > 0)
    .sort((a, b) => {
      const aTime = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.POSITIVE_INFINITY;
      const bTime = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.POSITIVE_INFINITY;
      return aTime - bTime;
    });
}

export function MovementSheet({
  open,
  onClose,
  product,
  lots,
  defaultMode = "issue",
  onRecorded,
}: {
  open: boolean;
  onClose: () => void;
  product: Product;
  lots: Lot[];
  defaultMode?: MovementMode;
  onRecorded?: () => void;
}) {
  const { submitMovement } = useSync();
  const [mode, setMode] = useState<MovementMode>(defaultMode);
  const [direction, setDirection] = useState<"in" | "out">("out");
  const [quantity, setQuantity] = useState("");
  const [lotId, setLotId] = useState("auto");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<{
    status: "synced" | "duplicate" | "queued";
    quantityLabel: string;
    mode: MovementMode;
  } | null>(null);

  const availableLots = useMemo(() => fiefoLots(lots), [lots]);

  useEffect(() => {
    if (!open) return;
    setMode(defaultMode);
    setDirection("out");
    setQuantity("");
    setLotId("auto");
    setReason("");
    setNote("");
    setBusy(false);
    setError("");
    setOutcome(null);
  }, [open, defaultMode]);

  const outward = mode !== "adjust" || direction === "out";

  const availableMilli = useMemo(() => {
    if (mode === "adjust") return product.stockMilli;
    if (lotId !== "auto") {
      return lots.find((lot) => lot.id === lotId)?.stockMilli ?? 0;
    }
    return product.stockMilli;
  }, [mode, lotId, lots, product.stockMilli]);

  function switchMode(next: MovementMode) {
    setMode(next);
    setReason("");
    setError("");
    setLotId("auto");
    if (next !== "adjust") setDirection("out");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const quantityMilli = parseDecimalToMilli(quantity);
    if (quantityMilli === null || quantityMilli <= 0) {
      setError("Enter a quantity above zero.");
      return;
    }
    if (outward && quantityMilli > availableMilli) {
      setError(
        `Only ${formatQty(availableMilli, product.unit)} is on record (last synced). Reduce the quantity.`,
      );
      return;
    }
    if (mode === "waste" && !reason.trim()) {
      setError("Add a reason so the loss is traceable.");
      return;
    }
    if (mode === "adjust" && !reason.trim()) {
      setError("Add a reason for the adjustment.");
      return;
    }

    const payload: MovementInput = {
      type: mode,
      productId: product.id,
      quantityMilli,
      idempotencyKey: "",
      ...(mode === "adjust" ? { direction } : {}),
      ...(mode !== "adjust" && lotId !== "auto" ? { lotId } : {}),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };

    setBusy(true);
    try {
      const result = await submitMovement(payload, product.name);
      setOutcome({
        status: result.status,
        quantityLabel: formatQty(quantityMilli, product.unit),
        mode,
      });
      onRecorded?.();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "insufficient_stock") {
        const available = availableFromDetails(caught.details);
        setError(
          available !== null
            ? `The server only has ${formatQty(available, product.unit)} left. Reduce the quantity.`
            : caught.message,
        );
      } else if (caught instanceof ApiError && caught.isUnauthorized) {
        setError("Your session expired. Log in again, then retry.");
      } else {
        setError(describeError(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  const submitLabel =
    mode === "issue"
      ? "Record issue"
      : mode === "waste"
        ? "Record waste"
        : direction === "in"
          ? "Add stock"
          : "Remove stock";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={outcome ? "Movement saved" : `${MODE_LABEL[mode]} stock`}
      description={
        outcome
          ? product.name
          : `${product.name} · ${formatQty(product.stockMilli, product.unit)} on record`
      }
      footer={
        outcome ? (
          <Button className="w-full" onClick={onClose}>
            Done
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="movement-form" className="flex-[1.4]" disabled={busy}>
              {busy ? "Recording…" : submitLabel}
            </Button>
          </div>
        )
      }
    >
      {outcome ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 border border-line bg-paper px-4 py-4">
            {outcome.status === "queued" ? (
              <CloudOff size={19} className="mt-0.5 shrink-0 text-carrot" strokeWidth={1.8} />
            ) : (
              <CircleCheck size={19} className="mt-0.5 shrink-0 text-leaf" strokeWidth={1.8} />
            )}
            <div>
              <h3 className="font-display text-lg leading-tight">
                {outcome.status === "queued" ? "Saved for sync" : "Recorded"}
              </h3>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">
                {outcome.status === "queued"
                  ? `${outcome.quantityLabel} for ${product.name} is queued on this device. It syncs when the connection returns.`
                  : `${outcome.quantityLabel} for ${product.name} was ${DONE_LABEL[outcome.mode]}.`}
              </p>
              {outcome.status === "duplicate" ? (
                <p className="mt-1 text-[14px] text-ink-soft">
                  This movement already existed, so no duplicate was created.
                </p>
              ) : null}
            </div>
          </div>
          {outcome.status === "queued" ? (
            <p className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.12em] text-ink-soft">
              <TriangleAlert size={12} className="text-carrot" />
              Visible in Movements as queued
            </p>
          ) : null}
        </div>
      ) : (
        <form id="movement-form" onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-3 gap-1 rounded border border-line bg-paper p-1">
            {(["issue", "waste", "adjust"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => switchMode(value)}
                aria-pressed={mode === value}
                className={cn(
                  "h-8 rounded-sm text-[14.5px] font-semibold transition-colors",
                  mode === value ? "bg-leaf text-paper" : "text-ink-soft hover:bg-raised",
                )}
              >
                {MODE_LABEL[value]}
              </button>
            ))}
          </div>

          {mode === "adjust" ? (
            <div className="grid grid-cols-2 gap-1 rounded border border-line bg-paper p-1">
              <button
                type="button"
                onClick={() => setDirection("in")}
                aria-pressed={direction === "in"}
                className={cn(
                  "h-8 rounded-sm text-[14.5px] font-semibold transition-colors",
                  direction === "in" ? "bg-leaf text-paper" : "text-ink-soft hover:bg-raised",
                )}
              >
                Add stock
              </button>
              <button
                type="button"
                onClick={() => setDirection("out")}
                aria-pressed={direction === "out"}
                className={cn(
                  "h-8 rounded-sm text-[14.5px] font-semibold transition-colors",
                  direction === "out" ? "bg-beet text-paper" : "text-ink-soft hover:bg-raised",
                )}
              >
                Remove stock
              </button>
            </div>
          ) : null}

          <div>
            <Label
              htmlFor="movement-quantity"
              hint={`On record: ${formatQty(availableMilli, product.unit)}`}
            >
              Quantity ({unitLabel(product.unit)})
            </Label>
            <Input
              id="movement-quantity"
              data-autofocus
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="num text-base"
            />
          </div>

          {mode !== "adjust" && availableLots.length > 0 ? (
            <div>
              <Label htmlFor="movement-lot" hint="FEFO default">
                Lot
              </Label>
              <Select
                id="movement-lot"
                value={lotId}
                onChange={(event) => setLotId(event.target.value)}
              >
                <option value="auto">Oldest expiry first (FEFO)</option>
                {availableLots.map((lot) => (
                  <option key={lot.id} value={lot.id}>
                    {lot.lotCode} · {expiryLabel(lot.expiresAt)} ·{" "}
                    {formatQty(lot.stockMilli, product.unit)}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div>
            <Label htmlFor="movement-reason" hint={mode === "issue" ? "Optional" : "Required"}>
              Reason
            </Label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {REASONS[mode].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  aria-pressed={reason === preset}
                  className={cn(
                    "rounded-sm border px-2 py-1 text-[13.5px] transition-colors",
                    reason === preset
                      ? "border-leaf bg-leaf/10 font-medium text-leaf"
                      : "border-line bg-raised text-ink-soft hover:border-ink/25",
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>
            <Input
              id="movement-reason"
              placeholder={mode === "waste" ? "e.g. Spoiled — trim" : "e.g. Sold"}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="movement-note" hint="Optional">
              Note
            </Label>
            <textarea
              id="movement-note"
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Anything the next person should know"
              className="w-full rounded border border-line-strong bg-raised px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-leaf focus:outline-none focus:ring-1 focus:ring-leaf/20"
            />
          </div>

          {outward ? (
            <p className="flex items-center gap-2 text-[13.5px] text-ink-soft">
              <Scale size={13} className="shrink-0" />
              Guarded against the last synced stock. The server checks again on sync.
            </p>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 border border-beet/30 bg-beet/5 px-3 py-2.5 text-[14.5px] text-beet"
            >
              <CircleAlert size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}
        </form>
      )}
    </Sheet>
  );
}
