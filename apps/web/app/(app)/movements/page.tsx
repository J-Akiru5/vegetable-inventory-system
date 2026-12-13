"use client";

import { Button, cn, EmptyState, Select } from "@vis/ui";
import { ChevronDown, CloudOff, Download, ScrollText, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { MovementFlowChart } from "@/components/data/movement-flow-chart";
import { MovementRow } from "@/components/data/movement-row";
import { PrintSlipAction } from "@/components/documents/print-slip-action";
import { useI18n } from "@/components/providers/language-provider";
import { MovementBadge } from "@/components/ui/badges";
import { EmptyPanel, ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/page-header";
import { PaginationControl } from "@/components/ui/pagination";
import { api, describeError } from "@/lib/client/api";
import { downloadCsv } from "@/lib/client/csv";
import { formatDateTime, formatQty } from "@/lib/client/format";
import type { MovementsResponse, MovementType, Unit } from "@/lib/client/types";
import { usePaginationParams, useUrlParam } from "@/lib/client/use-pagination";
import { useResource } from "@/lib/client/use-resource";
import type { OutboxRow } from "@/lib/offline/db";
import { useSync } from "@/lib/offline/sync";

type TypeFilter = "all" | MovementType;
type Period = 7 | 30 | 90 | 0;

const TYPE_KEYS: Record<
  TypeFilter,
  | "common.all"
  | "movements.receive"
  | "movements.issue"
  | "movements.waste"
  | "movements.adjust"
  | "movements.return"
> = {
  all: "common.all",
  receive: "movements.receive",
  issue: "movements.issue",
  waste: "movements.waste",
  adjust: "movements.adjust",
  return: "movements.return",
};

const PERIODS: Period[] = [7, 30, 90, 0];
const TYPE_FILTERS = Object.keys(TYPE_KEYS) as TypeFilter[];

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
              "rounded-sm border px-1.5 py-0.5 font-mono text-[12px] uppercase tracking-[0.08em]",
              row.status === "conflict"
                ? "border-beet/30 bg-beet/10 text-beet"
                : "border-sky/60 bg-sky/30 text-ink-soft",
            )}
          >
            {row.status === "conflict" ? "Conflict" : "Queued"}
          </span>
          <span className="truncate text-[15.5px] font-semibold">
            {row.productName ?? "Unknown product"}
          </span>
        </div>
        <div className="mt-1 text-[13.5px] text-ink-soft">
          <span className="num">{formatDateTime(new Date(row.createdAt).toISOString())}</span>
          {payload.reason ? <span> · {payload.reason}</span> : null}
          {row.message ? <span> · {row.message}</span> : null}
        </div>
      </div>
      <div
        className={cn(
          "num shrink-0 text-[15.5px] font-medium",
          row.status === "conflict" ? "text-beet" : "text-ink-soft",
        )}
      >
        {queuedQuantity(row, unit)}
      </div>
    </div>
  );
}

