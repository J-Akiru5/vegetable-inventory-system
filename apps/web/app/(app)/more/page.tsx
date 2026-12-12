"use client";

import { Badge, Button } from "@vis/ui";
import {
  ChartColumn,
  ChevronRight,
  CloudOff,
  RefreshCw,
  ScrollText,
  Settings,
  ShoppingBasket,
  Smartphone,
  Truck,
  Wifi,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { MovementBadge } from "@/components/ui/badges";
import { EmptyPanel } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { formatDateTime, formatQty, relativeTime } from "@/lib/client/format";
import type { Unit } from "@/lib/client/types";
import { useSync } from "@/lib/offline/sync";

const LINKS = [
  {
    href: "/reorder",
    label: "Reorder",
    description: "Suggested purchase list for low stock",
    icon: ShoppingBasket,
  },
  {
    href: "/suppliers",
    label: "Suppliers",
    description: "Farms and market stalls behind the lots",
    icon: Truck,
  },
  {
    href: "/reports",
    label: "Reports",
    description: "Waste by reason, value by category, trends",
    icon: ChartColumn,
  },
  {
    href: "/movements",
    label: "Movements",
    description: "The full ledger, newest first",
    icon: ScrollText,
  },
  {
    href: "/settings",
    label: "Settings",
    description: "Store name, currency, expiry rules, export",
    icon: Settings,
  },
];

export default function MorePage() {
  const sync = useSync();
  const unitById = new Map<string, Unit>(
    (sync.catalog?.products ?? []).map((product) => [product.id, product.unit]),
  );
  const conflicts = sync.outbox.filter((row) => row.status === "conflict");
  const queued = sync.outbox.filter((row) => row.status === "queued" || row.status === "error");

  return (
    <PageEnter>
      <PageHeader
        eyebrow="More"
        title="Everything else"
        description="Sync, suppliers, reports and the stall's rules."
      />

      <div className="mt-6 grid gap-9 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-9">
          <Section eyebrow="Connection" title="Sync">
            <div className="border border-line bg-raised px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {sync.online ? (
                    <Wifi size={16} className="text-leaf" />
                  ) : (
                    <WifiOff size={16} className="text-carrot" />
                  )}
                  <span className="text-[13.5px] font-semibold">
                    {sync.online ? "Online" : "Offline"}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-soft">
                    {sync.syncing ? "syncing now" : "local-first"}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void sync.flush()}
                  disabled={!sync.online || sync.syncing || sync.pending === 0}
                >
                  <RefreshCw size={13} className={sync.syncing ? "animate-spin" : ""} />
                  Sync now
                </Button>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-3 text-[12px]">
                <div>
                  <dt className="text-ink-soft">Waiting to sync</dt>
                  <dd className="num mt-0.5 text-[15px] font-medium">{sync.pending}</dd>
                </div>
                <div>
                  <dt className="text-ink-soft">Conflicts</dt>
                  <dd className="num mt-0.5 text-[15px] font-medium">{sync.conflicts}</dd>
                </div>
                <div>
                  <dt className="text-ink-soft">Last movement sync</dt>
                  <dd className="mt-0.5">{relativeTime(sync.lastSyncedAt)}</dd>
                </div>
                <div>
                  <dt className="text-ink-soft">Catalog snapshot</dt>
                  <dd className="mt-0.5">{relativeTime(sync.lastCatalogSync)}</dd>
                </div>
              </dl>
            </div>

            <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-ink-soft">
              <CloudOff size={14} className="mt-0.5 shrink-0" />
              New movements are saved on this device first. The outbox syncs when the connection
              returns, on app start, and every 30 seconds while this app is open.
            </p>
          </Section>

          <Section eyebrow="Needs a decision" title="Conflicts">
            {conflicts.length === 0 ? (
              <EmptyPanel
                title="No conflicts"
                description="Every queued movement has been accepted by the server, or is still waiting cleanly."
              />
            ) : (
              <div className="space-y-2">
                {conflicts.map((row) => (
                  <div
                    key={row.id ?? row.idempotencyKey}
                    className="border border-beet/30 bg-beet/5 px-3 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <MovementBadge type={row.payload.type} />
                      <Badge tone="bad">Conflict</Badge>
                      <span className="text-[13px] font-semibold">
                        {row.productName ?? "Unknown product"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-ink-soft">
                      {row.message ?? "The server rejected this movement."}
                    </p>
                    <p className="num mt-1 text-[11px] text-ink-soft">
                      {formatQty(
                        row.payload.quantityMilli,
                        unitById.get(row.payload.productId) ?? "piece",
                      )}{" "}
                      · queued {formatDateTime(new Date(row.createdAt).toISOString())}
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => row.id !== undefined && void sync.retryConflict(row.id)}
                        disabled={!sync.online}
                      >
                        Retry
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => row.id !== undefined && void sync.dismissConflict(row.id)}
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {queued.length > 0 ? (
            <Section eyebrow="Waiting" title="Queued movements">
              <div className="border-t border-line">
                {queued.map((row) => (
                  <div
                    key={row.id ?? row.idempotencyKey}
                    className="flex items-center justify-between gap-3 border-b border-line/70 py-2.5 last:border-0"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <MovementBadge type={row.payload.type} />
                        <span className="truncate text-[13px] font-semibold">
                          {row.productName ?? "Unknown product"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-ink-soft">
                        {formatDateTime(new Date(row.createdAt).toISOString())}
                        {row.message ? ` · ${row.message}` : ""}
                      </p>
                    </div>
                    <span className="num shrink-0 text-[12.5px] text-ink-soft">
                      {formatQty(
                        row.payload.quantityMilli,
                        unitById.get(row.payload.productId) ?? "piece",
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </Section>
          ) : null}
        </div>

        <div className="space-y-9">
          <Section eyebrow="Shortcuts" title="Go to">
            <div className="border-t border-line">
              {LINKS.map((entry) => {
                const Icon = entry.icon;
                return (
                  <Link
                    key={entry.href}
                    href={entry.href}
                    className="flex items-center gap-3 border-b border-line/70 py-3 transition-colors last:border-0 hover:bg-raised/70"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-leaf/10 text-leaf">
                      <Icon size={16} strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold">{entry.label}</span>
                      <span className="block truncate text-[11.5px] text-ink-soft">
                        {entry.description}
                      </span>
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-ink-soft" />
                  </Link>
                );
              })}
            </div>
          </Section>

          <Section eyebrow="PWA" title="Install on the stall phone">
            <div className="flex items-start gap-3 border border-line bg-raised px-4 py-4">
              <Smartphone size={18} className="mt-0.5 shrink-0 text-leaf" />
              <p className="max-w-[46ch] text-[12px] leading-relaxed text-ink-soft">
                Add Vegetable Inventory to the home screen from the browser menu. It opens without
                browser chrome, shows the last cached stock offline, and queues movements until the
                signal returns.
              </p>
            </div>
          </Section>
        </div>
      </div>
    </PageEnter>
  );
}
