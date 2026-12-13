"use client";

import { ArrowLeft, Database, Download, Upload } from "lucide-react";
import Link from "next/link";
import { ExportPanel } from "@/components/data-transfer/export-panel";
import { ImportPanel } from "@/components/data-transfer/import-panel";
import { useAuth } from "@/components/providers/auth-provider";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";

export default function DataSettingsPage() {
  const { can, canAny } = useAuth();
  const canImport = can("manage_catalog");
  const canExport = can("view_reports");
  const canBackup = canAny("manage_settings", "manage_catalog");

  if (!canImport && !canExport && !canBackup) {
    return (
      <PageEnter>
        <PageHeader eyebrow="Settings" title="Data" />
        <p className="mt-6 max-w-[62ch] text-[15px] leading-relaxed text-ink-soft">
          Your role does not allow imports, exports or backups. Ask an owner, admin or manager for
          access.
        </p>
        <Link
          href="/settings"
          className="mt-4 inline-flex min-h-12 items-center gap-2 text-leaf underline-offset-4 hover:underline lg:min-h-10"
        >
          <ArrowLeft size={15} />
          Back to settings
        </Link>
      </PageEnter>
    );
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow="Settings"
        title="Data"
        description="Bring the stall’s records in, and take a copy out for the accountant or a backup."
        actions={
          <Link
            href="/settings"
            className="inline-flex min-h-12 items-center gap-2 rounded border border-line bg-raised px-4 text-sm font-semibold text-ink hover:border-ink/30 hover:bg-paper lg:min-h-10"
          >
            <ArrowLeft size={15} />
            Settings
          </Link>
        }
      />

      <div className="mt-6 max-w-3xl space-y-8 pb-28 lg:pb-0">
        {canImport ? (
          <Section
            eyebrow="Import"
            title="Load a CSV"
            action={<Upload size={16} className="text-leaf" />}
          >
            <ImportPanel />
          </Section>
        ) : (
          <Section eyebrow="Import" title="Load a CSV">
            <p className="text-[14.5px] leading-relaxed text-ink-soft">
              Importing needs the catalog-management permission. Ask an owner, admin or manager.
            </p>
          </Section>
        )}

        {canExport || canBackup ? (
          <Section
            eyebrow="Export"
            title="Download a copy"
            action={<Download size={16} className="text-leaf" />}
          >
            <ExportPanel canBackup={canBackup} />
          </Section>
        ) : null}

        <Section
          eyebrow="Notes"
          title="What is not here yet"
          action={<Database size={16} className="text-leaf" />}
        >
          <ul className="max-w-[68ch] space-y-2 text-[13.5px] leading-relaxed text-ink-soft">
            <li>
              Quantities and money are exact integers: thousandths and centavos. A plain integer is
              already in that unit; a decimal such as 2.5 or 45.00 is converted exactly.
            </li>
            <li>
              Imports are synchronous up to 20,000 rows and 10 MB. Larger files need the
              background-chunking slice; they are refused rather than partially applied.
            </li>
            <li>
              Supplier receipts and photos are not importable yet. Attachments wait for the
              document/Storage slice.
            </li>
            <li>
              OCR of supplier delivery receipts is out of scope. A CSV export of the ledger is the
              reliable recovery path.
            </li>
          </ul>
        </Section>
      </div>
    </PageEnter>
  );
}
