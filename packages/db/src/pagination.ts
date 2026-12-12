import { AppError } from "./types";

/**
 * Page sizes offered by the UI. The API accepts exactly these values for
 * `pageSize`; query helpers accept a broader range so DB-level tests and
 * legacy `limit` callers can still exercise small or large windows.
 */
export const PAGE_SIZES = [25, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

export interface PageRequest {
  page?: number;
  pageSize?: number;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  /** 1-based index of the first row on this page, or 0 when the page is empty. */
  from: number;
  /** 1-based index of the last row on this page, or 0 when the page is empty. */
  to: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

function positiveInteger(value: number, label: string, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new AppError("invalid_input", `${label} must be a positive integer`);
  }
  return value;
}

/**
 * Validates and normalises a page request. Page is 1-based; the returned
 * `offset` is safe for SQL LIMIT/OFFSET. A page beyond the result set is a
 * valid empty page, not an error.
 */
export function normalizePageRequest(
  input: PageRequest = {},
  maxPageSize = 100,
): { page: number; pageSize: number; limit: number; offset: number } {
  const page = positiveInteger(input.page ?? 1, "page", 1);
  const pageSize = positiveInteger(input.pageSize ?? 25, "pageSize", 25);
  if (pageSize > maxPageSize) {
    throw new AppError("invalid_input", `pageSize must be between 1 and ${maxPageSize}`);
  }
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

/**
 * Builds the pagination metadata returned beside list rows. Empty result sets
 * still report the requested page with totalPages = 0, so clients can render a
 * stable empty state. A page past the last page has from/to = 0.
 */
export function paginationMeta(total: number, page: number, pageSize: number): Pagination {
  const safeTotal = Math.max(0, Math.trunc(total));
  const safePage = Math.max(1, Math.trunc(page));
  const safePageSize = Math.max(1, Math.trunc(pageSize));
  const totalPages = Math.ceil(safeTotal / safePageSize);
  const withinRange = totalPages > 0 && safePage <= totalPages;
  return {
    page: safePage,
    pageSize: safePageSize,
    total: safeTotal,
    totalPages,
    from: withinRange ? (safePage - 1) * safePageSize + 1 : 0,
    to: withinRange ? Math.min(safePage * safePageSize, safeTotal) : 0,
    hasPrevious: safePage > 1,
    hasNext: safePage < totalPages,
  };
}
