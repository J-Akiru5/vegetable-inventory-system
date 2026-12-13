"use client";

import { Download, FileJson, Sheet } from "lucide-react";
import type { ExportEntity, ExportFormat } from "@/lib/data-transfer/types";

const EXPORTS: Array<{ entity: ExportEntity; label: string; description: string }> = [
  {
    entity: "products",
    label: "Products",
    description:
      "Catalog master: SKU, barcode, name, category, unit, reorder point, shelf life and default cost.",
  },
  {
    entity: "suppliers",
    label: "Suppliers",
    description: "Supplier names, contacts, phone, notes and active state.",
  },
  {
    entity: "movements",
    label: "Movements",
    description:
      "The ledger in chronological order: type, signed quantity, lot, cost, reason and reference.",
  },
  {
    entity: "inventory",
    label: "Inventory snapshot",
    description:
      "Every lot with stock on hand: product, lot, supplier, received/expiry dates, unit cost and value.",
  },
];

function ExportLink({
  entity,
  format,
  label,
}: {
  entity: ExportEntity;
  format: ExportFormat;
  label: string;
}) {
  const Icon = format === "csv" ? Download : Sheet;
  return (
    <a
      href={`/api/exports/${entity}?format=${format}`}
      download
      aria-label={`Download ${label} as ${format.toUpperCase()}`}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded border border-line bg-raised px-4 text-sm font-semibold text-ink transition-colors hover:border-ink/30 hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf lg:min-h-10"
    >
      <Icon size={15} />
      {format.toUpperCase()}
    </a>
  );
}

export function ExportPanel({ canBackup }: { canBackup: boolean }) {
  return (
    <div>
      <ul className="divide-y divide-line/70">
        {EXPORTS.map((entry) => (
          <li
            key={entry.entity}
            className="flex flex-col gap-3 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
          >
            <div className="min-w-0">
              <p className="text-[15px] font-medium">{entry.label}</p>
              <p className="mt-0.5 max-w-[62ch] text-[13.5px] leading-relaxed text-ink-soft">
                {entry.description}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <ExportLink entity={entry.entity} format="csv" label={entry.label} />
              <ExportLink entity={entry.entity} format="xlsx" label={entry.label} />
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-5 border-t border-line/70 pt-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[15px] font-medium">
              <FileJson size={16} className="text-leaf" />
              JSON backup
            </p>
            <p className="mt-0.5 max-w-[62ch] text-[13.5px] leading-relaxed text-ink-soft">
              Products, suppliers, lots, movements and settings, with a schema version, counts and a
              SHA-256 checksum. Identities, AI keys, idempotency bodies and environment values are
              excluded.
            </p>
          </div>
          {canBackup ? (
            <a
              href="/api/exports/backup"
              download
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded border border-leaf bg-leaf px-4 text-sm font-semibold text-[color:var(--btn-primary-text)] transition-colors hover:bg-[color:var(--btn-primary-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf lg:min-h-10"
            >
              <Download size={15} />
              Download backup
            </a>
          ) : (
            <p className="shrink-0 text-[13.5px] text-ink-soft">
              An owner, admin or manager can download the backup.
            </p>
          )}
        </div>
      </div>

      <p className="mt-4 font-mono text-[12px] uppercase tracking-[0.12em] text-muted">
        CSV is UTF-8 with a BOM · XLSX keeps numeric cells numeric · money is centavos, quantities
        are thousandths
      </p>
    </div>
  );
}
