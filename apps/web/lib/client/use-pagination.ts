"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];
const DEFAULT_PAGE_SIZE: PageSizeOption = 25;

function readPositiveInteger(value: string | null, fallback: number): number {
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function readPageSize(value: string | null, fallback: PageSizeOption): PageSizeOption {
  if (value === null) return fallback;
  const parsed = Number(value);
  return PAGE_SIZE_OPTIONS.includes(parsed as PageSizeOption)
    ? (parsed as PageSizeOption)
    : fallback;
}

function writeParam(key: string, value: string | null, fallback?: string): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (value === null || value === "" || value === fallback) {
    url.searchParams.delete(key);
  } else {
    url.searchParams.set(key, value);
  }
  window.history.replaceState(window.history.state, "", url);
}

/**
 * Keeps one string filter in the URL. Uses replaceState so paging and search
 * do not grow browser history. Other query parameters are preserved.
 */
export function useUrlParam(key: string, fallback: string): [string, (value: string) => void] {
  const [value, setValue] = useState(fallback);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    const read = () => {
      const raw = new URLSearchParams(window.location.search).get(key);
      const next = raw === null ? fallback : raw;
      if (next !== valueRef.current) {
        valueRef.current = next;
        setValue(next);
      }
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [key, fallback]);

  const set = useCallback(
    (next: string) => {
      valueRef.current = next;
      setValue(next);
      writeParam(key, next, fallback);
    },
    [key, fallback],
  );

  return [value, set];
}

export interface PaginationParams {
  page: number;
  pageSize: PageSizeOption;
  setPage: (page: number) => void;
  setPageSize: (pageSize: PageSizeOption) => void;
}

/**
 * Keeps page/pageSize in the URL and resets to page 1 when the page size
 * changes, so a larger page cannot strand the user past the last page.
 */
export function usePaginationParams(
  defaultPageSize: PageSizeOption = DEFAULT_PAGE_SIZE,
): PaginationParams {
  const [state, setState] = useState<{ page: number; pageSize: PageSizeOption }>({
    page: 1,
    pageSize: defaultPageSize,
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const read = () => {
      const params = new URLSearchParams(window.location.search);
      const next = {
        page: readPositiveInteger(params.get("page"), 1),
        pageSize: readPageSize(params.get("pageSize"), defaultPageSize),
      };
      if (next.page !== stateRef.current.page || next.pageSize !== stateRef.current.pageSize) {
        stateRef.current = next;
        setState(next);
      }
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [defaultPageSize]);

  const apply = useCallback(
    (next: { page: number; pageSize: PageSizeOption }) => {
      stateRef.current = next;
      setState(next);
      writeParam("page", next.page > 1 ? String(next.page) : null);
      writeParam("pageSize", next.pageSize === defaultPageSize ? null : String(next.pageSize));
    },
    [defaultPageSize],
  );

  const setPage = useCallback(
    (page: number) => {
      const nextPage = Number.isSafeInteger(page) && page > 0 ? page : 1;
      apply({ ...stateRef.current, page: nextPage });
    },
    [apply],
  );

  const setPageSize = useCallback(
    (pageSize: PageSizeOption) => {
      apply({ page: 1, pageSize });
    },
    [apply],
  );

  return { ...state, setPage, setPageSize };
}
