"use client";

import { Button, cn, EmptyState, Select } from "@vis/ui";
import { ChevronDown, CloudOff, Download, ScrollText, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { MovementFlowChart } from "@/components/data/movement-flow-chart";
import { MovementRow } from "@/components/data/movement-row";
import { MovementBadge } from "@/components/ui/badges";
import { EmptyPanel, ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/page-header";
import { api } from "@/lib/client/api";
import { downloadCsv } from "@/lib/client/csv";
import { formatDateTime, formatQty } from "@/lib/client/format";
import type { MovementsResponse, MovementType, Unit } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import type { OutboxRow } from "@/lib/offline/db";
import { useSync } from "@/lib/offline/sync";

type TypeFilter = "all" | MovementType;
type Period = 7 | 30 | 90 | 0;

const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All types" },
  { value: "receive", label: "Received" },
  { value: "issue", label: "Issued" },
  { value: "waste", label: "Waste" },
  { value: "adjust", label: "Adjusted" },
  { value: "return", label: "Returned" },
];

const PERIODS: { value: Period; label: string }[] = [
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
  { value: 0, label: "All" },
];

function queuedQuantity(row: OutboxRow, unit?: Unit): string {
  const payload = row.payload;
  const quantity = unit
    ? formatQty(payload.quantityMilli, unit)
    : `${formatQty(payload.quantityMilli, "piece", { withUnit: false })} u`;
  const incoming =
    payload.type === "receive" ||
    payload.type === "return" ||
    (payload.type === "adjust" && payload.direction !== "out");
  return `${incoming ? "+" : "\u2212"}${quantity}`;
}

function QueuedRow({ row, unit }: { row: OutboxRow; unit?: Unit }) {
  const payload = row.payload;
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/70 py-2.5 last:border-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <MovementBadge type={payload.type} />
          <span
            className={cn(
              "rounded-sm border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em]",
              row.status === "conflict"
                ? "border-beet/30 bg-beet/10 text-beet"
                : "border-sky/60 bg-sky/30 text-ink-soft",
            )}
          >
            {row.status === "conflict" ? "Conflict" : "Queued"}
          </span>
          <span className="truncate text-[13.5px] font-semibold">
            {row.productName ?? "Unknown product"}
          </span>
        </div>
        <div className="mt-1 text-[11.5px] text-ink-soft">
          <span className="num">{formatDateTime(new Date(row.createdAt).toISOString())}</span>
          {payload.reason ? <span> · {payload.reason}</span> : null}
          {row.message ? <span> · {row.message}</span> : null}
        </div>
      </div>
      <div
        className={cn(
          "num shrink-0 text-[13.5px] font-medium",
          row.status === "conflict" ? "text-beet" : "text-ink-soft",
        )}
      >
        {queuedQuantity(row, unit)}
      </div>
    </div>
  );
}

