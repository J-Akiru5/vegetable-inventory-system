"use client";

import { Button, cn, Select } from "@vis/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect } from "react";
import { useI18n } from "@/components/providers/language-provider";
import type { Pagination } from "@/lib/client/types";
import { PAGE_SIZE_OPTIONS, type PageSizeOption } from "@/lib/client/use-pagination";

export function PaginationControl({
  pagination,
  onPageChange,
  onPageSizeChange,
  disabled = false,
  className,
  label,
}: {
  pagination: Pagination;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: PageSizeOption) => void;
  disabled?: boolean;
  className?: string;
  label?: string;
}) {
  const { t } = useI18n();

  // A filter change can leave an old deep link past the last page. Correct it
  // once the server reports the real total instead of showing a dead page.
  useEffect(() => {
    if (disabled) return;
    if (pagination.totalPages === 0) {
      if (pagination.page > 1) onPageChange(1);
      return;
    }
    if (pagination.page > pagination.totalPages) onPageChange(pagination.totalPages);
  }, [disabled, pagination.page, pagination.totalPages, onPageChange]);

  const range =
    pagination.total === 0 || pagination.from === 0
      ? t("pagination.noRows")
      : t("pagination.range", {
          from: pagination.from,
          to: pagination.to,
          total: pagination.total,
        });
  const pageOf = t("pagination.pageOf", {
    page: pagination.page,
    totalPages: Math.max(1, pagination.totalPages),
  });
  const sizeOptions = (
    PAGE_SIZE_OPTIONS.includes(pagination.pageSize as PageSizeOption)
      ? [...PAGE_SIZE_OPTIONS]
      : [pagination.pageSize, ...PAGE_SIZE_OPTIONS]
  ).sort((left, right) => left - right);

  return (
    <nav
      aria-label={label ?? t("pagination.nav")}
      className={cn(
        "mt-4 flex flex-col gap-3 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <p className="min-w-0 text-[11.5px] leading-relaxed text-ink-soft" aria-live="polite">
        <span className="num">{range}</span>
        <span className="mx-1.5 text-muted" aria-hidden="true">
          ·
        </span>
        <span>{pageOf}</span>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {onPageSizeChange ? (
          <div className="flex items-center gap-1.5 text-[11px] text-ink-soft">
            <span className="hidden whitespace-nowrap sm:inline">{t("pagination.perPage")}</span>
            <Select
              value={pagination.pageSize}
              onChange={(event) => onPageSizeChange?.(Number(event.target.value) as PageSizeOption)}
              aria-label={t("pagination.perPage")}
              className="h-9 w-[78px] px-2 text-[12px]"
              disabled={disabled}
            >
              {sizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </Select>
          </div>
        ) : null}

        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onPageChange(pagination.page - 1)}
            disabled={disabled || !pagination.hasPrevious}
            aria-label={t("pagination.previous")}
          >
            <ChevronLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            {t("pagination.previous")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onPageChange(pagination.page + 1)}
            disabled={disabled || !pagination.hasNext}
            aria-label={t("pagination.next")}
          >
            {t("pagination.next")}
            <ChevronRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </nav>
  );
}