export default function MovementsPage() {
  const { t } = useI18n();
  const sync = useSync();
  const [rawType, setRawType] = useUrlParam("type", "all");
  const [rawPeriod, setRawPeriod] = useUrlParam("period", "30");
  const { page, pageSize, setPage, setPageSize } = usePaginationParams();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const type: TypeFilter = TYPE_FILTERS.includes(rawType as TypeFilter)
    ? (rawType as TypeFilter)
    : "all";
  const parsedPeriod = Number(rawPeriod);
  const period: Period = PERIODS.includes(parsedPeriod as Period) ? (parsedPeriod as Period) : 30;

  const from = useMemo(() => {
    if (period === 0) return "";
    return new Date(Date.now() - period * 24 * 60 * 60 * 1000).toISOString();
  }, [period]);

  const key = `/api/movements?page=${page}&pageSize=${pageSize}&type=${type}&from=${from}`;
  const resource = useResource<MovementsResponse>(key, () =>
    api.movements({
      page,
      pageSize,
      type: type === "all" ? undefined : type,
      from: from || undefined,
    }),
  );

  const currency = sync.catalog?.settings.currency ?? "PHP";
  const unitById = new Map(
    (sync.catalog?.products ?? []).map((product) => [product.id, product.unit]),
  );

  const queued = sync.outbox
    .filter((row) => row.status === "queued" || row.status === "error" || row.status === "conflict")
    .slice(0, 10);

  const movements = resource.data?.movements ?? [];
  const pagination = resource.data?.pagination ?? null;
  const total = pagination?.total ?? movements.length;

  function changeType(next: TypeFilter) {
    setRawType(next);
    setPage(1);
  }

  function changePeriod(next: Period) {
    setRawPeriod(String(next));
    setPage(1);
  }

  function resetFilters() {
    setRawType("all");
    setRawPeriod("30");
    setPage(1);
  }

  async function exportCsv() {
    setExporting(true);
    setExportError("");
    try {
      const rows: MovementsResponse["movements"] = [];
      let nextPage = 1;
      let totalPages = 1;
      do {
        const data = await api.movements({
          page: nextPage,
          pageSize: 100,
          type: type === "all" ? undefined : type,
          from: from || undefined,
        });
        rows.push(...data.movements);
        totalPages = data.pagination.totalPages;
        nextPage += 1;
      } while (nextPage <= totalPages);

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
        rows.map((movement) => [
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
    } catch (caught) {
      setExportError(describeError(caught));
    } finally {
      setExporting(false);
    }
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("movements.eyebrow")}
        title={t("movements.eyebrow")}
        description={t("movements.description")}
      />

      {queued.length > 0 ? (
        <div className="mt-5 border border-sky/60 bg-sky/20">
          <div className="flex items-center justify-between gap-3 border-b border-sky/60 px-3 py-2">
            <p className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.14em] text-ink-soft">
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
              {t("common.syncNow")}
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
            onChange={(event) => changeType(event.target.value as TypeFilter)}
            aria-label="Filter movements by type"
            className="h-10 w-40 pr-8"
          >
            {TYPE_FILTERS.map((value) => (
              <option key={value} value={value}>
                {t(TYPE_KEYS[value])}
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
          {PERIODS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={period === value}
              onClick={() => changePeriod(value)}
              className={cn(
                "h-8 rounded-sm px-2.5 text-[14px] font-semibold transition-colors",
                period === value ? "bg-leaf text-paper" : "text-ink-soft hover:bg-paper",
              )}
            >
              {value === 0 ? t("common.all") : `${value}d`}
            </button>
          ))}
        </fieldset>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void exportCsv()}
          disabled={exporting}
          className="ml-auto"
        >
          <Download size={14} strokeWidth={1.8} />
          {exporting ? t("common.loading") : t("common.exportCsv")}
        </Button>
        {resource.data ? (
          <span className="font-mono text-[12px] uppercase tracking-[0.12em] text-ink-soft">
            {t("movements.shown", { count: total })}
          </span>
        ) : null}
      </div>

      {exportError ? (
        <p
          role="alert"
          className="mt-3 border border-beet/25 bg-beet/5 px-3 py-2 text-[12px] text-beet"
        >
          {exportError}
        </p>
      ) : null}

      {movements.length > 0 ? (
        <MovementFlowChart movements={movements} period={period} scopeLabel="Current page" />
      ) : null}

      {resource.error && movements.length === 0 ? (
        <div className="mt-5">
          <ErrorPanel
            title={t("movements.didNotLoad")}
            message={resource.error}
            onRetry={resource.refresh}
          />
        </div>
      ) : null}

      {resource.loading && movements.length === 0 ? (
        <RowsSkeleton rows={7} className="mt-5" />
      ) : null}

      {!resource.loading && !resource.error && total === 0 ? (
        type === "all" && period === 30 ? (
          <div className="mt-5">
            <EmptyState
              icon={ScrollText}
              title={t("movements.empty")}
              description={t("movements.emptyBody")}
            />
          </div>
        ) : (
          <div className="mt-5">
            <EmptyPanel
              icon={ScrollText}
              title={t("movements.empty")}
              description={t("movements.emptyBody")}
              action={
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  {t("inventory.clear")}
                </Button>
              }
            />
          </div>
        )
      ) : null}

      {movements.length > 0 || (pagination?.total ?? 0) > 0 ? (
        <div className="mt-5">
          {movements.length > 0 ? (
            <StaggerList key={`${type}-${period}-${page}-${movements.length}`}>
              {movements.map((movement) => (
                <MovementRow
                  key={movement.id}
                  movement={movement}
                  unit={unitById.get(movement.productId)}
                  currency={currency}
                  action={<PrintSlipAction movementId={movement.id} />}
                />
              ))}
            </StaggerList>
          ) : null}
          {pagination ? (
            <PaginationControl
              pagination={pagination}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              disabled={resource.loading}
            />
          ) : null}
          {movements.length > 0 ? (
            <p className="mt-3 text-[13px] text-ink-soft">
              Newest first. Product names resolve from the cached catalog.
            </p>
          ) : null}
        </div>
      ) : null}
    </PageEnter>
  );
}
