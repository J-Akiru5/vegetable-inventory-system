"use client";

import { RefreshCw, ScrollText } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { PaginationControl } from "@/components/ui/pagination";
import { api } from "@/lib/client/api";
import { formatDateTime } from "@/lib/client/format";
import type { AuditResponse } from "@/lib/client/types";
import { usePaginationParams } from "@/lib/client/use-pagination";
import { useResource } from "@/lib/client/use-resource";

export default function AuditPage() {
  const { can } = useAuth();
  const { t } = useI18n();
  const { page, pageSize, setPage, setPageSize } = usePaginationParams();
  const resource = useResource<AuditResponse>(
    `/api/org/audit?page=${page}&pageSize=${pageSize}`,
    () => api.audit({ page, pageSize }),
    { enabled: can("manage_settings") },
  );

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

  const entries = resource.data?.entries ?? null;
  const pagination = resource.data?.pagination ?? null;

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("settings.audit")}
        title={t("settings.audit")}
        description={t("settings.auditBody")}
        actions={
          <button
            type="button"
            onClick={resource.refresh}
            className="inline-flex h-10 items-center gap-2 rounded border border-line bg-raised px-4 text-sm font-semibold text-ink hover:border-ink/30"
          >
            <RefreshCw size={14} />
            {t("common.refresh")}
          </button>
        }
      />

      {resource.error ? (
        <div className="mt-6">
          <ErrorPanel
            title={t("error.generic")}
            message={resource.error}
            onRetry={resource.refresh}
          />
        </div>
      ) : null}
      {!entries && !resource.error ? <RowsSkeleton rows={6} className="mt-6" /> : null}

      <Section eyebrow="Audit" title={t("superadmin.auditTitle")} className="mt-7">
        {entries?.length === 0 ? (
          <p className="py-4 text-[15px] text-ink-soft">{t("superadmin.auditTitle")}</p>
        ) : null}
        {entries?.map((entry) => (
          <div
            key={entry.id}
            className="grid gap-1 border-b border-line/70 py-3 text-[14px] last:border-0 sm:grid-cols-[160px_1fr_auto] sm:items-baseline"
          >
            <span className="font-mono text-[12px] text-muted">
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
            <span className="text-[12px] text-muted">
              {entry.detail ? JSON.stringify(entry.detail).slice(0, 120) : ""}
            </span>
          </div>
        ))}
        {pagination ? (
          <PaginationControl
            pagination={pagination}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            disabled={resource.loading}
          />
        ) : null}
      </Section>

      <p className="mt-6 flex items-center gap-2 text-[13px] text-muted">
        <ScrollText size={12} />
        {t("settings.auditBody")}
      </p>
    </PageEnter>
  );
}
