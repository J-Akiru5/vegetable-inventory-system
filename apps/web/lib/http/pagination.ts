import { AppError, PAGE_SIZES, type PageSize } from "@vis/db";

export interface PageQuery {
  page: number;
  pageSize: number;
}

/**
 * Parses the shared `page`/`pageSize` query contract. Pages are 1-based and
 * page sizes are restricted to the UI's bounded choices (25/50/100).
 */
export function parsePageQuery(params: URLSearchParams, defaultPageSize: PageSize = 25): PageQuery {
  let page = 1;
  const rawPage = params.get("page");
  if (rawPage !== null && rawPage.trim() !== "") {
    const parsed = Number(rawPage);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      throw new AppError("invalid_input", "page must be a positive integer");
    }
    page = parsed;
  }

  let pageSize = defaultPageSize;
  const rawPageSize = params.get("pageSize");
  if (rawPageSize !== null && rawPageSize.trim() !== "") {
    const parsed = Number(rawPageSize);
    if (!PAGE_SIZES.includes(parsed as PageSize)) {
      throw new AppError("invalid_input", "pageSize must be 25, 50 or 100");
    }
    pageSize = parsed as PageSize;
  }

  return { page, pageSize };
}

/**
 * Legacy `limit` parsing for callers that predate pagination (exports, old
 * clients). New callers should send `page`/`pageSize` instead.
 */
export function parseLegacyLimit(
  raw: string | null,
  fallback: number,
  max: number,
  label = "limit",
): number {
  if (raw === null || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new AppError("invalid_input", `${label} must be an integer between 1 and ${max}`);
  }
  return parsed;
}
