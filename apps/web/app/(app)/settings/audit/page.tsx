"use client";

import { RefreshCw, ScrollText } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { api, describeError } from "@/lib/client/api";
import { formatDateTime } from "@/lib/client/format";
import type { AuditEntry } from "@/lib/client/types";

export default function AuditPage() {
  const { can } = useAuth();
  const { t } = useI18n();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setEntries((await api.audit(150)).entries);
    } catch (caught) {
      setError(describeError(caught));
      setEntries([]);
    }
  }, []);

  useEffect(() => {
    if (can("manage_settings")) void load();
  }, [can, load]);

  if (!can("manage_settings")) {
    return (
      <PageEnter>
        <PageHeader eyebrow={t("settings.audit")} title={t("common.permissionDenied")} />
        <div className="mt-6">
          <Link href="/settings" className="text-leaf underline-offset-4 hover:underline">
            {t("nav.settings")}
          </Link>
        </div>
      </PageEnter>
    );
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("settings.audit")}
        title={t("settings.audit")}
        description={t("settings.auditBody")}
        actions={
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-10 items-center gap-2 rounded border border-line bg-raised px-4 text-sm font-semibold text-ink hover:border-ink/30"
          >
            <RefreshCw size={14} />
            {t("common.refresh")}
          </button>
        }
      />

      {error ? (
        <div className="mt-6">
          <ErrorPanel title={t("error.generic")} message={error} onRetry={load} />
        </div>
      ) : null}
      {!entries ? <RowsSkeleton rows={6} className="mt-6" /> : null}

      <Section eyebrow="Audit" title={t("superadmin.auditTitle")} className="mt-7">
        {entries?.length === 0 ? (
          <p className="py-4 text-[13px] text-ink-soft">{t("superadmin.auditTitle")}</p>
        ) : null}
        {entries?.map((entry) => (
          <div
            key={entry.id}
            className="grid gap-1 border-b border-line/70 py-3 text-[12px] last:border-0 sm:grid-cols-[160px_1fr_auto] sm:items-baseline"
          >
            <span className="font-mono text-[10px] text-muted">
              {formatDateTime(entry.createdAt)}
            </span>
            <span className="min-w-0">
              <span className="font-medium">{entry.actor}</span>{" "}
              <span className="text-ink-soft">{entry.action}</span>{" "}
              <span className="text-muted">
                {entry.entity}
                {entry.entityId ? ` · ${entry.entityId.slice(0, 8)}` : ""}
              </span>
            </span>
            <span className="text-[10px] text-muted">
              {entry.detail ? JSON.stringify(entry.detail).slice(0, 120) : ""}
            </span>
          </div>
        ))}
      </Section>

      <p className="mt-6 flex items-center gap-2 text-[11px] text-muted">
        <ScrollText size={12} />
        {t("settings.auditBody")}
      </p>
    </PageEnter>
  );
}