export default function MovementsPage() {
  const sync = useSync();
  const [type, setType] = useState<TypeFilter>("all");
  const [period, setPeriod] = useState<Period>(30);

  const from = useMemo(() => {
    if (period === 0) return "";
    return new Date(Date.now() - period * 24 * 60 * 60 * 1000).toISOString();
  }, [period]);

  const key = `/api/movements?limit=200&type=${type}&from=${from}`;
  const resource = useResource<MovementsResponse>(key, () =>
    api.movements({ limit: 200, type: type === "all" ? undefined : type, from: from || undefined }),
  );

  const currency = sync.catalog?.settings.currency ?? "PHP";
  const unitById = new Map(
    (sync.catalog?.products ?? []).map((product) => [product.id, product.unit]),
  );

  const queued = sync.outbox
    .filter((row) => row.status === "queued" || row.status === "error" || row.status === "conflict")
    .slice(0, 10);

  const movements = resource.data?.movements ?? [];

  function resetFilters() {
    setType("all");
    setPeriod(30);
  }

  function exportCsv() {
    downloadCsv(
      `movements-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Occurred at",
        "Type",
        "Product",
        "Quantity",
        "Unit",
        "Reason",
        "Note",
        "Reference",
        "User",
        "Idempotency key",
      ],
      movements.map((movement) => [
        movement.occurredAt,
        movement.type,
        movement.productName,
        formatQty(movement.quantityMilli, unitById.get(movement.productId) ?? "piece", {
          withUnit: false,
        }),
        unitById.get(movement.productId) ?? "piece",
        movement.reason,
        movement.note,
        movement.reference,
        movement.createdBy,
        movement.idempotencyKey,
      ]),
    );
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow="Ledger"
        title="Movements"
        description="Every stock change, newest first. Stock is the sum of these rows — nothing edits it directly."
      />

      {queued.length > 0 ? (
        <div className="mt-5 border border-sky/60 bg-sky/20">
          <div className="flex items-center justify-between gap-3 border-b border-sky/60 px-3 py-2">
            <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
              {queued.some((row) => row.status === "conflict") ? (
                <TriangleAlert size={13} className="text-beet" />
              ) : (
                <CloudOff size={13} className="text-carrot" />
              )}
              Waiting to sync · {queued.length}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void sync.flush()}
              disabled={!sync.online || sync.syncing}
            >
              Sync now
            </Button>
          </div>
          <div className="px-3">
            <StaggerList key={`outbox-${queued.length}`}>
              {queued.map((row) => (
                <QueuedRow
                  key={row.id ?? row.idempotencyKey}
                  row={row}
                  unit={unitById.get(row.payload.productId)}
                />
              ))}
            </StaggerList>
          </div>
        </div>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Select
            value={type}
            onChange={(event) => setType(event.target.value as TypeFilter)}
            aria-label="Filter movements by type"
            className="h-10 w-40 pr-8"
          >
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft"
            aria-hidden="true"
          />
        </div>
        <fieldset className="flex rounded border border-line bg-raised p-0.5">
          <legend className="sr-only">Filter movements by period</legend>
          {PERIODS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={period === option.value}
              onClick={() => setPeriod(option.value)}
              className={cn(
                "h-8 rounded-sm px-2.5 text-[12px] font-semibold transition-colors",
                period === option.value ? "bg-leaf text-paper" : "text-ink-soft hover:bg-paper",
              )}
            >
              {option.label}
            </button>
          ))}
        </fieldset>
        <Button variant="ghost" size="sm" onClick={exportCsv} className="ml-auto">
          <Download size={14} strokeWidth={1.8} />
          Export CSV
        </Button>
        {resource.data ? (
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft">
            {movements.length} shown
          </span>
        ) : null}
      </div>

      {movements.length > 0 ? <MovementFlowChart movements={movements} period={period} /> : null}

      {resource.error && movements.length === 0 ? (
        <div className="mt-5">
          <ErrorPanel
            title="Movements did not load"
            message={resource.error}
            onRetry={resource.refresh}
          />
        </div>
      ) : null}

      {resource.loading && movements.length === 0 ? (
        <RowsSkeleton rows={7} className="mt-5" />
      ) : null}

      {!resource.loading && !resource.error && movements.length === 0 ? (
        type === "all" && period === 30 ? (
          <div className="mt-5">
            <EmptyState
              icon={ScrollText}
              title="No movements yet"
              description="The ledger starts with the first receive. Every issue, waste and adjustment lands here too."
            />
          </div>
        ) : (
          <div className="mt-5">
            <EmptyPanel
              icon={ScrollText}
              title="Nothing in this window"
              description="No movements match this type and period. Widen the period or clear the filter."
              action={
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  Clear filters
                </Button>
              }
            />
          </div>
        )
      ) : null}

      {movements.length > 0 ? (
        <div className="mt-5">
          <StaggerList key={`${type}-${period}-${movements.length}`}>
            {movements.map((movement) => (
              <MovementRow
                key={movement.id}
                movement={movement}
                unit={unitById.get(movement.productId)}
                currency={currency}
              />
            ))}
          </StaggerList>
          <p className="mt-3 text-[11px] text-ink-soft">
            Showing the latest {movements.length} movements
            {period > 0 ? ` from the last ${period} days` : ""}. Product names resolve from the
            cached catalog.
          </p>
        </div>
      ) : null}
    </PageEnter>
  );
}
